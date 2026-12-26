<?php
declare(strict_types=1);
namespace Frost;

/** The Excel report: Persian, right-to-left, with Jalali dates. */
final class Report
{
    private const DAY = 86400;

    /** @return array{0:int,1:int,2:int} Jalali year, month, day of a Gregorian date */
    public static function jalali(int $gy, int $gm, int $gd): array
    {
        $before = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
        $leapYear = $gm > 2 ? $gy + 1 : $gy;
        $days = 355666 + 365 * $gy + intdiv($leapYear + 3, 4) - intdiv($leapYear + 99, 100)
            + intdiv($leapYear + 399, 400) + $gd + $before[$gm - 1];
        $jy = -1595 + 33 * intdiv($days, 12053);
        $days %= 12053;
        $jy += 4 * intdiv($days, 1461);
        $days %= 1461;
        if ($days > 365) {
            $jy += intdiv($days - 1, 365);
            $days = ($days - 1) % 365;
        }
        return $days < 186
            ? [$jy, 1 + intdiv($days, 31), 1 + $days % 31]
            : [$jy, 7 + intdiv($days - 186, 30), 1 + ($days - 186) % 30];
    }

    private static function date(int $ts): string
    {
        return sprintf('%04d/%02d/%02d', ...self::jalali((int) date('Y', $ts), (int) date('n', $ts), (int) date('j', $ts)));
    }

    private static function stamp(int $ts): string { return self::date($ts) . ' ' . date('H:i', $ts); }

    /** Excel's day number for the local (Tehran) wall clock time. */
    private static function serial(int $ts): float { return round(($ts + (int) date('Z', $ts)) / self::DAY + 25569, 6); }

    private static function temp(?float $t, array $s): array
    {
        $style = $t === null ? 'num' : ($t > $s['high'] ? 'hot' : ($t < $s['low'] ? 'cold' : 'num'));
        return [$t === null ? null : round($t, 2), $style];
    }

    private static function cell(?float $v, string $style, int $digits): array { return [$v === null ? null : round($v, $digits), $style]; }

    private static function header(array $names): array { return array_map(fn ($n) => [$n, 'head'], $names); }

    /** The columns shared by the daily and hourly tables. */
    private static function figures(array $st, int $seconds, array $s): array
    {
        return [
            self::temp($st['min'], $s), self::temp($st['avg'], $s), self::temp($st['max'], $s),
            [$s['low'], 'num'], [$s['high'], 'num'],
            self::cell($st['outside'] === null ? null : $st['outside'] / 60, 'pct', 1),
            self::cell($st['duty'], 'pct', 1), self::cell($st['kwh'], 'kwh', 4),
            self::cell($seconds > 0 ? min(100, $st['observed'] * 100 / $seconds) : null, 'pct', 1),
            [$st['samples'], 'int'],
        ];
    }

    private const FIGURES = ['کمینه °C', 'میانگین °C', 'بیشینه °C', 'حد پایین', 'حد بالا', 'خارج از محدوده (دقیقه)',
        'کارکرد کمپرسور ٪ (تخمین)', 'برق kWh (تخمین)', 'پوشش داده ٪', 'تعداد قرائت'];

    /** @param list<array{ts:int,t:float,rh:?float,on:?bool}> $series includes a margin around the range */
    public static function workbook(Db $db, array $series, array $s, int $from, int $to, int $now): string
    {
        $readings = [self::header(['تاریخ شمسی', 'ساعت', 'زمان میلادی (تهران)', 'دما °C', 'وضعیت', 'رطوبت ٪', 'کمپرسور (تخمین)'])];
        $days = $hours = [];
        foreach ($series as $i => $p) {
            if ($p['ts'] < $from || $p['ts'] > $to) continue;
            // Match the live display for the newest point, without adding runtime.
            if (!isset($series[$i + 1]) && $i && $p['ts'] - $series[$i - 1]['ts'] <= Analysis::GAP) $p['on'] = $series[$i - 1]['on'];
            $readings[] = [
                [self::date($p['ts']), 'text'], [date('H:i:s', $p['ts']), 'text'], [self::serial($p['ts']), 'time'],
                self::temp($p['t'], $s), [$p['t'] > $s['high'] ? 'بالاتر از حد' : ($p['t'] < $s['low'] ? 'پایین‌تر از حد' : 'در محدوده'), 'text'],
                self::cell($p['rh'], 'pct', 1), [$p['on'] === null ? 'نامعلوم' : ($p['on'] ? 'روشن' : 'خاموش'), 'text'],
            ];
            $days[strtotime('today', $p['ts'])][] = $i;
            // Tehran is UTC+03:30, so local hours begin at half past in UTC.
            $hours[intdiv($p['ts'] + 12600, 3600) * 3600 - 12600][] = $i;
        }

        // Each bucket gets one neighbour on both sides, so intervals crossing its edges are counted.
        $table = function (array $buckets, int $length, array $first, callable $label) use ($series, $s, $from, $to): array {
            $rows = [self::header([...$first, ...self::FIGURES])];
            foreach ($buckets as $start => $indices) {
                $offset = max(0, $indices[0] - 1);
                $slice = array_slice($series, $offset, end($indices) - $offset + 2);
                $a = max($from, $start);
                $b = min($to, $start + $length);
                $st = Analysis::stats($slice, $a, $b, $s, $length === self::DAY);
                $rows[] = [...$label($start), ...self::figures($st, $b - $a, $s)];
            }
            return $rows;
        };
        $daily = $table($days, self::DAY, ['تاریخ شمسی'], fn (int $t) => [[self::date($t), 'text']]);
        $hourly = $table($hours, 3600, ['زمان'], fn (int $t) => [[self::stamp($t), 'text']]);

        $events = [self::header(['نوع هشدار', 'شدت', 'شروع', 'پایان', 'مدت (دقیقه)', 'دمای شروع', 'بدترین دما', 'تأییدکننده', 'زمان تأیید', 'یادداشت'])];
        $found = $db->all('select * from events where started <= ? and (ended is null or ended >= ?) order by started desc, id desc', [$to, $from]);
        $open = 0;
        foreach ($found as $e) {
            $started = (int) $e['started'];
            $ended = $e['ended'] === null ? null : (int) $e['ended'];
            if ($ended === null) $open++;
            $events[] = [
                [Alerts::TITLES[$e['type']] ?? $e['type'], 'text'], [(int) $e['critical'] ? 'بحرانی' : 'عادی', (int) $e['critical'] ? 'hot' : 'text'],
                [self::stamp($started), 'text'], [$ended === null ? 'ادامه دارد' : self::stamp($ended), 'text'],
                [intdiv(max(0, ($ended ?? $now) - $started), 60), 'int'],
                self::cell($e['value'] === null ? null : (float) $e['value'], 'num', 2),
                self::cell($e['worst'] === null ? null : (float) $e['worst'], 'num', 2),
                [$e['ack_by'] ?? '—', 'text'], [$e['ack_at'] === null ? '—' : self::stamp((int) $e['ack_at']), 'text'],
                [$e['note'] ?? '', 'wrap'],
            ];
        }

        $st = Analysis::stats($series, $from, $to, $s);
        $line = fn (string $name, mixed $value, string $style = 'text') => [[$name, 'label'], [$value, $style]];
        $summary = [
            [['گزارش دمای فراست · ' . $s['name'], 'title']],
            [],
            $line('دستگاه', $s['name']), $line('محل', $s['place']),
            $line('از', self::stamp($from)), $line('تا', self::stamp($to)), $line('زمان تهیه گزارش', self::stamp($now)),
            $line('حد پایین مجاز °C', $s['low'], 'num'), $line('حد بالای مجاز °C', $s['high'], 'num'),
            [],
            [['شاخص', 'head'], ['مقدار', 'head']],
            [['کمینه دما °C', 'label'], self::temp($st['min'], $s)],
            [['میانگین دما °C', 'label'], self::temp($st['avg'], $s)],
            [['بیشینه دما °C', 'label'], self::temp($st['max'], $s)],
            $line('مدت خارج از محدوده (دقیقه)', $st['outside'] === null ? null : round($st['outside'] / 60, 1), 'pct'),
            $line('درصد زمان در محدوده', $st['observed'] ? round(100 - $st['outside'] * 100 / $st['observed'], 1) : null, 'pct'),
            $line('کارکرد کمپرسور ٪ (تخمین)', $st['duty'] === null ? null : round($st['duty'], 1), 'pct'),
            $line('دفعات روشن شدن (تخمین)', $st['covered'] ? $st['starts'] : null, 'int'),
            $line('مصرف برق kWh (تخمین)', $st['kwh'] === null ? null : round($st['kwh'], 3), 'kwh'),
            $line('پوشش داده در بازه ٪', round(min(100, $st['observed'] * 100 / max(1, $to - $from)), 1), 'pct'),
            $line('تعداد قرائت', $st['samples'], 'int'),
            $line('تعداد هشدار', count($found), 'int'),
            $line('هشدار باز', $open, 'int'),
            [],
            [['کمپرسور و برق از روی تغییرات دما برآورد می‌شوند و اندازه‌گیری مستقیم نیستند.', 'note']],
            [['خانه‌های قرمز بالاتر و خانه‌های آبی پایین‌تر از محدوده مجاز هستند. خانه خالی یعنی داده کافی نیست.', 'note']],
        ];

        $sheets = [
            'خلاصه' => ['rows' => $summary, 'widths' => [34, 28]],
            'روزانه' => ['rows' => $daily, 'header' => 1, 'filter' => true, 'widths' => [14, 11, 13, 11, 10, 10, 22, 24, 17, 13, 12]],
            'ساعتی' => ['rows' => $hourly, 'header' => 1, 'filter' => true, 'widths' => [19, 11, 13, 11, 10, 10, 22, 24, 17, 13, 12]],
            'هشدارها' => ['rows' => $events, 'header' => 1, 'filter' => true, 'widths' => [28, 10, 18, 18, 13, 13, 13, 14, 18, 40]],
            'قرائت‌ها' => ['rows' => $readings, 'header' => 1, 'filter' => true, 'widths' => [14, 11, 22, 10, 15, 10, 18]],
        ];
        // Hours stay readable for about a week; longer ranges are drawn per day.
        [$source, $table, $title] = count($hourly) <= 8 * 24 + 1
            ? ['ساعتی', $hourly, 'روند ساعتی دما'] : ['روزانه', $daily, 'روند روزانه دما'];
        if (count($table) > 2) {
            $sheets['نمودار'] = ['rows' => [], 'chart' => [
                'title' => $title . ' · ' . $s['name'], 'sheet' => $source, 'first' => 2, 'last' => count($table), 'category' => 0,
                'series' => [[1, 'کمینه', '3B82C4'], [2, 'میانگین', '12708C'], [3, 'بیشینه', 'D9534F'], [4, 'حد پایین', '9AB8CF'], [5, 'حد بالا', 'E8A9A6']],
            ]];
        }
        return Xlsx::build($sheets);
    }
}

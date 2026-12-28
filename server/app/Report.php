<?php
declare(strict_types=1);
namespace Frost;

/** The Excel report: Persian, right-to-left, with Jalali dates. */
final class Report
{
    private const DAY = 86400;
    /** Silence longer than this is reported; devices store a reading every two minutes. */
    private const SILENCE = 900;
    /** Rows of the combined lists, so a month of hundreds of devices still fits in memory. */
    private const LIST_LIMIT = 20000;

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

    /**
     * Continuous stretches above or below the limits, and stretches without any reading.
     * @return array{out:list<array{kind:string,from:int,to:int,worst:float}>,silent:list<array{from:int,to:int}>}
     */
    public static function periods(array $series, array $s, int $from, int $to): array
    {
        $out = $silent = [];
        $open = null;
        $last = $from;
        foreach ($series as $p) {
            if ($p['ts'] < $from || $p['ts'] > $to) continue;
            $gap = $p['ts'] - $last > self::SILENCE;
            if ($gap) $silent[] = ['from' => $last, 'to' => $p['ts']];
            $kind = $p['t'] > $s['high'] ? 'high' : ($p['t'] < $s['low'] ? 'low' : null);
            if ($open && ($gap || $kind !== $open['kind'])) {
                // After a silence nothing is known, so the stretch ends at its last reading.
                $open['to'] = $gap ? $last : $p['ts'];
                $out[] = $open;
                $open = null;
            }
            if ($kind) {
                $open ??= ['kind' => $kind, 'from' => $p['ts'], 'to' => $p['ts'], 'worst' => $p['t']];
                $open['to'] = $p['ts'];
                $open['worst'] = $kind === 'high' ? max($open['worst'], $p['t']) : min($open['worst'], $p['t']);
            }
            $last = $p['ts'];
        }
        if ($open) $out[] = $open;
        if ($to - $last > self::SILENCE) $silent[] = ['from' => $last, 'to' => $to];
        return ['out' => $out, 'silent' => $silent];
    }

    private const OUT_HEAD = ['نوع', 'شروع', 'پایان', 'مدت (دقیقه)', 'بدترین دما °C'];
    private const SILENT_HEAD = ['از', 'تا', 'مدت (دقیقه)'];

    private static function outRow(array $p): array
    {
        $high = $p['kind'] === 'high';
        return [[$high ? 'بالاتر از حد' : 'پایین‌تر از حد', 'text'], [self::stamp($p['from']), 'text'], [self::stamp($p['to']), 'text'],
            [intdiv($p['to'] - $p['from'], 60), 'int'], [round($p['worst'], 2), $high ? 'hot' : 'cold']];
    }

    private static function silentRow(array $p): array
    {
        return [[self::stamp($p['from']), 'text'], [self::stamp($p['to']), 'text'], [intdiv($p['to'] - $p['from'], 60), 'int']];
    }

    private static function minutes(array $periods): int
    {
        return intdiv(array_sum(array_map(fn ($p) => $p['to'] - $p['from'], $periods)), 60);
    }

    /**
     * One row per device, then every excursion and silence of all of them.
     * @param iterable<array{id:string,settings:array,series:array,alerts:int,first:?int}> $devices one at a time
     */
    public static function overview(iterable $devices, int $from, int $to, int $now): string
    {
        $table = [self::header(['دستگاه', 'شماره', 'وضعیت آخرین قرائت', 'آخرین دما °C', 'زمان آخرین قرائت', 'کمینه °C', 'میانگین °C', 'بیشینه °C',
            'حد پایین', 'حد بالا', 'خارج از محدوده (دقیقه)', 'دفعات خروج',
             'بدون داده (دقیقه)', 'پوشش داده ٪', 'تعداد هشدار', 'داده از'])];
        $out = [self::header(['دستگاه', 'شماره', ...self::OUT_HEAD])];
        $silent = [self::header(['دستگاه', 'شماره', ...self::SILENT_HEAD])];
        $cut = false;
        foreach ($devices as ['id' => $id, 'settings' => $s, 'series' => $series, 'alerts' => $alerts, 'first' => $first]) {
            // Before the first reading ever stored there is nothing to call missing.
            $since = max($from, min($to, $first ?? $from));
            $st = Analysis::stats($series, $from, $to, $s);
            $periods = self::periods($series, $s, $since, $to);
            $latest = null;
            foreach ($series as $p) if ($p['ts'] >= $from && $p['ts'] <= $to) $latest = $p;
            $who = [[$s['name'], 'text'], [(string) $id, 'text']];
            $table[] = [...$who,
                [$latest === null ? 'بدون داده' : ($latest['t'] > $s['high'] ? 'بالاتر از حد' : ($latest['t'] < $s['low'] ? 'پایین‌تر از حد' : 'در محدوده')), 'text'],
                self::temp($latest['t'] ?? null, $s), [$latest ? self::stamp($latest['ts']) : '—', 'text'],
                self::temp($st['min'], $s), self::temp($st['avg'], $s), self::temp($st['max'], $s), [$s['low'], 'num'], [$s['high'], 'num'],
                self::cell($st['outside'] === null ? null : $st['outside'] / 60, 'pct', 1), [count($periods['out']), 'int'],
                [self::minutes($periods['silent']), 'int'], self::cell(min(100, $st['observed'] * 100 / max(1, $to - $since)), 'pct', 1),
                [$alerts, 'int'], [$first === null ? '—' : self::stamp($since), 'text']];
            foreach ($periods['out'] as $p) {
                if (count($out) > self::LIST_LIMIT) { $cut = true; break; }
                $out[] = [...$who, ...self::outRow($p)];
            }
            foreach ($periods['silent'] as $p) {
                if (count($silent) > self::LIST_LIMIT) { $cut = true; break; }
                $silent[] = [...$who, ...self::silentRow($p)];
            }
        }
        $summary = [
            [['گزارش جامع دستگاه‌ها · فراست', 'title']],
            [],
            [['از', 'label'], [self::stamp($from), 'text']], [['تا', 'label'], [self::stamp($to), 'text']],
            [['زمان تهیه گزارش', 'label'], [self::stamp($now), 'text']], [['تعداد دستگاه', 'label'], [count($table) - 1, 'int']],
        ];
        if ($cut) $summary[] = [['فهرست‌ها بلند بودند و فقط بخشی از آن‌ها آمده است؛ بازه را کوتاه‌تر کنید.', 'note']];
        return Xlsx::build([
            'خلاصه' => ['rows' => $summary, 'widths' => [24, 24]],
            'دستگاه‌ها' => ['rows' => $table, 'header' => 1, 'filter' => true, 'widths' => [30, 10, 20, 13, 18, 11, 12, 11, 10, 10, 22, 12, 18, 13, 12, 18]],
            'خروج از محدوده' => ['rows' => $out, 'header' => 1, 'filter' => true, 'widths' => [30, 10, 16, 18, 18, 13, 15]],
            'قطعی داده' => ['rows' => $silent, 'header' => 1, 'filter' => true, 'widths' => [30, 10, 18, 18, 13]],
        ]);
    }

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
        // A day without readings keeps its row, so the gap is visible in the table and the chart.
        if (count($days) > 1) {
            $byDay = array_combine(array_keys($days), array_slice($daily, 1));
            $daily = [$daily[0]];
            for ($day = array_key_first($days); $day <= array_key_last($days); $day = strtotime('+1 day', $day)) {
                $daily[] = $byDay[$day] ?? [[self::date($day), 'text'], [null, 'num'], [null, 'num'], [null, 'num'],
                    [$s['low'], 'num'], [$s['high'], 'num'], [null, 'pct'], [null, 'pct'], [null, 'kwh'], [0, 'pct'], [0, 'int']];
            }
        }
        // Before the first reading ever stored there is nothing to call missing.
        $first = $db->value('select min(ts) from samples');
        $since = max($from, min($to, (int) ($first ?? $from)));
        $periods = self::periods($series, $s, $since, $to);
        $out = [self::header(self::OUT_HEAD), ...array_map(self::outRow(...), $periods['out'])];
        $silent = [self::header(self::SILENT_HEAD), ...array_map(self::silentRow(...), $periods['silent'])];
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

        $doors = [self::header(['تاریخ شمسی', 'باز شدن', 'بسته شدن (تقریبی)', 'مدت (دقیقه)', 'دمای قبل °C', 'بیشینه دما °C', 'تشخیص'])];
        $opened = 0;
        foreach (Analysis::doorsBetween($db, $s, $from, $to) as $e) {
            if ($e['kind'] === 'door') $opened++;
            $doors[] = [[self::date($e['start']), 'text'], [date('H:i', $e['start']), 'text'], [date('H:i', $e['end']), 'text'],
                [intdiv($e['end'] - $e['start'], 60), 'int'], [round($e['from'], 2), 'num'], [round($e['peak'], 2), 'num'],
                [$e['kind'] === 'door' ? 'باز شدن در' : 'دیفراست (تکرار روزانه)', 'text']];
        }

        $st = Analysis::stats($series, $from, $to, $s);
        $line = fn (string $name, mixed $value, string $style = 'text') => [[$name, 'label'], [$value, $style]];
        $summary = [
            [['گزارش دمای فراست · ' . $s['name'], 'title']],
            [],
            $line('دستگاه', $s['name']), $line('محل', $s['place']),
            $line('از', self::stamp($from)), $line('تا', self::stamp($to)), $line('داده موجود از', $first === null ? '—' : self::stamp($since)), $line('زمان تهیه گزارش', self::stamp($now)),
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
            $line('پوشش داده در بازه ٪', round(min(100, $st['observed'] * 100 / max(1, $to - $since)), 1), 'pct'),
            $line('تعداد قرائت', $st['samples'], 'int'),
            $line('دفعات خروج از محدوده', count($periods['out']), 'int'),
            $line('طولانی‌ترین خروج (دقیقه)', intdiv(max([0, ...array_map(fn ($p) => $p['to'] - $p['from'], $periods['out'])]), 60), 'int'),
            $line('مدت بدون داده (دقیقه)', self::minutes($periods['silent']), 'int'),
            $line('دفعات باز شدن در (تخمین از دما)', $opened, 'int'),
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
            'خروج از محدوده' => ['rows' => $out, 'header' => 1, 'filter' => true, 'widths' => [16, 18, 18, 13, 15]],
            'باز شدن در' => ['rows' => $doors, 'header' => 1, 'filter' => true, 'widths' => [14, 12, 20, 13, 14, 15, 24]],
            'قطعی داده' => ['rows' => $silent, 'header' => 1, 'filter' => true, 'widths' => [18, 18, 13]],
            'هشدارها' => ['rows' => $events, 'header' => 1, 'filter' => true, 'widths' => [28, 10, 18, 18, 13, 13, 13, 14, 18, 40]],
            'قرائت‌ها' => ['rows' => $readings, 'header' => 1, 'filter' => true, 'widths' => [14, 11, 22, 10, 15, 10, 18]],
        ];
        // Hours stay readable for about a week; longer ranges are drawn per day.
        [$source, $table, $title] = count($hourly) <= 8 * 24 + 1
            ? ['ساعتی', $hourly, 'روند ساعتی دما'] : ['روزانه', $daily, 'روند روزانه دما'];
        if (count($table) > 2) {
            $sheets['نمودار'] = ['rows' => [], 'chart' => [
                'title' => $title . ' · ' . $s['name'], 'sheet' => $source, 'first' => 2, 'last' => count($table), 'category' => 0, 'dashed' => [4, 5],
                'series' => [[1, 'کمینه', '3B82C4'], [2, 'میانگین', '12708C'], [3, 'بیشینه', 'D9534F'], [4, 'حد پایین', '9AB8CF'], [5, 'حد بالا', 'E8A9A6']],
            ]];
        }
        return Xlsx::build($sheets);
    }
}

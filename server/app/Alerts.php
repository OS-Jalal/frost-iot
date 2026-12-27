<?php
declare(strict_types=1);
namespace Frost;

/** Opens, escalates, reminds and resolves events, and queues one message per subscriber. */
final class Alerts
{
    public const FRESH = 300;
    public const TITLES = [
        'high' => 'دمای بالا', 'low' => 'دمای پایین', 'offline' => 'توقف ارسال دستگاه',
        'api' => 'قطع ارتباط با سرور داده', 'sensor' => 'خطای حسگر دما', 'stuck' => 'ثبات غیرعادی حسگر',
        'overwork' => 'کمپرسور پرکار', 'nocycle' => 'سرمایش دیده نمی‌شود', 'jump' => 'جهش سریع دما',
    ];

    /** @return bool true when something new deserves a notification */
    public static function evaluate(Db $db, array $s, int $now, bool $apiOk): bool
    {
        return $db->tx(function () use ($db, $s, $now, $apiOk): bool {
            $notify = false;
            $state = $db->get('alert_state', ['fails' => 0, 'pending' => []]);
            $state['fails'] = $apiOk ? 0 : $state['fails'] + 1;
            $check = function (string $type, bool $bad, ?float $value = null, bool $critical = false, int $delay = 0)
                use ($db, $s, $now, &$state, &$notify) {
                $open = $db->one('select * from events where type = ? and ended is null', [$type]);
                if (!$bad) {
                    unset($state['pending'][$type]);
                    if (!$open) return;
                    $db->run('update events set ended = ? where id = ?', [$now, $open['id']]);
                    $notify = true;
                    self::queue($db, $s, 'رفع مشکل', $type, $now, (int) $open['started'], $value, self::num($open['worst']));
                    return;
                }
                if (!$open) {
                    $wait = $state['pending'][$type] ?? null;
                    // A delay only counts while readings keep arriving; after a gap it starts again.
                    $since = is_array($wait) && $now - $wait[1] <= self::FRESH ? $wait[0] : $now;
                    if (!$critical && $now - $since < $delay) { $state['pending'][$type] = [$since, $now]; return; }
                    unset($state['pending'][$type]);
                    $db->run('insert into events(type,started,value,worst,critical,last_notified) values (?,?,?,?,?,?)',
                        [$type, $since, $value, $value, (int) $critical, $now]);
                    $notify = true;
                    self::queue($db, $s, $critical ? 'هشدار بحرانی' : 'هشدار', $type, $now, $since, $value, $value);
                    return;
                }
                $worst = self::num($open['worst']);
                if ($value !== null && ($worst === null || ($type === 'low' ? $value < $worst : $value > $worst))) $worst = $value;
                $escalate = $critical && !(int) $open['critical'];
                $remind = $open['ack_at'] === null && $now - (int) $open['last_notified'] >= $s['reminder'];
                $db->run('update events set worst = ?, critical = max(critical, ?), last_notified = ? where id = ?',
                    [$worst, (int) $critical, $escalate || $remind ? $now : $open['last_notified'], $open['id']]);
                if ($escalate || $remind) {
                    $notify = true;
                    self::queue($db, $s, $escalate ? 'تشدید وضعیت' : 'ادامه دارد', $type, $now, (int) $open['started'], $value, $worst);
                }
            };

            $check('api', $state['fails'] >= 2);
            $last = $db->latestSample();
            if ($last) {
                $stale = $now - (int) $last['ts'] > self::FRESH;
                // Out of service for a week: nothing new to open and nobody to keep reminding.
                if ($now - (int) $last['ts'] <= 7 * 86400) $check('offline', $stale);
                // Old data says nothing about the cabinet, so temperature events stay as they are.
                if (!$stale) {
                    $raw = $last[$s['channel']];
                    $t = Sensor::celsius($raw === null ? null : (float) $raw, (float) $s['divisor']);
                    $check('sensor', $t === null);
                    if ($t !== null) {
                        $check('high', $t > $s['high'], $t, $t > $s['high'] + $s['critical_margin'], $s['alert_delay']);
                        $check('low', $t < $s['low'], $t, $t < $s['low'] - $s['critical_margin'], $s['alert_delay']);
                        $recent = array_column($db->samples((int) $last['ts'] - 1200, (int) $last['ts']), $s['channel']);
                        $check('stuck', count($recent) >= 8 && count(array_unique($recent)) === 1, $t);
                        self::behaviour($db, $s, (int) $last['ts'], $check);
                    }
                }
            }
            $db->put('alert_state', $state);
            return $notify;
        });
    }

    /** Checks how the cabinet behaves over time, not just where the temperature is now. */
    private static function behaviour(Db $db, array $s, int $ts, callable $check): void
    {
        $window = max(6 * 3600, $s['no_cycle_minutes'] * 60);
        $series = Analysis::series($db->samples($ts - $window, $ts), $s);

        $open = fn (string $type) => (bool) $db->value('select 1 from events where type = ? and ended is null', [$type]);

        // Opens only when it lasts, and closes only clearly below the limit, so it does not flap.
        $six = Analysis::stats($series, $ts - 6 * 3600, $ts, $s);
        if ($six['covered'] >= 3 * 3600) {
            $limit = $s['duty_limit'] - ($open('overwork') ? 10 : 0);
            $check('overwork', $six['duty'] > $limit, null, false, 1800);
        }

        // Judged from the temperature itself: gentle cooling is too slow for the per-sample estimate.
        $span = $s['no_cycle_minutes'] * 60;
        $recent = array_values(array_filter($series, fn ($p) => $p['ts'] >= $ts - $span));
        if ($recent) {
            $peak = $recent[0]['t'];
            $fall = 0.0;
            foreach ($recent as $p) {
                $peak = max($peak, $p['t']);
                $fall = max($fall, $peak - $p['t']);
            }
            if ($fall >= 0.5) $check('nocycle', false);
            // Only a well covered window with a real rise is evidence; a flat line or a gap is not.
            elseif (Analysis::stats($recent, $ts - $span, $ts, $s)['observed'] >= 0.9 * $span
                && $recent[count($recent) - 1]['t'] - $recent[0]['t'] >= 1.0) $check('nocycle', true);
        }

        // A sharp rise (defrost or an open door) is logged for the record, without a message.
        $tail = array_values(array_filter($series, fn ($p) => $p['ts'] >= $ts - 360));
        if (!$tail) return;
        $low = $tail[0];
        foreach ($tail as $p) {
            if ($p['t'] < $low['t']) $low = $p;
            if ($p['t'] - $low['t'] < $s['jump_rise']) continue;
            if (!$db->value("select 1 from events where type = 'jump' and started between ? and ?", [$low['ts'] - 1800, $low['ts'] + 1800])) {
                $db->run("insert into events(type, started, ended, value, worst, last_notified) values ('jump', ?, ?, ?, ?, ?)",
                    [$low['ts'], $p['ts'], $p['t'], $p['t'], $ts]);
            }
            return;
        }
    }

    private static function num(mixed $v): ?float { return $v === null ? null : (float) $v; }

    private static function queue(Db $db, array $s, string $prefix, string $type, int $now, int $since, ?float $value, ?float $worst): void
    {
        $minutes = intdiv(max(0, $now - $since), 60);
        $lines = [$prefix . ' | ' . self::TITLES[$type], $s['name'], 'ساعت ' . date('H:i', $now) . ' · مدت ' . $minutes . ' دقیقه'];
        if ($value !== null) $lines[] = 'دمای فعلی ' . number_format($value, 2) . '°C';
        if ($worst !== null && ($type === 'high' || $type === 'low')) $lines[] = 'بدترین ' . number_format($worst, 2) . '°C';
        if ($type === 'overwork' || $type === 'nocycle') $lines[] = 'تخمین از روی دماست، نه اندازه‌گیری کمپرسور';
        if (!$s['bale']) return;
        $db->run('insert into outbox(chat_id, body, created) select chat_id, ?, ? from subscribers',
            [implode("\n", $lines), $now]);
    }
}

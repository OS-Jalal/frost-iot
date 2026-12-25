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
    ];

    public static function evaluate(Db $db, array $s, int $now, bool $apiOk): void
    {
        $db->tx(function () use ($db, $s, $now, $apiOk) {
            $state = $db->get('alert_state', ['fails' => 0, 'pending' => []]);
            $state['fails'] = $apiOk ? 0 : $state['fails'] + 1;
            $check = function (string $type, bool $bad, ?float $value = null, bool $critical = false, int $delay = 0)
                use ($db, $s, $now, &$state) {
                $open = $db->one('select * from events where type = ? and ended is null', [$type]);
                if (!$bad) {
                    unset($state['pending'][$type]);
                    if (!$open) return;
                    $db->run('update events set ended = ? where id = ?', [$now, $open['id']]);
                    self::queue($db, 'رفع مشکل', $type, $now, (int) $open['started'], $value, self::num($open['worst']));
                    return;
                }
                if (!$open) {
                    $since = $state['pending'][$type] ?? $now;
                    if (!$critical && $now - $since < $delay) { $state['pending'][$type] = $since; return; }
                    unset($state['pending'][$type]);
                    $db->run('insert into events(type,started,value,worst,critical,last_notified) values (?,?,?,?,?,?)',
                        [$type, $since, $value, $value, (int) $critical, $now]);
                    self::queue($db, $critical ? 'هشدار بحرانی' : 'هشدار', $type, $now, $since, $value, $value);
                    return;
                }
                $worst = self::num($open['worst']);
                if ($value !== null && ($worst === null || ($type === 'low' ? $value < $worst : $value > $worst))) $worst = $value;
                $escalate = $critical && !(int) $open['critical'];
                $remind = $open['ack_at'] === null && $now - (int) $open['last_notified'] >= $s['reminder'];
                $db->run('update events set worst = ?, critical = max(critical, ?), last_notified = ? where id = ?',
                    [$worst, (int) $critical, $escalate || $remind ? $now : $open['last_notified'], $open['id']]);
                if ($escalate || $remind) {
                    self::queue($db, $escalate ? 'تشدید وضعیت' : 'ادامه دارد', $type, $now, (int) $open['started'], $value, $worst);
                }
            };

            $check('api', $state['fails'] >= 2);
            $last = $db->latestSample();
            if ($last) {
                $stale = $now - (int) $last['ts'] > self::FRESH;
                $check('offline', $stale);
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
                    }
                }
            }
            $db->put('alert_state', $state);
        });
    }

    private static function num(mixed $v): ?float { return $v === null ? null : (float) $v; }

    private static function queue(Db $db, string $prefix, string $type, int $now, int $since, ?float $value, ?float $worst): void
    {
        $minutes = intdiv(max(0, $now - $since), 60);
        $lines = [$prefix . ' | ' . self::TITLES[$type], 'ساعت ' . date('H:i', $now) . ' · مدت ' . $minutes . ' دقیقه'];
        if ($value !== null) $lines[] = 'دمای فعلی ' . number_format($value, 2) . '°C';
        if ($worst !== null && ($type === 'high' || $type === 'low')) $lines[] = 'بدترین ' . number_format($worst, 2) . '°C';
        $db->run('insert into outbox(chat_id, body, created) select chat_id, ?, ? from subscribers',
            [implode("\n", $lines), $now]);
    }
}

<?php
declare(strict_types=1);
namespace Frost;

/** Shared monitoring settings used by the web app, the alert engine and the bot. */
final class Settings
{
    public const DEFAULTS = [
        'name' => 'یخچال آزمایشگاه', 'place' => 'Hiva · 1112',
        'low' => 2.0, 'high' => 8.0, 'critical_margin' => 3.0,
        'alert_delay' => 300, 'reminder' => 1800,
        'channel' => 'c', 'divisor' => 100, 'humidity' => false,
        'running_w' => 180.0, 'idle_w' => 8.0,
        'periodic_report' => true,
        // Alerts and reports of this device also go to the Bale bot.
        'bale' => true,
        'duty_limit' => 60, 'no_cycle_minutes' => 120, 'jump_rise' => 2.0,
    ];
    private const RANGES = [
        'low' => [-55, 85], 'high' => [-55, 85], 'critical_margin' => [0.5, 20],
        'alert_delay' => [0, 3600], 'reminder' => [300, 86400],
        'running_w' => [1, 100000], 'idle_w' => [0, 100000],
        'duty_limit' => [10, 100], 'no_cycle_minutes' => [30, 720], 'jump_rise' => [0.5, 20],
    ];

    public static function all(Db $db): array
    {
        return array_replace(self::DEFAULTS, $db->get('settings', []));
    }

    public static function update(Db $db, array $patch): array
    {
        $next = self::all($db);
        foreach ($patch as $key => $value) {
            if (!array_key_exists($key, self::DEFAULTS)) throw new \InvalidArgumentException("unknown:$key");
            $next[$key] = self::clean($key, $value);
        }
        if ($next['low'] >= $next['high']) throw new \InvalidArgumentException('range');
        if ($next['idle_w'] >= $next['running_w']) throw new \InvalidArgumentException('power');
        $db->put('settings', $next);
        return $next;
    }

    private static function clean(string $key, mixed $v): mixed
    {
        $bad = new \InvalidArgumentException("invalid:$key");
        if ($key === 'name' || $key === 'place') {
            $v = is_string($v) ? trim($v) : '';
            if ($v === '' || strlen($v) > 200) throw $bad;
            return $v;
        }
        if ($key === 'channel') return in_array($v, Sensor::CHANNELS, true) ? $v : throw $bad;
        if ($key === 'divisor') return in_array($v, [1, 10, 100, 1000], true) ? $v : throw $bad;
        if ($key === 'humidity' || $key === 'periodic_report' || $key === 'bale') return is_bool($v) ? $v : throw $bad;
        [$lo, $hi] = self::RANGES[$key];
        if (!is_int($v) && !is_float($v) || $v < $lo || $v > $hi) throw $bad;
        return is_int(self::DEFAULTS[$key]) ? (int) $v : (float) $v;
    }
}

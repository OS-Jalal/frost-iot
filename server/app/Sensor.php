<?php
declare(strict_types=1);
namespace Frost;

/** Parsing and validation of the Hiva feed. The device clock is Tehran wall time. */
final class Sensor
{
    public const CHANNELS = ['a', 'b', 'c', 'd', 'e'];

    public static function time(mixed $raw): ?int
    {
        if (!is_string($raw)) return null;
        $zone = new \DateTimeZone('Asia/Tehran');
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $raw, $zone);
        // Round-trip rejects overflow such as 31 February.
        return $date && $date->format('Y-m-d H:i:s') === $raw ? $date->getTimestamp() : null;
    }

    private static function number(mixed $v): ?float
    {
        if (is_int($v) || is_float($v)) return is_finite((float) $v) ? (float) $v : null;
        return is_string($v) && preg_match('/^\s*[-+]?\d+(\.\d+)?\s*$/', $v) ? (float) $v : null;
    }

    public static function latest(array $json, string $device, int $now): array
    {
        if ((string) ($json['clientID'] ?? '') !== $device) throw new \RuntimeException('Device mismatch');
        $ts = self::time($json['time_date'] ?? null);
        if ($ts === null || $ts > $now + 60) throw new \RuntimeException('Invalid device timestamp');
        $row = ['ts' => $ts];
        foreach (self::CHANNELS as $k) $row[$k] = self::number($json['input' . strtoupper($k)] ?? null);
        return $row;
    }

    /**
     * @param list<string> $times    blocks like "H:2026-12-20 14:38:00,14:40:00"
     * @param array<string,list<string>> $columns  channel => comma separated blocks
     */
    public static function archive(array $times, array $columns, int $now): array
    {
        $rows = [];
        foreach ($times as $i => $block) {
            if (!is_string($block) || !preg_match('/^H:(\d{4}-\d\d-\d\d) (.+)$/', $block, $m)) continue;
            $stamps = explode(',', $m[2]);
            $data = [];
            foreach ($columns as $key => $col) {
                $list = isset($col[$i]) && is_string($col[$i]) ? explode(',', $col[$i]) : [];
                // A rolled-over hour must never shift a whole channel.
                if (count($col) === count($times) && count($list) === count($stamps)) $data[$key] = $list;
            }
            foreach ($stamps as $j => $clock) {
                $ts = self::time($m[1] . ' ' . $clock);
                if ($ts === null || $ts > $now + 60) continue;
                $row = ['ts' => $ts];
                foreach (self::CHANNELS as $k) $row[$k] = isset($data[$k]) ? self::number($data[$k][$j]) : null;
                $rows[$ts] ??= $row;
            }
        }
        ksort($rows);
        return array_values($rows);
    }

    public static function celsius(?float $raw, float $divisor): ?float
    {
        // Error codes of the device (-153) and of the probe (-99, 99); larger ones fail the range check.
        if ($raw === null || in_array($raw, [-153.0, -99.0, 99.0], true)) return null;
        $t = $raw / $divisor;
        return $t >= -55 && $t < 85 ? $t : null;
    }
}

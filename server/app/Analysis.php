<?php
declare(strict_types=1);
namespace Frost;

/** Pure calculations over samples. Compressor state is an estimate from the temperature slope. */
final class Analysis
{
    public const GAP = 180;
    /** A "cooling" state not confirmed by a new drop for this long is no longer known. */
    private const HOLD = 600;

    /** @return list<array{ts:int,t:float,rh:?float,on:?bool}> */
    public static function series(array $rows, array $s): array
    {
        $out = [];
        $prevTs = null; // timestamp of the last *valid* sample, null after a fault
        $dropAt = 0; // when cooling was last seen
        foreach ($rows as $row) {
            $raw = $row[$s['channel']] ?? null;
            $t = Sensor::celsius($raw === null ? null : (float) $raw, (float) $s['divisor']);
            if ($t === null) { $prevTs = null; continue; }
            $hum = $row['e'] ?? null;
            $point = [
                'ts' => (int) $row['ts'], 't' => $t,
                'rh' => $s['humidity'] && $hum !== null && $hum >= 0 && $hum <= 10000 ? $hum / 100 : null,
                'on' => null,
            ];
            $i = count($out) - 1;
            if ($i >= 0 && $prevTs === $out[$i]['ts'] && $point['ts'] - $prevTs <= self::GAP) {
                $diff = $t - $out[$i]['t'];
                $carried = $i > 0 && $out[$i]['ts'] - $out[$i - 1]['ts'] <= self::GAP ? $out[$i - 1]['on'] : null;
                if ($diff <= -0.12) $dropAt = $point['ts'];
                elseif ($carried === true && $point['ts'] - $dropAt > self::HOLD) $carried = null;
                $out[$i]['on'] = $diff <= -0.12 ? true : ($diff >= 0.05 ? false : $carried);
            }
            $out[] = $point;
            $prevTs = $point['ts'];
        }
        return $out;
    }

    public static function stats(array $series, int $from, int $to, array $s, bool $daily = false): array
    {
        $count = 0; $sum = 0.0; $min = null; $max = null;
        $covered = 0; $running = 0; $observed = 0; $outside = 0; $starts = 0; $ws = 0.0;
        foreach ($series as $i => $p) {
            // Include the interval up to midnight, but count the sample on its own day.
            if ($p['ts'] >= $from && $p['ts'] <= $to && (!$daily || date('Y-m-d', $p['ts']) === date('Y-m-d', $from))) {
                $count++; $sum += $p['t'];
                $min = $min === null ? $p['t'] : min($min, $p['t']);
                $max = $max === null ? $p['t'] : max($max, $p['t']);
            }
            $next = $series[$i + 1] ?? null;
            if ($next === null || $next['ts'] - $p['ts'] > self::GAP) continue;
            $dt = max(0, min($next['ts'], $to) - max($p['ts'], $from));
            if ($dt === 0) continue;
            $observed += $dt;
            if ($p['t'] < $s['low'] || $p['t'] > $s['high']) $outside += $dt;
            if ($p['on'] === null) continue;
            $covered += $dt;
            $ws += $dt * ($p['on'] ? $s['running_w'] : $s['idle_w']);
            if ($p['on']) $running += $dt;
            elseif ($next['on'] === true) $starts++;
        }
        return [
            'samples' => $count,
            'min' => $min, 'max' => $max, 'avg' => $count ? $sum / $count : null,
            'covered' => $covered, 'observed' => $observed, 'outside' => $observed ? $outside : null,
            'running' => $running, 'starts' => $starts,
            'duty' => $covered ? $running * 100 / $covered : null,
            'kwh' => $covered ? $ws / 3600000 : null,
        ];
    }
}

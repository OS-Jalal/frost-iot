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

    /** How fast a rise must be: within this window. */
    private const DOOR_WINDOW = 360;
    /** How far the two ends of a rise may differ in clock time and still be "the same hour". */
    private const SAME_HOUR = 1200;

    /**
     * Door openings estimated from the temperature alone: a rise of at least $rise degrees within
     * six minutes. A rise that comes back at the same hour on three other days of the surrounding
     * week is the fridge's own defrost. Openings too short to warm the sensor are not seen.
     *
     * @param list<array{ts:int,t:float}> $series
     * @return list<array{start:int,end:int,from:float,peak:float,kind:string}>
     */
    public static function doors(array $series, float $rise): array
    {
        $found = [];
        $open = null;
        $first = 0; // oldest reading a new rise may be measured from
        foreach ($series as $i => $p) {
            if ($open !== null) {
                // Still opening only while the climb stays quick; slow warming afterwards is the normal cycle.
                if ($p['t'] >= $step + 0.3 && $p['ts'] - $open['end'] <= 240) {
                    $step = $open['peak'] = max($open['peak'], $p['t']);
                    $open['end'] = $p['ts'];
                    continue;
                }
                if ($p['t'] > $open['peak'] - 0.5 && $p['ts'] - $open['end'] <= 240) { $open['peak'] = max($open['peak'], $p['t']); continue; }
                $found[] = $open;
                $open = null;
                $first = $i;
            }
            while ($series[$first]['ts'] < $p['ts'] - self::DOOR_WINDOW) $first++;
            $low = $series[$first];
            for ($j = $first + 1; $j < $i; $j++) if ($series[$j]['t'] <= $low['t']) $low = $series[$j];
            if ($p['t'] - $low['t'] >= $rise) {
                $open = ['start' => $low['ts'], 'end' => $p['ts'], 'from' => $low['t'], 'peak' => $p['t']];
                $step = $p['t'];
            }
        }
        if ($open !== null) $found[] = $open;

        // Tehran is UTC+03:30.
        $at = array_map(fn ($e) => [intdiv($e['start'] + 12600, 86400), ($e['start'] + 12600) % 86400], $found);
        foreach ($found as $i => &$e) {
            [$day, $clock] = $at[$i];
            $days = [];
            foreach ($at as [$other, $time]) {
                $apart = abs($time - $clock);
                if ($other !== $day && abs($other - $day) <= 7 && min($apart, 86400 - $apart) <= self::SAME_HOUR) $days[$other] = true;
            }
            $e['kind'] = count($days) >= 3 ? 'defrost' : 'door';
        }
        return $found;
    }

    /** The openings that started inside a range; a week around it tells a defrost from a door. */
    public static function doorsBetween(Db $db, array $s, int $from, int $to): array
    {
        $series = self::series($db->samples($from - 7 * 86400, $to + 7 * 86400), $s);
        return array_values(array_filter(self::doors($series, (float) $s['jump_rise']),
            fn ($e) => $e['start'] >= $from && $e['start'] <= $to));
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

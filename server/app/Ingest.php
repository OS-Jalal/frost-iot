<?php
declare(strict_types=1);
namespace Frost;

/** One cron pass: fetch, store, evaluate. */
final class Ingest
{
    /**
     * @param callable(string):array $fetch
     * @return bool true when something new deserves a notification
     */
    public static function run(Db $db, callable $fetch, string $device, int $now): bool
    {
        $started = microtime(true);
        $errors = [];
        $apiOk = false;
        try {
            $db->addSamples([Sensor::latest($fetch("log-last-data?id=$device"), $device, $now)]);
            $apiOk = true;
        } catch (\Throwable $e) {
            $errors[] = 'latest: ' . $e->getMessage();
        }
        try {
            $newest = (int) $db->value('select coalesce(max(ts), 0) from samples where ts < ?', [$now - 600]);
            $backfill = (int) $db->value('select count(*) from samples') < 100 || $now - $newest > 3600;
            // The archive is heavier, so it is read every five minutes or when history has a hole.
            if ($apiOk && ($backfill || $now - $db->get('archive_at', 0) >= 300)) {
                $db->addSamples(self::archive($fetch, $device, $backfill ? 1000 : 50, $now));
                $db->put('archive_at', $now);
            }
        } catch (\Throwable $e) {
            $errors[] = 'archive: ' . $e->getMessage();
        }
        $notify = Alerts::evaluate($db, Settings::all($db), $now, $apiOk);
        $db->run('delete from runs where ts < ?', [$now - 30 * 86400]);
        $db->run('insert or replace into runs(ts, ms, ok, error) values (?, ?, ?, ?)',
            [$now, (int) round((microtime(true) - $started) * 1000), (int) !$errors, implode('; ', $errors) ?: null]);
        return $notify;
    }

    public static function archive(callable $fetch, string $device, int $rows, int $now): array
    {
        // One request carries the times and every channel.
        $inputs = array_map(fn ($k) => 'input' . strtoupper($k), Sensor::CHANNELS);
        $data = $fetch("array-data?id=$device&row=$rows&in=time_date," . implode(',', $inputs));
        $times = $data['time_date'] ?? null;
        if (!is_array($times)) throw new \RuntimeException('bad column time_date');
        $columns = [];
        foreach (Sensor::CHANNELS as $k) {
            // A missing channel stays empty.
            if (is_array($data['input' . strtoupper($k)] ?? null)) $columns[$k] = $data['input' . strtoupper($k)];
        }
        return Sensor::archive($times, $columns, $now);
    }
}

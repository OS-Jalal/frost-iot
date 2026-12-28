<?php
declare(strict_types=1);
namespace Frost;

/** One cron pass: fetch, store, evaluate. */
final class Ingest
{
    /** Seconds between polls of one device; devices store a reading every two minutes. */
    public const POLL_EVERY = 115;
    public const ARCHIVE_EVERY = 1800;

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
            $data = $fetch("log-last-data?id=$device");
            $db->addSamples([Sensor::latest($data, $device, $now)]);
            // Open dashboards read this instead of asking Hiva themselves.
            $db->put('latest', ['at' => $now, 'data' => $data]);
            $apiOk = true;
        } catch (\Throwable $e) {
            $errors[] = 'latest: ' . $e->getMessage();
        }
        try {
            // Hiva asks for few requests: the archive only fills what polling missed, twice an hour.
            // A silent device has a permanent hole, so the hole alone must not trigger a request.
            if ($apiOk && $now - $db->get('archive_at', 0) >= self::ARCHIVE_EVERY) {
                $db->addSamples(self::archive($fetch, $device, self::archiveRows($db, $now), $now));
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

    /** A long history for a new device or a hole, otherwise only the last few records. */
    public static function archiveRows(Db $db, int $now): int
    {
        $newest = (int) $db->value('select coalesce(max(ts), 0) from samples where ts < ?', [$now - 600]);
        return (int) $db->value('select count(*) from samples') < 100 || $now - $newest > 3600 ? 1000 : 10;
    }

    public static function archivePath(string $device, int $rows): string
    {
        return "array-data?id=$device&row=$rows&in=" . self::inputs();
    }

    /** One request carries the times and every channel. */
    private static function inputs(): string
    {
        return 'time_date,' . implode(',', array_map(fn ($k) => 'input' . strtoupper($k), Sensor::CHANNELS));
    }

    public static function archive(callable $fetch, string $device, int $rows, int $now): array
    {
        return self::rows($fetch(self::archivePath($device, $rows)), $now);
    }

    /** Every reading between two Tehran dates (Y-m-d), both included. */
    public static function archiveRange(callable $fetch, string $device, string $from, string $to, int $now): array
    {
        // Some days hold a reading every few seconds; one a minute is plenty and keeps reports small.
        $minutes = [];
        foreach (self::rows($fetch("array-data?id=$device&from=$from&to=$to&in=" . self::inputs()), $now) as $row) {
            $minutes[intdiv($row['ts'], 60)] ??= $row;
        }
        return array_values($minutes);
    }

    private static function rows(array $data, int $now): array
    {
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

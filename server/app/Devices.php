<?php
declare(strict_types=1);
namespace Frost;

/**
 * The primary device lives in the main database. Every other device gets its own file with the
 * same data tables, with the main database attached for users, subscribers and the outbox.
 */
final class Devices
{
    private const LIMIT = 2000;

    /** @return list<string> */
    public static function ids(Db $main, array $config): array
    {
        $primary = (string) ($config['device_id'] ?? '1112');
        return array_values(array_unique([$primary, ...$main->get('devices', [])]));
    }

    public static function open(Db $main, array $config, string $id): Db
    {
        if ($id === self::ids($main, $config)[0]) return $main;
        return Db::open(dirname($config['db']) . "/device-$id.sqlite", $config['db']);
    }

    /** @param callable(string):array $fetch used to prove the device exists before it is added */
    public static function add(Db $main, array $config, string $id, callable $fetch, int $now): void
    {
        $ids = self::ids($main, $config);
        if (!preg_match('/^\d{1,8}$/D', $id) || in_array($id, $ids, true) || count($ids) >= self::LIMIT) {
            throw new \InvalidArgumentException('device');
        }
        try { Sensor::latest($fetch("log-last-data?id=$id"), $id, $now); }
        catch (\Throwable) { throw new \InvalidArgumentException('unreachable'); }
        $main->put('devices', [...$main->get('devices', []), $id]);
        $db = self::open($main, $config, $id);
        if ($db->get('settings') === null) Settings::update($db, ['name' => "دستگاه $id", 'place' => "Hiva · $id"]);
        self::remember($main, $id, Settings::all($db)['name']);
    }

    /**
     * Display names, cached so a list of hundreds of devices does not open hundreds of databases.
     * @param list<string> $ids
     * @return array<string,string>
     */
    public static function names(Db $main, array $config, array $ids): array
    {
        $names = $main->get('device_names', []);
        $missing = array_filter($ids, fn ($id) => !isset($names[$id]));
        foreach ($missing as $id) $names[$id] = Settings::all(self::open($main, $config, (string) $id))['name'];
        if ($missing) $main->put('device_names', $names);
        return $names;
    }

    public static function remember(Db $main, string $id, string $name): void
    {
        $names = $main->get('device_names', []);
        if (($names[$id] ?? null) === $name) return;
        $names[$id] = $name;
        $main->put('device_names', $names);
    }

    /** Adds a device that Hiva itself listed for a customer. Existing settings are left alone. */
    public static function register(Db $main, array $config, string $id, array $settings): bool
    {
        $added = $main->tx(function () use ($main, $config, $id) {
            $ids = self::ids($main, $config);
            if (in_array($id, $ids, true)) return true;
            if (count($ids) >= self::LIMIT) return false;
            $main->put('devices', [...$main->get('devices', []), $id]);
            return true;
        });
        if ($added) {
            $db = self::open($main, $config, $id);
            if ($db->get('settings') === null) Settings::update($db, $settings);
            self::remember($main, $id, Settings::all($db)['name']);
        }
        return $added;
    }

    /** History stays on disk, so adding the device again brings it back. */
    public static function remove(Db $main, array $config, string $id): bool
    {
        $extra = $main->get('devices', []);
        if ($id === self::ids($main, $config)[0] || !in_array($id, $extra, true)) return false;
        $main->tx(function () use ($main, $extra, $id) {
            $main->run('delete from user_devices where device = ?', [$id]);
            $main->put('devices', array_values(array_diff($extra, [$id])));
        });
        return true;
    }
}

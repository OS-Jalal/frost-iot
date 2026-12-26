<?php
declare(strict_types=1);
namespace Frost;

/**
 * The primary device lives in the main database. Every other device gets its own file with the
 * same data tables, with the main database attached for users, subscribers and the outbox.
 */
final class Devices
{
    private const LIMIT = 10;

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
        try { Sensor::latest($fetch("loglastjson81.php?id=$id"), $id, $now); }
        catch (\Throwable) { throw new \InvalidArgumentException('unreachable'); }
        $main->put('devices', [...$main->get('devices', []), $id]);
        $db = self::open($main, $config, $id);
        if ($db->get('settings') === null) Settings::update($db, ['name' => "دستگاه $id", 'place' => "Hiva · $id"]);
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

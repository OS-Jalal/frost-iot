<?php
declare(strict_types=1);
namespace Frost;

/**
 * Sign-in with a Hiva account. Hiva checks the password; Frost never stores it. Such an account is
 * always a viewer, and its devices are exactly what Hiva lists for it.
 */
final class HivaAccounts
{
    /** How old the device list may get before it is read from Hiva again. */
    private const REFRESH = 600;

    /**
     * @param callable(string,array):array $post
     * @return ?array the signed-in user, or null when Hiva rejects the password
     * @throws \RuntimeException when Hiva cannot be reached
     */
    public static function login(Db $main, array $config, callable $post, string $username, string $password, int $now): ?array
    {
        if (!preg_match('/^[^\x00-\x20\x7F]{2,64}$/D', $username) || $password === '') return null;
        if (($post('user-check', ['usr' => $username, 'pass' => $password])['success'] ?? null) !== true) return null;
        $devices = Hiva::devicesOf($post, $username);
        $user = $main->one('select id, username, source from users where username = ?', [$username]);
        if ($user && $user['source'] !== 'hiva') return null;
        if (!$user) {
            // A random password nobody knows: the local check can never succeed for this account.
            $main->run("insert or ignore into users(username, password, role, source) values (?, ?, 'viewer', 'hiva')",
                [$username, password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT)]);
            $user = $main->one('select id, username from users where username = ?', [$username]);
        }
        $uid = (int) $user['id'];
        self::grant($main, $config, $uid, $devices, $now);
        return ['id' => $uid, 'username' => $user['username'], 'role' => 'viewer'];
    }

    /** Follows changes made in Hiva while the account stays signed in. */
    public static function refresh(Db $main, array $config, callable $post, array $user, int $now): void
    {
        $row = $main->one('select source, synced from users where id = ?', [$user['id']]);
        if (($row['source'] ?? '') !== 'hiva' || $now - (int) $row['synced'] < self::REFRESH) return;
        try {
            self::grant($main, $config, (int) $user['id'], Hiva::devicesOf($post, $user['username']), $now);
        } catch (\Throwable) {
            // An outage keeps what is already granted; the next request tries again.
        }
    }

    private static function grant(Db $main, array $config, int $uid, array $devices, int $now): void
    {
        $granted = [];
        foreach ($devices as $id => $item) {
            $id = (string) $id;
            if (Devices::register($main, $config, $id, self::initial($id, $item))) $granted[] = $id;
        }
        $main->tx(function () use ($main, $uid, $granted, $now) {
            $main->run('delete from user_devices where user_id = ?', [$uid]);
            foreach ($granted as $id) $main->run('insert into user_devices(user_id,device) values (?,?)', [$uid, $id]);
            if (!$granted) $main->run('delete from push where user_id = ?', [$uid]);
            $main->run('update users set synced = ? where id = ?', [$now, $uid]);
        });
    }

    /** Starting settings of a device seen for the first time, taken from its Hiva labels. */
    private static function initial(string $id, array $item): array
    {
        $labels = is_array($item['labels'] ?? null) ? $item['labels'] : [];
        $name = is_string($labels['deviceName'] ?? null) ? trim(\utf8_cut($labels['deviceName'], 60)) : '';
        $settings = ['name' => $name !== '' ? $name : "دستگاه $id", 'place' => "Hiva · $id"];

        $channel = null;
        foreach (Sensor::CHANNELS as $k) {
            $label = $labels['input' . strtoupper($k)] ?? null;
            if (is_string($label) && preg_match('/دما|temp/iu', $label)) { $channel = $k; break; }
        }
        $active = $item['active_input'] ?? null;
        if ($channel === null && is_array($active) && count($active) === 1 && is_string($active[0] ?? null)) {
            $only = strtolower(substr($active[0], -1));
            if (in_array($only, Sensor::CHANNELS, true)) $channel = $only;
        }
        if ($channel !== null) $settings['channel'] = $channel;

        $report = is_array($item['config report'] ?? null) ? $item['config report'] : [];
        $k = strtoupper($channel ?? 'c');
        $low = $report["min$k"] ?? null;
        $high = $report["max$k"] ?? null;
        if ((string) ($report["en$k"] ?? '') === '1' && is_numeric($low) && is_numeric($high)
            && $low >= -55 && $high <= 85 && $low < $high) {
            $settings['low'] = (float) $low;
            $settings['high'] = (float) $high;
        }
        return $settings;
    }
}

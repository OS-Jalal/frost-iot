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

    /** Applies a fresh device list of an account; writes only what changed. */
    public static function sync(Db $main, array $config, int $uid, array $devices, int $now): void
    {
        $wanted = array_map('strval', array_keys(array_filter($devices, self::measuresTemperature(...))));
        $held = array_column($main->all('select device from user_devices where user_id = ?', [$uid]), 'device');
        if (array_diff($wanted, $held) || array_diff($held, $wanted)) self::grant($main, $config, $uid, $devices, $now);
        else $main->run('update users set synced = ? where id = ?', [$now, $uid]);
    }

    private static function grant(Db $main, array $config, int $uid, array $devices, int $now): void
    {
        $granted = [];
        foreach ($devices as $id => $item) {
            $id = (string) $id;
            if (!self::measuresTemperature($item)) continue;
            if (Devices::register($main, $config, $id, self::initial($id, $item))) $granted[] = $id;
        }
        $main->tx(function () use ($main, $uid, $granted, $now) {
            $main->run('delete from user_devices where user_id = ?', [$uid]);
            foreach ($granted as $id) $main->run('insert into user_devices(user_id,device) values (?,?)', [$uid, $id]);
            if (!$granted) $main->run('delete from push where user_id = ?', [$uid]);
            $main->run('update users set synced = ? where id = ?', [$now, $uid]);
        });
    }

    /**
     * Hiva also serves other machines, such as oxygen generators; showing their readings as
     * degrees would raise false alarms. A device is left out only when its labels say so.
     */
    private static function measuresTemperature(array $item): bool
    {
        $labels = is_array($item['labels'] ?? null) ? $item['labels'] : [];
        $other = false;
        foreach (is_array($item['active_input'] ?? null) ? $item['active_input'] : [] as $input) {
            $label = is_string($input) && is_string($labels[$input] ?? null) ? $labels[$input] : '';
            if (preg_match('/دما|temp/iu', $label)) return true;
            if (preg_match('/اکسیژن|فشار|جر[یي]ان|oxygen|pressure|flow/iu', $label)) $other = true;
        }
        return !$other;
    }

    /** Starting settings of a device seen for the first time, taken from its Hiva labels. */
    private static function initial(string $id, array $item): array
    {
        $labels = is_array($item['labels'] ?? null) ? $item['labels'] : [];
        $name = is_string($labels['deviceName'] ?? null) ? trim(\utf8_cut($labels['deviceName'], 60)) : '';
        // The bot belongs to the operator: a customer's device stays out of it unless an admin adds it.
        $settings = ['name' => $name !== '' ? $name : "دستگاه $id", 'place' => "Hiva · $id",
            'bale' => false, 'periodic_report' => false];

        $channel = null;
        foreach (Sensor::CHANNELS as $k) {
            $label = $labels['input' . strtoupper($k)] ?? null;
            if (is_string($label) && preg_match('/دما|temp/iu', $label)) { $channel = $k; break; }
        }
        // Without a telling label, take the first input the device actually uses.
        foreach (is_array($item['active_input'] ?? null) ? $item['active_input'] : [] as $input) {
            if ($channel !== null) break;
            $k = is_string($input) ? strtolower(substr($input, -1)) : '';
            if (in_array($k, Sensor::CHANNELS, true)) $channel = $k;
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

<?php
declare(strict_types=1);
namespace Frost;

/**
 * Web Push without a payload: the push only wakes the service worker, which then reads the open
 * alerts over the signed-in API. That way no alert text ever passes through the push service.
 */
final class Push
{
    private const HOSTS = '/^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/D';

    /** Guards against the server being told to POST to an arbitrary address. */
    public static function allowed(string $endpoint): bool
    {
        $u = parse_url($endpoint);
        return strlen($endpoint) <= 1000 && ($u['scheme'] ?? '') === 'https' && !isset($u['port']) && !isset($u['user'])
            && preg_match(self::HOSTS, $u['host'] ?? '') === 1;
    }

    private static function b64(string $data): string { return rtrim(strtr(base64_encode($data), '+/', '-_'), '='); }

    /** @return array{private:string,public:string} created once and kept in the database */
    public static function keys(Db $db): array
    {
        return $db->tx(function () use ($db) {
            if ($keys = $db->get('vapid')) return $keys;
            $options = ['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC];
            $key = openssl_pkey_new($options);
            if (!$key || !openssl_pkey_export($key, $pem)) throw new \RuntimeException('Could not create the push key');
            $ec = openssl_pkey_get_details($key)['ec'];
            $pad = fn (string $v) => str_pad($v, 32, "\0", STR_PAD_LEFT);
            $keys = ['private' => $pem, 'public' => self::b64("\x04" . $pad($ec['x']) . $pad($ec['y']))];
            $db->put('vapid', $keys);
            return $keys;
        });
    }

    public static function token(string $pem, string $audience, string $subject, int $now): string
    {
        $data = self::b64(json_encode(['typ' => 'JWT', 'alg' => 'ES256'])) . '.'
            . self::b64(json_encode(['aud' => $audience, 'exp' => $now + 3600, 'sub' => $subject], JSON_UNESCAPED_SLASHES));
        if (!openssl_sign($data, $der, $pem, OPENSSL_ALGO_SHA256)) throw new \RuntimeException('Signing failed');
        // OpenSSL returns DER (two integers); JWT wants them as two 32 byte blocks.
        $at = ord($der[1]) & 0x80 ? 3 : 2;
        $raw = '';
        for ($i = 0; $i < 2; $i++) {
            $len = ord($der[$at + 1]);
            $raw .= str_pad(ltrim(substr($der, $at + 2, $len), "\0"), 32, "\0", STR_PAD_LEFT);
            $at += 2 + $len;
        }
        return $data . '.' . self::b64($raw);
    }

    /** @param callable(string,list<string>):int|null $post returns the HTTP status */
    public static function notify(Db $db, array $config, int $now, ?callable $post = null, ?array $devices = null): void
    {
        // Only accounts that can still see a device are woken: a viewer without access, or one whose
        // account no longer exists, gets nothing. The push itself carries no content.
        $subscriptions = $db->all("select p.endpoint from push p join users u on u.id = p.user_id
            where u.role = 'admin' or exists (select 1 from user_devices d where d.user_id = u.id)
            order by random()");
        // Only the accounts of the devices that changed are woken; administrators always.
        if ($devices !== null) {
            $concerned = array_column($db->all("select id from users where role = 'admin'"), 'id');
            foreach ($db->all('select user_id, device from user_devices') as $row) {
                if (in_array($row['device'], $devices, true)) $concerned[] = $row['user_id'];
            }
            $subscriptions = array_values(array_filter($db->all('select endpoint, user_id from push order by random()'),
                fn ($p) => in_array($p['user_id'], $concerned)));
        }
        $deadline = microtime(true) + 20;
        if (!$subscriptions) return;
        $post ??= self::post(...);
        $keys = self::keys($db);
        $subject = str_starts_with((string) ($config['site_url'] ?? ''), 'https://') ? $config['site_url'] : 'mailto:admin@example.com';
        foreach ($subscriptions as ['endpoint' => $endpoint]) {
            if (microtime(true) > $deadline) break;
            try {
                $token = self::token($keys['private'], 'https://' . parse_url($endpoint, PHP_URL_HOST), $subject, $now);
                $status = $post($endpoint, ['TTL: 86400', 'Urgency: high', 'Content-Length: 0',
                    "Authorization: vapid t=$token, k={$keys['public']}"]);
                if ($status === 404 || $status === 410) $db->run('delete from push where endpoint = ?', [$endpoint]);
            } catch (\Throwable $e) {
                error_log('frost push: ' . $e->getMessage());
            }
        }
    }

    private static function post(string $url, array $headers): int
    {
        $h = curl_init($url);
        curl_setopt_array($h, [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => '', CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 6, CURLOPT_FOLLOWLOCATION => false,
        ]);
        \use_system_ca($h);
        curl_exec($h);
        return (int) curl_getinfo($h, CURLINFO_RESPONSE_CODE);
    }
}

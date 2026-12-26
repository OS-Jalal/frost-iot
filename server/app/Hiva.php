<?php
declare(strict_types=1);
namespace Frost;

/** Read-only client for the device data host: https://hivaind.ir/api/API-Docs.html */
final class Hiva
{
    private const ENDPOINTS = ['log-last-data', 'array-data', 'all-data-user', 'user-check'];

    public static function token(): string
    {
        return trim(getenv('HIVA_JWT') ?: (config()['hiva_jwt'] ?? ''));
    }

    /** The one token reads every customer's data, so it stays on the server. */
    public static function post(string $endpoint, array $params): array
    {
        if (!in_array($endpoint, self::ENDPOINTS, true)) throw new \InvalidArgumentException('endpoint');
        $jwt = self::token();
        if (!$jwt || preg_match('/\s/', $jwt)) throw new \RuntimeException('Hiva credential missing');
        $h = curl_init("https://hivaind.ir/api/$endpoint.php");
        curl_setopt_array($h, [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($params, JSON_THROW_ON_ERROR),
            CURLOPT_HTTPHEADER => ['Authorization: Bearer '.$jwt,'Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 9,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        ]);
        \use_system_ca($h);
        $body = curl_exec($h);
        $status = curl_getinfo($h, CURLINFO_RESPONSE_CODE);
        // Never put the request or the answer in an error: user-check carries a password both ways.
        if (!is_string($body) || $status !== 200) throw new \RuntimeException("Hiva HTTP $status");
        return json_decode($body, true, 32, JSON_THROW_ON_ERROR);
    }

    /** The devices of one Hiva user, keyed by device number. */
    public static function devicesOf(callable $post, string $usr): array
    {
        $devices = [];
        try {
            $list = $post('all-data-user', ['usr' => $usr]);
        } catch (\RuntimeException $e) {
            if ($e->getMessage() !== 'Hiva HTTP 404') throw $e;
            $list = []; // Hiva answers 404 for a user it has no devices for.
        }
        foreach ($list as $item) {
            if (!is_array($item)) throw new \RuntimeException('Bad Hiva device list');
            $id = (string) ($item['clientID'] ?? '');
            if (preg_match('/^\d{1,8}$/D', $id)) $devices[$id] = $item;
        }
        return $devices;
    }

    public static function inventory(string $usr): array
    {
        return array_map('strval', array_keys(self::devicesOf(self::post(...), $usr)));
    }

    // The ingestion callback contract: a fixed set of paths. Never forward a caller-supplied URL.
    public static function fetch(string $path): array
    {
        parse_str(parse_url($path, PHP_URL_QUERY) ?: '', $q);
        $id = (string) ($q['id'] ?? '');
        if (!preg_match('/^\d{1,8}$/D', $id)) throw new \InvalidArgumentException('device');
        if (str_starts_with($path, 'log-last-data?')) return self::post('log-last-data', ['id' => $id]);
        $inputs = explode(',', (string) ($q['in'] ?? ''));
        foreach ($inputs as $key) {
            if (!preg_match('/^(time_date|input[A-P])$/D', $key)) throw new \InvalidArgumentException('input');
        }
        $data = self::post('array-data', ['id' => $id, 'in' => $inputs, 'row' => max(1, min(1000, (int) ($q['row'] ?? 1)))]);
        if (!is_array($data['time_date'] ?? null)) throw new \RuntimeException('Bad Hiva column');
        $out = [];
        foreach ($inputs as $key) {
            if (!is_array($data[$key] ?? null)) continue;
            $out[$key] = array_map(static fn ($v) => $key === 'time_date' && Sensor::time($v) !== null ? 'H:' . $v : (string) $v, $data[$key]);
        }
        return $out;
    }
}

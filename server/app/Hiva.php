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

    /** How many requests may be in flight at once. */
    private const PARALLEL = 8;

    /** The one token reads every customer's data, so it stays on the server. */
    public static function post(string $endpoint, array $params): array
    {
        $h = self::handle($endpoint, $params);
        return self::answer(curl_exec($h), $h);
    }

    /**
     * The same requests, several at a time. A failed request is returned as its exception.
     *
     * @param array<array-key,array{0:string,1:array}> $requests
     * @return array<array-key,array|\Throwable>
     */
    public static function postMany(array $requests): array
    {
        $out = [];
        foreach (array_chunk($requests, self::PARALLEL, true) as $batch) {
            $multi = curl_multi_init();
            $handles = [];
            foreach ($batch as $key => [$endpoint, $params]) {
                try {
                    curl_multi_add_handle($multi, $handles[$key] = self::handle($endpoint, $params));
                } catch (\Throwable $e) {
                    $out[$key] = $e;
                }
            }
            do {
                $status = curl_multi_exec($multi, $running);
                if ($running) curl_multi_select($multi, 1.0);
            } while ($running && $status === CURLM_OK);
            foreach ($handles as $key => $h) {
                try { $out[$key] = self::answer(curl_multi_getcontent($h), $h); }
                catch (\Throwable $e) { $out[$key] = $e; }
                curl_multi_remove_handle($multi, $h);
            }
            curl_multi_close($multi);
        }
        return $out;
    }

    private static function handle(string $endpoint, array $params): \CurlHandle
    {
        if (!in_array($endpoint, self::ENDPOINTS, true)) throw new \InvalidArgumentException('endpoint');
        $jwt = self::token();
        if (!$jwt || preg_match('/\s/', $jwt)) throw new \RuntimeException('Hiva credential missing');
        $h = curl_init("https://hivaind.ir/api/$endpoint.php");
        curl_setopt_array($h, [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($params, JSON_THROW_ON_ERROR),
            CURLOPT_HTTPHEADER => ['Authorization: Bearer '.$jwt,'Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => isset($params['from']) ? 30 : 9,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        ]);
        \use_system_ca($h);
        return $h;
    }

    private static function answer(mixed $body, \CurlHandle $h): array
    {
        $status = curl_getinfo($h, CURLINFO_RESPONSE_CODE);
        // Never put the request or the answer in an error: user-check carries a password both ways.
        if (!is_string($body) || $status !== 200) throw new \RuntimeException(self::failure($status, $body));
        return json_decode($body, true, 32, JSON_THROW_ON_ERROR);
    }

    /** The message of a failed request; it never repeats what Hiva answered. */
    public static function failure(int $status, mixed $body): string
    {
        return $status === 400 && is_string($body) && str_contains($body, 'Too many records')
            ? 'Hiva too many records' : "Hiva HTTP $status";
    }

    /** The devices of one Hiva user, keyed by device number. */
    public static function devicesOf(callable $post, string $usr): array
    {
        try {
            $list = $post('all-data-user', ['usr' => $usr]);
        } catch (\RuntimeException $e) {
            if ($e->getMessage() !== 'Hiva HTTP 404') throw $e;
            $list = []; // Hiva answers 404 for a user it has no devices for.
        }
        return self::keyed($list);
    }

    /** An all-data-user answer keyed by device number. */
    public static function keyed(array $list): array
    {
        $devices = [];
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
        [$endpoint, $params] = self::request($path);
        return self::shape($path, self::post($endpoint, $params));
    }

    /**
     * @param list<string> $paths
     * @return array<string,array|\Throwable> keyed by path
     */
    public static function fetchMany(array $paths): array
    {
        $out = $requests = [];
        foreach ($paths as $path) {
            try { $requests[$path] = self::request($path); }
            catch (\Throwable $e) { $out[$path] = $e; }
        }
        foreach (self::postMany($requests) as $path => $data) {
            try { $out[$path] = $data instanceof \Throwable ? $data : self::shape($path, $data); }
            catch (\Throwable $e) { $out[$path] = $e; }
        }
        return $out;
    }

    /** @return array{0:string,1:array} endpoint and body of an ingestion path */
    private static function request(string $path): array
    {
        parse_str(parse_url($path, PHP_URL_QUERY) ?: '', $q);
        $id = (string) ($q['id'] ?? '');
        if (!preg_match('/^\d{1,8}$/D', $id)) throw new \InvalidArgumentException('device');
        if (str_starts_with($path, 'log-last-data?')) return ['log-last-data', ['id' => $id]];
        $inputs = explode(',', (string) ($q['in'] ?? ''));
        foreach ($inputs as $key) {
            if (!preg_match('/^(time_date|input[A-P])$/D', $key)) throw new \InvalidArgumentException('input');
        }
        if (!isset($q['from'])) {
            return ['array-data', ['id' => $id, 'in' => $inputs, 'row' => max(1, min(1000, (int) ($q['row'] ?? 1)))]];
        }
        $range = [];
        foreach (['from', 'to'] as $key) {
            $range[$key] = (string) ($q[$key] ?? '');
            if (!preg_match('/^\d{4}-\d\d-\d\d$/D', $range[$key])) throw new \InvalidArgumentException('range');
        }
        return ['array-data', ['id' => $id, 'in' => $inputs] + $range];
    }

    private static function shape(string $path, array $data): array
    {
        if (str_starts_with($path, 'log-last-data?')) return $data;
        if (!is_array($data['time_date'] ?? null)) throw new \RuntimeException('Bad Hiva column');
        $out = [];
        foreach (self::request($path)[1]['in'] as $key) {
            if (!is_array($data[$key] ?? null)) continue;
            $out[$key] = array_map(static fn ($v) => $key === 'time_date' && Sensor::time($v) !== null ? 'H:' . $v : (string) $v, $data[$key]);
        }
        return $out;
    }
}

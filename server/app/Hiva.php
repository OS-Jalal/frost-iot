<?php
declare(strict_types=1);
namespace Frost;

/** Read-only client for the device data host. */
final class Hiva
{
    public const BASE = 'https://hivaindbackup.ir/wil/';

    public static function fetch(string $path): array
    {
        $h = curl_init(self::BASE . $path);
        curl_setopt_array($h, [
            CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 9,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        ]);
        \use_system_ca($h);
        $body = curl_exec($h);
        if (!is_string($body) || curl_getinfo($h, CURLINFO_RESPONSE_CODE) !== 200) {
            throw new \RuntimeException('Data host unreachable');
        }
        return json_decode($body, true, 32, JSON_THROW_ON_ERROR);
    }
}

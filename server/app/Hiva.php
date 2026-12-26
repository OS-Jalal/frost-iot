<?php
declare(strict_types=1);
namespace Frost;

/** Read-only client for the device data host. */
final class Hiva
{
    private static function post(string $method, array $params): array
    {
        $jwt = trim(getenv('HIVA_JWT') ?: (config()['hiva_jwt'] ?? ''));
        if (!$jwt || preg_match('/\s/', $jwt)) throw new \RuntimeException('Hiva credential missing');
        $h = curl_init("https://hivaind.ir/api/$method.php");
        curl_setopt_array($h, [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($params, JSON_THROW_ON_ERROR),
            CURLOPT_HTTPHEADER => ['Authorization: Bearer '.$jwt,'Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 9,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        ]);
        \use_system_ca($h);
        $body = curl_exec($h);
        $status = curl_getinfo($h, CURLINFO_RESPONSE_CODE);
        if (!is_string($body) || $status !== 200) throw new \RuntimeException("Hiva HTTP $status");
        return json_decode($body, true, 32, JSON_THROW_ON_ERROR);
    }

    public static function inventory(string $usr): array
    {
        $rows = self::post('allData', ['usr'=>$usr]);
        $ids = [];
        foreach ($rows as $item) {
            $id = (string)($item['clientID'] ?? '');
            if (preg_match('/^\d{1,8}$/D',$id)) $ids[] = $id;
        }
        return array_values(array_unique($ids));
    }

    // Keep the existing ingestion callback contract. Never forward a caller-supplied URL.
    public static function fetch(string $path): array
    {
        parse_str(parse_url($path, PHP_URL_QUERY) ?: '', $q);
        $id = (string)($q['id'] ?? '');
        if (!preg_match('/^\d{1,8}$/D',$id)) throw new \InvalidArgumentException('device');
        if (str_starts_with($path,'loglastjson81.php?')) return self::post('loglastjson', ['id'=>$id]);
        $key = $q['in'] ?? '';
        if (!preg_match('/^(TiME_DATE|input[A-P])$/D',$key)) throw new \InvalidArgumentException('input');
        $in = $key==='TiME_DATE' ? 'time_date' : $key;
        $data = self::post('arrayjson',['id'=>$id,'in'=>$in,'row'=>max(1,min(50,(int)$q['row']))]);
        if (!is_array($data[$in] ?? null)) throw new \RuntimeException('Bad Hiva column');
        return [$key=>array_map(static function($v) use ($in) {
            if ($in==='time_date' && Sensor::time($v)!==null) return 'H:'.$v;
            return (string)$v;
        }, $data[$in])];
    }
}

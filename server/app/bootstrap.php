<?php
declare(strict_types=1);
date_default_timezone_set('Asia/Tehran');
spl_autoload_register(function (string $class): void {
    if (str_starts_with($class, 'Frost\\')) {
        $file = __DIR__ . '/' . substr($class, 6) . '.php';
        if (is_file($file)) require $file;
    }
});

/** Truncates to whole UTF-8 characters without requiring mbstring. */
function utf8_cut(string $text, int $chars): string
{
    return preg_match('/^.{0,' . $chars . '}/us', $text, $m) ? $m[0] : '';
}

/** Loads the private configuration; environment variables override the file. */
function config(): array
{
    $file = getenv('FROST_CONFIG') ?: dirname(__DIR__) . '/config.php';
    $config = is_file($file) ? require $file : [];
    $config += ['db' => dirname(__DIR__) . '/data/frost.sqlite', 'device_id' => '1112',
        'bale_token' => '', 'bot_code' => '', 'setup_key' => '', 'site_url' => ''];
    $config['bale_token'] = getenv('BALE_TOKEN') ?: $config['bale_token'];
    $config['hiva_usr'] = trim(getenv('HIVA_USR') ?: ($config['hiva_usr'] ?? ''));
    return $config;
}

/** Windows PHP ships without a CA bundle, so use the system store there. Verification stays on. */
function use_system_ca(\CurlHandle $handle): void
{
    if (PHP_OS_FAMILY === 'Windows' && defined('CURLSSLOPT_NATIVE_CA') && !ini_get('curl.cainfo')) {
        curl_setopt($handle, CURLOPT_SSL_OPTIONS, CURLSSLOPT_NATIVE_CA);
    }
}

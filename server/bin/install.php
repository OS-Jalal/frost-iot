<?php
declare(strict_types=1);
// Checks the host and, with --webhook, registers the Bale webhook (--replace to take over another one).
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../app/bootstrap.php';

use Frost\{Bale, Db, Hiva};

$step = 'PHP >= 8.1 with pdo_sqlite and curl';
try {
    if (PHP_VERSION_ID < 80100 || !extension_loaded('pdo_sqlite') || !extension_loaded('curl')) throw new Exception('missing');
    if (!extension_loaded('gd')) echo "Warning: gd is missing, the bot graph will not work.\n";
    $config = config();
    if (!extension_loaded('openssl')) echo "Warning: openssl is missing, phone notifications will not work.\n";
    $step = 'database';
    Db::open($config['db']);
    $step = 'data host';
    Hiva::fetch('loglastjson81.php?id=' . $config['device_id']);
    if (in_array('--webhook', $argv, true)) {
        $step = 'Bale token';
        $bale = new Bale($config['bale_token']);
        $bale->call('getMe');
        $step = 'site_url (https)';
        if (!str_starts_with($config['site_url'], 'https://')) throw new Exception('site_url');
        $url = rtrim($config['site_url'], '/') . '/api.php?r=bot&k=' . $bale->hookKey();
        $step = 'webhook';
        $old = $bale->call('getWebhookInfo')['url'] ?? '';
        if ($old !== '' && $old !== $url && !in_array('--replace', $argv, true)) {
            exit("Another webhook is active. Run again with --replace to switch.\n");
        }
        $bale->call('setWebhook', ['url' => $url]);
    }
    echo "Ready. Schedule bin/cron.php every minute.\n";
} catch (Throwable $e) {
    fwrite(STDERR, "Setup failed at: $step ({$e->getMessage()})\n");
    exit(1);
}

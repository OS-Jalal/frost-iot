<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../app/bootstrap.php';

use Frost\{Bale, Bot, Db, Hiva, Ingest};

$config = config();
$db = Db::open($config['db']);
$lock = fopen(dirname($config['db']) . '/cron.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) exit(0); // previous run still busy

try {
    $now = time();
    Ingest::run($db, Hiva::fetch(...), $config['device_id'], $now);
    if ($config['bale_token'] !== '') {
        Bot::schedule($db, $now);
        (new Bot($db, $config, (new Bale($config['bale_token']))->send(...)))->flush($now);
    }
} catch (Throwable $e) {
    fwrite(STDERR, 'frost cron: ' . $e->getMessage() . "\n");
    exit(1);
}

<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../app/bootstrap.php';

use Frost\{Bale, Bot, Db, Hiva, Poller, Push};

$config = config();
$db = Db::open($config['db']);
$lock = fopen(dirname($config['db']) . '/cron.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) exit(0); // previous run still busy

try {
    $now = time();
    $bot = $config['bale_token'] !== '' ? new Bot($db, $config, (new Bale($config['bale_token']))->send(...)) : null;
    $sent = microtime(true);
    $after = function (Frost\Db $device, string $id) use ($bot, $now, &$sent): void {
        if (!$bot) return;
        Bot::schedule($device, $id, $now);
        // Deliver during the pass, so slow devices later on cannot hold an alert back.
        if (microtime(true) - $sent < 10) return;
        $bot->flush($now);
        $sent = microtime(true);
    };
    $notify = Poller::run($db, $config, Hiva::postMany(...), Hiva::fetchMany(...), $now, 45, $after);
    $bot?->flush($now);
    if ($notify) Push::notify($db, $config, $now, null, $notify); // last: Bale is the main alert path
} catch (Throwable $e) {
    fwrite(STDERR, 'frost cron: ' . $e->getMessage() . "\n");
    exit(1);
}

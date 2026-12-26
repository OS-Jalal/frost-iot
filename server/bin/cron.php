<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../app/bootstrap.php';

use Frost\{Bale, Bot, Db, Devices, Hiva, Ingest, Push};

$config = config();
$db = Db::open($config['db']);
$lock = fopen(dirname($config['db']) . '/cron.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) exit(0); // previous run still busy

try {
    $now = time();
    $notify = false;
    $bot = $config['bale_token'] !== '' ? new Bot($db, $config, (new Bale($config['bale_token']))->send(...)) : null;
    // With many devices one minute is not enough: the longest waiting go first, the rest next time.
    $last = $db->get('polled', []);
    $ids = Devices::ids($db, $config);
    usort($ids, fn ($a, $b) => ($last[$a] ?? 0) <=> ($last[$b] ?? 0));
    foreach ($ids as $id) {
        if (time() - $now > 45) break;
        $last[$id] = time();
        $db->put('polled', $last);
        // One failing device must not stop monitoring of the others.
        try {
            $device = Devices::open($db, $config, $id);
            $notify = Ingest::run($device, Hiva::fetch(...), $id, $now) || $notify;
            // Deliver right away, so a slow second device cannot hold back this one's alert.
            $bot?->flush($now);
            if ($bot) Bot::schedule($device, $id, $now);
        } catch (Throwable $e) {
            fwrite(STDERR, "frost cron ($id): " . $e->getMessage() . "\n");
        }
    }
    $bot?->flush($now);
    if ($notify) Push::notify($db, $config, $now); // last: Bale is the main alert path
} catch (Throwable $e) {
    fwrite(STDERR, 'frost cron: ' . $e->getMessage() . "\n");
    exit(1);
}

<?php
declare(strict_types=1);

// Bot tests without network: php tests/bot.php

$dir = sys_get_temp_dir() . '/frost-' . bin2hex(random_bytes(6));
mkdir($dir);
define('FROST_DATA_DIR', $dir);
define('FROST_CONFIG', "$dir/config.php");
file_put_contents(FROST_CONFIG, '<?php return ' . var_export([
    'bale_token' => '1:TEST', 'site_url' => 'https://frost.test', 'device_id' => '7',
    'latest_url' => 'https://api.test/latest?id={id}', 'history_url' => 'https://api.test/history?id={id}&in={input}',
], true) . ';');
register_shutdown_function(function () use ($dir) {
    array_map('unlink', glob("$dir/*"));
    rmdir($dir);
});

$sent = $asked = [];
$api = [];
$down = false;
function httpCall($url, $data = null, $limit = 9)
{
    global $sent, $asked, $api, $down;
    if (str_starts_with($url, 'https://tapi.bale.ai/bot1:TEST/')) {
        $sent[] = [$data['chat_id'] ?? null, $data['text'] ?? $data['caption'] ?? '', isset($data['photo'])];
        return ['ok' => true, 'result' => true];
    }
    $asked[] = $url;
    if ($down) throw new Exception('network');
    if (str_contains($url, '/latest')) return $api['latest'];
    $input = substr($url, strpos($url, '&in=') + 4);
    return [$input => $api[$input]];
}
require __DIR__ . '/../bot/private/lib.php';
ini_set('display_errors', '1'); // lib.php hides errors in production

$failed = 0;
function check(string $what, bool $ok): void
{
    global $failed;
    if (!$ok) $failed++;
    echo $ok ? '  ok    ' : '  FAIL  ', $what, "\n";
}

echo "Device API\n";
$t = time();
$at = fn($s) => date('Y-m-d H:i:s', $s);
$api['latest'] = ['clientID' => '7', 'time_date' => $at($t), 'inputA' => '2300', 'inputB' => -153, 'inputC' => '512'];
check('raw values are divided by 100, -153 means no sensor', latest() === [$t, 23.0, null, 5.12]);
check('the configured device id is used', end($asked) === 'https://api.test/latest?id=7');
$api['latest']['clientID'] = '8';
try { latest(); $ok = false; } catch (Exception) { $ok = true; }
check('another device is rejected', $ok);
$api['latest']['clientID'] = '7';
$api += ['TiME_DATE' => ['H:2026-12-20 10:00:00,10:02:00', 'H:2026-12-20 09:00:00'],
    'inputA' => ['2300,2310', '2300'], 'inputB' => ['1,2', '3'], 'inputC' => ['500,520', '480,470']];
$rows = archive();
check('history rows are aligned, a mismatched block is dropped', count($rows) === 2 && $rows[1][3] === 5.2);

echo "Alerts\n";
$s = [];
$now = 1800000000;
$step = function ($c, $offset, $a = null) use (&$s, $now) {
    $at = $now + $offset;
    return implode("\n", warnings($s, $at, [$at, $a ?? 20 + $offset / 1e6, 5 + $offset / 1e6, $c], false, false));
};
check('5 °C is quiet', $step(5.0, 0) === '');
check('9 °C raises an alert', str_contains($step(9.0, 300), 'دمای بالا'));
check('no repeat after 5 minutes', $step(9.1, 600) === '');
check('12 °C escalates', str_contains($step(12.0, 900), 'تشدید وضعیت'));
check('reminder after 30 minutes', str_contains($step(12.1, 2700), 'ادامه دارد'));
check('back to 5 °C is announced', str_contains($step(5.1, 3000), 'رفع مشکل | دمای بالا'));
check('1 °C raises the low alert', str_contains($step(1.0, 3300), 'دمای پایین'));
check('a missing sensor is reported', str_contains($step(null, 3600), 'خطای حسگر C'));
$s = [];
foreach ([0, 300, 600, 900] as $o) $m = $step(5.0, $o);
check('4 identical readings mean a stuck sensor', str_contains($m, 'ثبات غیرعادی حسگر C'));
$s = [];
check('one failed request is quiet, the second is not',
    warnings($s, $now, null, true, false) === [] && count(warnings($s, $now + 300, null, true, false)) === 1);
$s = [];
check('an old timestamp means the device stopped',
    str_contains(implode(warnings($s, $now, [$now - 900, 20, 5, 5], false, false)), 'توقف ارسال دستگاه'));

echo "Reports and commands\n";
for ($i = 10; $i >= 0; $i--) $r[] = [$t - $i * 120, 23.0, 5.0, 4.0 + 0.2 * $i];
saveRows($r);
$m = reportText($t);
check('the report averages the last 20 minutes', str_contains($m, 'C   4.90°C / 4.00°C / 5.80°C'));
check('the report shows its coverage', str_contains($m, 'پوشش 100٪'));
command(42, '/start');
check('/start subscribes', stateFile('users', fn($u) => array_keys($u)) === [42]);
command(42, '/health');
check('/health answers', end($sent)[0] === 42 && str_contains(end($sent)[1], 'در انتظار اولین بررسی'));
if (extension_loaded('gd') && extension_loaded('curl')) {
    $size = getimagesizefromstring(chart($t));
    check('the chart is a 960×480 PNG', $size[0] === 960 && $size[1] === 480 && $size['mime'] === 'image/png');
    command(42, '/graph');
    check('/graph sends a photo', end($sent)[2]);
} else {
    echo "  skip  chart (needs gd and curl)\n";
}
command(42, '/stop');
check('/stop unsubscribes', stateFile('users', fn($u) => $u) === []);

echo "Cron\n";
stateFile('users', function (&$u) { $u[42] = 1; });
$api['latest'] = ['clientID' => '7', 'time_date' => $at(time()), 'inputA' => 2300, 'inputB' => 500, 'inputC' => 1250];
$sent = [];
tick();
check('a hot fridge alerts the subscriber', str_contains(implode("\n", array_column($sent, 1)), 'دمای بالا'));
$n = count($sent);
tick();
check('a second run in the same slot does nothing', count($sent) === $n);

echo $failed ? "\n$failed failed\n" : "\nAll passed\n";
exit($failed ? 1 : 0);

<?php
declare(strict_types=1);
// Builds the sample Excel files of the public demo with the real report code and made-up readings.
// Usage: php demo/sample.php <output folder>
require __DIR__ . '/../server/app/bootstrap.php';
use Frost\{Analysis, Db, Report, Settings};

$out = ($argv[1] ?? 'dist-demo') . '/samples';
if (!is_dir($out)) mkdir($out, 0755, true);
$now = time();
$all = [];
foreach (['101' => 'یخچال آزمایشگاه', '102' => 'یخچال دارو', '201' => 'سردخانهٔ انبار'] as $id => $name) {
    $id = (string) $id;
    $db = Db::open(':memory:');
    $s = Settings::update($db, ['name' => $name, 'place' => 'داده آزمایشی']);
    $rows = [];
    for ($t = $now - 7 * 86400; $t <= $now; $t += 120) {
        $period = 1500 + ((int) $id % 7) * 120;
        $phase = (($t + (int) $id * 97) % $period) / $period;
        $wave = $phase < 0.4 ? 1 - $phase / 0.4 : ($phase - 0.4) / 0.6;
        $temp = 2.9 + ((int) $id % 3) * 0.6 + $wave * 2.6;
        $k = ($t + 1200) % 21600;
        if ($id === '201' && $k < 3000) $temp += 5.5 * sin(M_PI * $k / 3000);
        $rows[] = ['ts' => $t, 'a' => null, 'b' => null, 'c' => (int) round($temp * 100), 'd' => null, 'e' => null];
    }
    $db->addSamples($rows);
    if ($id === '201') {
        $db->run("insert into events(type, started, ended, value, worst, critical, last_notified, note)
            values ('high', ?, ?, 8.4, 11.6, 1, ?, 'در باز مانده بود')", [$now - 21000, $now - 19000, $now - 21000]);
    }
    $series = Analysis::series($db->samples($now - 7 * 86400 - 180, $now), $s);
    file_put_contents("$out/frost-$id.xlsx", Report::workbook($db, $series, $s, $now - 7 * 86400, $now, $now));
    $all[] = ['id' => $id, 'settings' => $s, 'series' => $series, 'alerts' => (int) $db->value('select count(*) from events'), 'first' => $now - 7 * 86400];
}
file_put_contents("$out/frost-all.xlsx", Report::overview($all, $now - 7 * 86400, $now, $now));
echo "samples written\n";

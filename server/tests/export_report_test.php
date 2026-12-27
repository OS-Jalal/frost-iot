<?php
declare(strict_types=1);
use Frost\Api;
use Frost\Report;
use Frost\Xlsx;

/** Reads the parts of the stored (uncompressed) ZIP that Xlsx writes. */
function xlsx_parts(string $zip): array
{
    $parts = [];
    for ($at = 0; substr($zip, $at, 4) === "PK\x03\x04"; $at += 30 + $len + $size) {
        $size = unpack('V', $zip, $at + 18)[1];
        $len = unpack('v', $zip, $at + 26)[1];
        $parts[substr($zip, $at + 30, $len)] = substr($zip, $at + 30 + $len, $size);
    }
    return $parts;
}

test('jalali dates, including new year and a leap day', function () {
    same([1405, 10, 5], Report::jalali(2026, 12, 26));
    same([1405, 1, 1], Report::jalali(2026, 3, 21));
    same([1403, 12, 30], Report::jalali(2025, 3, 20));
    same([1404, 1, 1], Report::jalali(2025, 3, 21));
    same('AB', Xlsx::column(27));
});

test('excel report is persian, right to left, with alerts and a chart', function () {
    $db = seeded();
    $rows = [];
    foreach (range(0, 180) as $i) $rows[] = ['ts' => T0 - 10800 + $i * 60, 'a' => null, 'b' => null, 'c' => $i < 90 ? 500 : 950, 'd' => null, 'e' => null];
    $db->addSamples($rows);
    $db->run("insert into events(type, started, ended, value, worst, critical, last_notified, ack_by, ack_at, note)
        values ('high', ?, null, 9.5, 9.5, 1, ?, 'boss', ?, ?)", [T0 - 3600, T0 - 3600, T0 - 60, "=2+2 <b>\x01"]);
    $parts = xlsx_parts(call(api($db), 'GET', 'export', ['format' => 'xlsx'], [], VIEWER)['body']['file']);
    foreach ($parts as $name => $xml) same(true, (new DOMDocument())->loadXML($xml), $name);
    foreach (['خلاصه', 'روزانه', 'ساعتی', 'خروج از محدوده', 'قطعی داده', 'هشدارها', 'قرائت‌ها', 'نمودار'] as $sheet)
        same(true, str_contains($parts['xl/workbook.xml'], "name=\"$sheet\""), $sheet);
    same(true, str_contains($parts['xl/worksheets/sheet1.xml'], 'rightToLeft="1"'));
    same(true, str_contains($parts['xl/worksheets/sheet6.xml'], 'دمای بالا'));
    // User text stays text: no formula element, no markup, no control character.
    same(true, str_contains($parts['xl/worksheets/sheet6.xml'], '=2+2 &lt;b&gt;</t>'));
    same(false, str_contains(implode('', $parts), '<f>'));
    same(182, substr_count($parts['xl/worksheets/sheet7.xml'], '<row '));
    same(true, str_contains($parts['xl/charts/chart1.xml'], 'lineChart'));
});

test('excel report without any data still opens', function () {
    $parts = xlsx_parts(call(api(seeded()), 'GET', 'export', ['format' => 'xlsx'], [], VIEWER)['body']['file']);
    foreach ($parts as $name => $xml) same(true, (new DOMDocument())->loadXML($xml), $name);
    same(false, isset($parts['xl/charts/chart1.xml']));
});

test('excursions end at a silence, and silences are listed', function () {
    $s = ['low' => 2.0, 'high' => 8.0];
    $series = array_map(fn ($p) => ['ts' => $p[0], 't' => $p[1]], [[0, 5], [120, 9], [240, 11], [360, 5], [480, 1], [3000, 1], [3120, 5]]);
    $p = Report::periods($series, $s, 0, 6000);
    same([['kind' => 'high', 'from' => 120, 'to' => 360, 'worst' => 11], ['kind' => 'low', 'from' => 480, 'to' => 480, 'worst' => 1],
        ['kind' => 'low', 'from' => 3000, 'to' => 3120, 'worst' => 1]], $p['out']);
    same([['from' => 480, 'to' => 3000], ['from' => 3120, 'to' => 6000]], $p['silent']);
});

test('a day without readings keeps its row', function () {
    $db = seeded();
    $rows = [];
    foreach ([3, 1] as $back) foreach (range(0, 9) as $i) $rows[] = ['ts' => T0 - $back * 86400 + $i * 120, 'a' => null, 'b' => null, 'c' => 500, 'd' => null, 'e' => null];
    $db->addSamples($rows);
    $parts = xlsx_parts(call(api($db), 'GET', 'export', ['format' => 'xlsx', 'from' => (string) (T0 - 4 * 86400)], [], VIEWER)['body']['file']);
    same(4, substr_count($parts['xl/worksheets/sheet2.xml'], '<row '), 'header and three days');
});

test('the combined workbook holds only the devices of the account', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    $user = login(new Api($main, $config, 'ip', T0, null, hiva_world($world)), 'customer-a', 'fake-pass-a')['body']['user'];
    $answer = call(new Api($main, $config, 'ip', T0), 'GET', 'overview', [], [], $user);
    same(200, $answer['status']);
    $parts = xlsx_parts($answer['body']['file']);
    foreach ($parts as $name => $xml) same(true, (new DOMDocument())->loadXML($xml), $name);
    same(3, substr_count($parts['xl/worksheets/sheet2.xml'], '<row '), 'header and two devices');
    same(false, str_contains($parts['xl/worksheets/sheet2.xml'], '>1112<'));
    same(400, call(new Api($main, $config, 'ip', T0), 'GET', 'overview', ['from' => (string) (T0 - 40 * 86400)], [], $user)['status']);
    unset($main);
    hiva_cleanup($dir);
});

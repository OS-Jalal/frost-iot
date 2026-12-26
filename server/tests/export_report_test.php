<?php
declare(strict_types=1);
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
    foreach (['خلاصه', 'روزانه', 'ساعتی', 'هشدارها', 'قرائت‌ها', 'نمودار'] as $sheet)
        same(true, str_contains($parts['xl/workbook.xml'], "name=\"$sheet\""), $sheet);
    same(true, str_contains($parts['xl/worksheets/sheet1.xml'], 'rightToLeft="1"'));
    same(true, str_contains($parts['xl/worksheets/sheet4.xml'], 'دمای بالا'));
    // User text stays text: no formula element, no markup, no control character.
    same(true, str_contains($parts['xl/worksheets/sheet4.xml'], '=2+2 &lt;b&gt;</t>'));
    same(false, str_contains(implode('', $parts), '<f>'));
    same(182, substr_count($parts['xl/worksheets/sheet5.xml'], '<row '));
    same(true, str_contains($parts['xl/charts/chart1.xml'], 'lineChart'));
});

test('excel report without any data still opens', function () {
    $parts = xlsx_parts(call(api(seeded()), 'GET', 'export', ['format' => 'xlsx'], [], VIEWER)['body']['file']);
    foreach ($parts as $name => $xml) same(true, (new DOMDocument())->loadXML($xml), $name);
    same(false, isset($parts['xl/charts/chart1.xml']));
});

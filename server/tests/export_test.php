<?php
declare(strict_types=1);
use Frost\Xlsx;

test('xlsx is a zip with escaped cells', function () {
    $bytes = Xlsx::build(['Readings' => ['rows' => [['time', 'temp'], ['a<b&c', 4.5], ['x', null]]]]);
    same("PK\x03\x04", substr($bytes, 0, 4));
    same(true, str_contains($bytes, 'xl/worksheets/sheet1.xml'));
    same(true, str_contains($bytes, 'a&lt;b&amp;c'));
    same(true, str_contains($bytes, '<v>4.5</v>'));
});
test('excel export, hourly table and raw samples', function () {
    $db = seeded();
    $db->addSamples([['ts' => T0 - 120, 'a' => null, 'b' => null, 'c' => 500, 'd' => null, 'e' => null]]);
    $file = call(api($db), 'GET', 'export', ['format' => 'xlsx'], [], VIEWER)['body']['file'];
    same("PK\x03\x04", substr($file, 0, 4));
    $hours = call(api($db), 'GET', 'hourly', [], [], VIEWER)['body']['hours'];
    same(1, array_sum(array_column($hours, 'samples')));
    $rows = call(api($db), 'GET', 'samples', [], [], VIEWER)['body']['samples'];
    same(5.0, $rows[0]['t']);
    same(400, call(api($db), 'GET', 'samples', ['from' => (string) (T0 - 10 * 86400)], [], VIEWER)['status']);
});

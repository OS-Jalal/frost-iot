<?php
declare(strict_types=1);
use Frost\Sensor;

const NOW = 1797765179; // 2026-12-20 14:42:59 Asia/Tehran

test('tehran time is parsed strictly', function () {
    same(NOW, Sensor::time('2026-12-20 14:42:59'));
    same(null, Sensor::time('2026-02-31 13:15:00'));
    same(null, Sensor::time('yesterday'));
    same(null, Sensor::time(null));
});
test('latest reading is validated', function () {
    $raw = ['clientID' => '1112', 'time_date' => '2026-12-20 14:42:59', 'inputC' => '450', 'inputE' => ''];
    $row = Sensor::latest($raw, '1112', NOW);
    same(450.0, $row['c']);
    same(null, $row['e']);
    same(NOW, $row['ts']);
    throws(fn () => Sensor::latest(['clientID' => '9'] + $raw, '1112', NOW));
    throws(fn () => Sensor::latest(['time_date' => 'x'] + $raw, '1112', NOW));
    throws(fn () => Sensor::latest($raw, '1112', NOW - 3600));
});
test('archive never shifts a channel of unequal length', function () {
    $rows = Sensor::archive(
        ['H:2026-12-20 14:38:00,14:40:00,14:42:00'],
        ['c' => ['400,430,440'], 'd' => ['500,200']],
        NOW,
    );
    same(3, count($rows));
    same(440.0, $rows[2]['c']);
    same(null, $rows[2]['d']);
});
test('invalid raw temperatures are faults', function () {
    near(4.5, Sensor::celsius(450.0, 100));
    same(null, Sensor::celsius(-153.0, 100));
    same(null, Sensor::celsius(8500.0, 100));
    same(null, Sensor::celsius(null, 100));
});
test('error values of the probe are never temperatures', function () {
    foreach ([-153.0, -99.0, 99.0, -9900.0, 9900.0, -15300.0] as $raw) same(null, Sensor::celsius($raw, 100.0));
    near(1.0, Sensor::celsius(100.0, 100.0));
});

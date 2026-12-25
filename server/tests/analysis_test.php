<?php
declare(strict_types=1);
use Frost\Analysis;
use Frost\Settings;

function rows(array $celsius, int $step = 120, int $from = 1000000): array {
    return array_map(fn ($t, $i) => ['ts' => $from + $i * $step, 'a' => null, 'b' => null,
        'c' => $t === null ? null : $t * 100, 'd' => null, 'e' => 9100.0], $celsius, array_keys($celsius));
}
test('compressor state follows temperature slope', function () {
    $s = Analysis::series(rows([5.0, 4.8, 4.75, 4.9, 4.9]), Settings::DEFAULTS);
    same([true, true, false, false, null], array_column($s, 'on'));
    same(null, $s[0]['rh']);
});
test('gaps are unknown, not resting', function () {
    $s = Analysis::series(rows([5.0, 4.0], 600), Settings::DEFAULTS);
    same([null, null], array_column($s, 'on'));
});
test('humidity only when enabled', function () {
    near(91.0, Analysis::series(rows([5.0]), ['humidity' => true] + Settings::DEFAULTS)[0]['rh']);
});
test('one hour of cooling is 0.18 kWh', function () {
    $temps = array_map(fn ($i) => 20 - $i * 0.2, range(0, 30));
    $series = Analysis::series(rows($temps), Settings::DEFAULTS);
    $st = Analysis::stats($series, 1000000, 1000000 + 3600, Settings::DEFAULTS);
    near(0.18, $st['kwh']);
    same(3600, $st['covered']);
    near(100.0, $st['duty']);
});
test('empty range has null statistics', function () {
    $st = Analysis::stats([], 0, 3600, Settings::DEFAULTS);
    foreach (['min', 'max', 'avg', 'kwh', 'duty'] as $k) same(null, $st[$k], $k);
    same(0, $st['samples']);
});
test('time out of range is measured', function () {
    $series = Analysis::series(rows([9.0, 9.0, 5.0]), Settings::DEFAULTS);
    same(240, Analysis::stats($series, 1000000, 1003600, Settings::DEFAULTS)['outside']);
});

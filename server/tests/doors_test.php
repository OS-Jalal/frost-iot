<?php
declare(strict_types=1);
use Frost\{Analysis, Db};

/** One reading every two minutes, starting at $from. */
function temps(int $from, array $values): array {
    $out = [];
    foreach ($values as $i => $t) $out[] = ['ts' => $from + $i * 120, 't' => (float) $t];
    return $out;
}

/** An hour of the normal compressor cycle: 2.3 to 4 degrees. */
const CYCLE = [2.3, 2.3, 2.5, 2.7, 2.9, 3.1, 3.3, 3.5, 3.7, 4.0, 3.6, 3.2, 2.9, 2.6, 2.3];

test('a fast rise is a door opening with its times and temperatures', function () {
    $found = Analysis::doors(temps(T0, [...CYCLE, 3.0, 4.8, 6.5, 8.0, 9.0, 7.5, 5.0, 3.0]), 2.0);
    same(1, count($found));
    $start = T0 + count(CYCLE) * 120 - 120;
    same([$start, $start + 600, 2.3, 9.0, 'door'],
        [$found[0]['start'], $found[0]['end'], $found[0]['from'], $found[0]['peak'], $found[0]['kind']]);
});

test('slow warming after a fast rise is not counted as the door still open', function () {
    $series = temps(T0, [2.3, 3.0, 3.8, 4.6, 4.66, 4.72, 4.84, 4.96, 5.08, 5.2, 5.3, 5.42, 5.5, 5.62, 5.7, 3.0]);
    $found = Analysis::doors($series, 2.0);
    same([1, T0, T0 + 360], [count($found), $found[0]['start'], $found[0]['end']]);
});

test('the normal cycle and a slow drift are not openings', function () {
    same([], Analysis::doors(temps(T0, [...CYCLE, ...CYCLE, ...CYCLE]), 2.0));
    same([], Analysis::doors(temps(T0, array_map(fn ($i) => 3 + $i * 0.2, range(0, 25))), 2.0));
    // Nothing is known about a rise across a long silence.
    same([], Analysis::doors([['ts' => T0, 't' => 2.0], ['ts' => T0 + 3600, 't' => 8.0]], 2.0));
});

test('a rise that returns at the same hour every day is a defrost', function () {
    $rise = [2.3, 4.0, 5.5, 7.0, 8.0, 6.0, 4.0, 2.5];
    $series = [];
    foreach (range(0, 3) as $day) $series = [...$series, ...temps(T0 + $day * 86400 + $day * 60, $rise)];
    $series = [...$series, ...temps(T0 + 3 * 86400 + 7200, $rise)];
    $kinds = array_column(Analysis::doors($series, 2.0), 'kind');
    same(['defrost', 'defrost', 'defrost', 'defrost', 'door'], $kinds);
});

test('door openings are served for a range and listed in the excel file', function () {
    $db = seeded();
    $rows = [];
    foreach (temps(T0 - 7200, [...CYCLE, 3.0, 4.8, 6.5, 8.0, 9.0, 7.5, 5.0, 3.0]) as $p)
        $rows[] = ['ts' => $p['ts'], 'a' => null, 'b' => null, 'c' => (int) round($p['t'] * 100), 'd' => null, 'e' => null];
    $db->addSamples($rows);
    same(401, call(api($db), 'GET', 'doors')['status']);
    $body = call(api($db), 'GET', 'doors', [], [], VIEWER)['body'];
    same([1, 'door', 10], [count($body['events']), $body['events'][0]['kind'], $body['events'][0]['minutes']]);
    $parts = xlsx_parts(call(api($db), 'GET', 'export', ['format' => 'xlsx'], [], VIEWER)['body']['file']);
    same(true, str_contains($parts['xl/workbook.xml'], 'name="باز شدن در"'));
});

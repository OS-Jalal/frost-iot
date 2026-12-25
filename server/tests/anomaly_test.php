<?php
declare(strict_types=1);
use Frost\Alerts;
use Frost\Db;
use Frost\Settings;

/** Stores one reading every two minutes and evaluates after each, like cron does. */
function replay(Db $db, array $temps, int $from = T0): void {
    foreach (array_values($temps) as $i => $c) {
        $ts = $from + $i * 120;
        $db->addSamples([['ts' => $ts, 'a' => null, 'b' => null, 'c' => $c * 100, 'd' => null, 'e' => null]]);
        Alerts::evaluate($db, Settings::all($db), $ts, true);
    }
}
function types(Db $db): array { return array_column($db->all('select type from events order by id'), 'type'); }

test('a normal sawtooth raises nothing', function () {
    $db = db();
    $temps = [];
    for ($n = 0; $n < 8; $n++) {
        for ($i = 0; $i < 8; $i++) $temps[] = 5.0 - $i * 0.3;
        for ($i = 0; $i < 20; $i++) $temps[] = 2.9 + $i * 0.1;
    }
    replay($db, $temps);
    same([], types($db));
});
test('a long run without cooling is reported', function () {
    $db = db();
    replay($db, array_map(fn ($i) => 3.0 + $i * 0.05, range(0, 75)));
    same(['nocycle'], types($db));
});
test('a compressor that rarely rests is reported', function () {
    $db = db();
    $temps = [];
    for ($n = 0; $n < 12; $n++) {
        for ($i = 0; $i < 14; $i++) $temps[] = 6.0 - $i * 0.14;
        foreach ([4.5, 5.5] as $t) $temps[] = $t;
    }
    replay($db, $temps);
    same(true, in_array('overwork', types($db), true));
});
test('a fast rise is logged once, without messages', function () {
    $db = db();
    replay($db, [4.0, 3.9, 3.8, 7.9, 8.0, 7.0, 6.0, 5.0, 4.0]);
    same(['jump'], types($db));
    same(true, $db->value('select ended from events') !== null);
    same(0, queued($db));
});
test('a slow healthy sawtooth raises nothing', function () {
    $db = db();
    $temps = [];
    for ($n = 0; $n < 6; $n++) {
        for ($i = 0; $i < 20; $i++) $temps[] = 5.0 - $i * 0.1;
        for ($i = 0; $i < 20; $i++) $temps[] = 3.0 + $i * 0.1;
    }
    replay($db, $temps);
    same([], types($db));
});
test('a steady temperature raises nothing, even after one drop', function () {
    $db = db();
    replay($db, [4.5, ...array_map(fn ($i) => 4.0 + ($i % 2) * 0.02, range(0, 220))]);
    same([], types($db));
});
test('a data gap restarts the alert delay', function () {
    $db = db();
    step($db, T0, 8.5);
    step($db, T0 + 18000, 8.5);
    same([], types($db));
});
test('the bot reports a sensor fault instead of an old temperature', function () {
    $db = db();
    step($db, T0, 4.0);
    step($db, T0 + 120, null);
    $sent = [];
    $bot = new Frost\Bot($db, ['db' => ':memory:', 'device_id' => '1112', 'bot_code' => ''],
        function (int $chat, string $text) use (&$sent) { $sent[] = $text; });
    $bot->command(1, '/status', T0 + 130);
    same(true, str_contains($sent[0], 'خطای حسگر'));
});

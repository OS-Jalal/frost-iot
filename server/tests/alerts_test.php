<?php
declare(strict_types=1);
use Frost\Alerts;
use Frost\Db;
use Frost\Settings;

const T0 = 1800000000;

function db(): Db {
    $db = Db::open(':memory:');
    $db->run('insert into subscribers(chat_id) values (1)');
    return $db;
}
/** Stores a fresh reading at $now and evaluates the rules. */
function step(Db $db, int $now, ?float $c, bool $apiOk = true): void {
    if ($apiOk) $db->addSamples([['ts' => $now, 'a' => null, 'b' => null, 'c' => $c === null ? null : $c * 100, 'd' => null, 'e' => null]]);
    Alerts::evaluate($db, Settings::all($db), $now, $apiOk);
}
function events(Db $db): array { return $db->all('select * from events order by id'); }
function queued(Db $db): int { return (int) $db->value('select count(*) from outbox'); }

test('brief spike opens nothing', function () {
    $db = db();
    step($db, T0, 9.0);
    step($db, T0 + 120, 9.0);
    step($db, T0 + 240, 7.0);
    step($db, T0 + 360, 9.0);
    same([], array_values(array_diff(array_column(events($db), 'type'), ['jump'])));
});
test('sustained high opens one event, reminds, then resolves', function () {
    $db = db();
    for ($i = 0; $i <= 300; $i += 60) step($db, T0 + $i, 9.0 + $i / 1000);
    same(['high'], array_column(events($db), 'type'));
    same(1, queued($db));
    step($db, T0 + 360, 9.2);
    same(1, queued($db), 'no duplicate');
    step($db, T0 + 2100, 9.3);
    same(2, queued($db), 'reminder');
    step($db, T0 + 2160, 5.0);
    same(3, queued($db), 'resolved');
    same(T0 + 2160, (int) events($db)[0]['ended']);
});
test('acknowledged events are not repeated', function () {
    $db = db();
    for ($i = 0; $i <= 300; $i += 60) step($db, T0 + $i, 9.0 + $i / 1000);
    $db->run('update events set ack_at = ?', [T0 + 310]);
    step($db, T0 + 4000, 9.4);
    same(1, queued($db));
});
test('critical temperature opens at once', function () {
    $db = db();
    step($db, T0, 11.5);
    same(1, (int) events($db)[0]['critical']);
    same(1, queued($db));
});
test('two api failures and stale data are reported', function () {
    $db = db();
    step($db, T0, 5.0);
    step($db, T0 + 60, null, false);
    same(0, count(events($db)));
    step($db, T0 + 120, null, false);
    same(['api'], array_column(events($db), 'type'));
    step($db, T0 + 400, null, false);
    same(['api', 'offline'], array_column(events($db), 'type'));
});
test('stale data does not resolve a temperature alert', function () {
    $db = db();
    step($db, T0, 12.0);
    Alerts::evaluate($db, Settings::all($db), T0 + 1000, true);
    same(null, events($db)[0]['ended']);
});
test('broken and stuck sensors are detected', function () {
    $db = db();
    step($db, T0, null);
    same(['sensor'], array_column(events($db), 'type'));
    $db = db();
    for ($i = 0; $i < 8; $i++) step($db, T0 + $i * 120, 5.0);
    same(['stuck'], array_column(events($db), 'type'));
});
test('settings are validated', function () {
    $db = db();
    throws(fn () => Settings::update($db, ['low' => 9, 'high' => 8]));
    throws(fn () => Settings::update($db, ['token' => 'x']));
    throws(fn () => Settings::update($db, ['high' => '8']));
    same(6.0, Settings::update($db, ['high' => 6])['high']);
    same(6.0, Settings::all($db)['high']);
});

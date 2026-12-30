<?php
declare(strict_types=1);
use Frost\Api;
use Frost\Auth;
use Frost\Db;

const PASS = 'correct-horse-battery';
const ADMIN = ['id' => 1, 'username' => 'boss', 'role' => 'admin'];
const VIEWER = ['id' => 2, 'username' => 'guest', 'role' => 'viewer'];

function api(?Db $db = null): Api {
    $db ??= Db::open(':memory:');
    return new Api($db, ['setup_key' => 'open-sesame-123456'], '10.0.0.1', T0);
}
function seeded(): Db {
    $db = Db::open(':memory:');
    Auth::create($db, 'boss', PASS, 'admin');
    Auth::create($db, 'guest', PASS, 'viewer');
    $db->run("insert into user_devices values(2,'1112')");
    return $db;
}
function call(Api $api, string $method, string $route, array $query = [], array $body = [], ?array $user = null): array {
    return $api->handle($method, $route, $query, $body, $user);
}

test('anonymous requests are rejected', function () {
    foreach (['live', 'history', 'events', 'settings', 'export'] as $route) same(401, call(api(), 'GET', $route)['status'], $route);
});
test('viewers cannot change anything sensitive', function () {
    $a = api(seeded());
    same(403, call($a, 'PUT', 'settings', [], ['high' => 6], VIEWER)['status']);
    same(403, call($a, 'GET', 'users', [], [], VIEWER)['status']);
    same(200, call($a, 'GET', 'settings', [], [], VIEWER)['status']);
});
test('setup needs the key and an empty user table', function () {
    $db = Db::open(':memory:');
    $body = ['key' => 'wrong', 'username' => 'boss', 'password' => PASS];
    same(403, call(api($db), 'POST', 'setup', [], $body)['status']);
    $body['key'] = 'open-sesame-123456';
    same(200, call(api($db), 'POST', 'setup', [], $body)['status']);
    same(409, call(api($db), 'POST', 'setup', [], $body)['status']);
});
test('short passwords are refused', function () {
    same(400, call(api(seeded()), 'POST', 'users', [], ['username' => 'x1', 'password' => 'short', 'role' => 'viewer'], ADMIN)['status']);
});
test('login is throttled after five failures', function () {
    $a = api(seeded());
    for ($i = 0; $i < 5; $i++) same(401, call($a, 'POST', 'login', [], ['username' => 'boss', 'password' => 'nope'])['status']);
    same(429, call($a, 'POST', 'login', [], ['username' => 'boss', 'password' => PASS])['status']);
});
test('successful login returns the user without the hash', function () {
    $r = call(api(seeded()), 'POST', 'login', [], ['username' => 'BOSS', 'password' => PASS]);
    same(200, $r['status']);
    same(['id', 'username', 'role'], array_keys($r['body']['user']));
});
test('history buckets readings and keeps gaps', function () {
    $db = seeded();
    $base = intdiv(T0, 600) * 600 - 3600;
    foreach ([[0, 400], [120, 600], [1800, 500]] as [$off, $raw]) {
        $db->addSamples([['ts' => $base + $off, 'a' => null, 'b' => null, 'c' => $raw, 'd' => null, 'e' => null]]);
    }
    $r = call(api($db), 'GET', 'history', ['from' => (string) $base, 'to' => (string) ($base + 2399), 'bucket' => '600'], [], VIEWER);
    $p = $r['body']['points'];
    same(4, count($p));
    near(5.0, $p[0]['avg']); near(4.0, $p[0]['min']); near(6.0, $p[0]['max']);
    same(null, $p[1]['avg']);
    near(5.0, $p[3]['avg']);
});
test('oversized or reversed ranges are refused', function () {
    $a = api(seeded());
    same(400, call($a, 'GET', 'history', ['from' => '0', 'to' => (string) T0], [], VIEWER)['status']);
    same(400, call($a, 'GET', 'stats', ['from' => (string) T0, 'to' => '5'], [], VIEWER)['status']);
});
test('report covers one row per day', function () {
    $r = call(api(seeded()), 'GET', 'report', ['period' => 'week'], [], VIEWER);
    same(7, count($r['body']['days']));
    same(null, $r['body']['total']['avg']);
});
test('csv export has a BOM and a header', function () {
    $r = call(api(seeded()), 'GET', 'export', [], [], VIEWER);
    same("\xEF\xBB\xBFtimestamp_utc,tehran,temp_C,humidity_percent,compressor_estimate\r\n", $r['body']['csv']);
});
test('events can be acknowledged with a note', function () {
    $db = seeded();
    $db->run("insert into events(type,started,last_notified) values ('high', ?, ?)", [T0 - 60, T0]);
    same(200, call(api($db), 'POST', 'ack', [], ['id' => 1, 'note' => 'door was open'], VIEWER)['status']);
    $e = call(api($db), 'GET', 'events', [], [], VIEWER)['body']['events'][0];
    same('guest', $e['ack_by']);
    same('door was open', $e['note']);
    same(404, call(api($db), 'POST', 'ack', [], ['id' => 99], VIEWER)['status']);
});
test('the last admin cannot be deleted', function () {
    $db = seeded();
    same(409, call(api($db), 'DELETE', 'users', ['id' => '1'], [], ADMIN)['status']);
    same(200, call(api($db), 'DELETE', 'users', ['id' => '2'], [], ADMIN)['status']);
});
test('history marks buckets where the sensor sent an error value', function () {
    $db = seeded();
    $base = intdiv(T0, 600) * 600 - 3600;
    foreach ([[0, 400], [600, -9900]] as [$off, $raw]) {
        $db->addSamples([['ts' => $base + $off, 'a' => null, 'b' => null, 'c' => $raw, 'd' => null, 'e' => null]]);
    }
    $p = call(api($db), 'GET', 'history', ['from' => (string) $base, 'to' => (string) ($base + 1799), 'bucket' => '600'], [], VIEWER)['body']['points'];
    same([false, true, false], array_column($p, 'fault'));
    same(null, $p[1]['avg']);
});

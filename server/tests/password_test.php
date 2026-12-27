<?php
declare(strict_types=1);
use Frost\Api;
use Frost\Auth;
use Frost\Db;

test('an account changes its own password', function () {
    $main = Db::open(':memory:');
    Auth::create($main, 'guest', PASS, 'viewer');
    $main->run("insert into users(username, password, role, source) values ('cust', 'x', 'viewer', 'hiva')");
    $api = new Api($main, ['device_id' => '1112'], 'ip', T0);
    $me = ['id' => 1, 'username' => 'guest', 'role' => 'viewer'];
    $hiva = ['id' => 2, 'username' => 'cust', 'role' => 'viewer'];
    $change = fn (string $old, string $new, array $user) => $api->handle('POST', 'password', [], ['current' => $old, 'password' => $new], $user);
    $new = PASS . '-next';

    same(401, $api->handle('POST', 'password', [], [], null)['status']);
    same(true, $api->handle('GET', 'password', [], [], $me)['body']['allowed']);
    same(false, $api->handle('GET', 'password', [], [], $hiva)['body']['allowed']);
    same('hiva_password', $change(PASS, $new, $hiva)['body']['error']);
    same('bad_current', $change('not the password', $new, $me)['body']['error']);
    same('short_password', $change(PASS, 'short', $me)['body']['error']);
    same(200, $change(PASS, $new, $me)['status']);
    same(null, Auth::verify($main, 'guest', PASS));
    same(1, Auth::verify($main, 'guest', $new)['id']);
    for ($i = 0; $i < 5; $i++) $change('wrong', $new, $me);
    same(429, $change($new, PASS, $me)['status']);
});

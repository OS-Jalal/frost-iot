<?php
declare(strict_types=1);
use Frost\Api;
use Frost\Auth;
use Frost\Db;
use Frost\Devices;

test('access changes take effect on the very next request', function () {
    $dir = sys_get_temp_dir() . '/frost-test-' . bin2hex(random_bytes(6));
    mkdir($dir);
    $config = ['db' => "$dir/frost.sqlite", 'device_id' => '1112'];
    $main = Db::open($config['db']);
    Auth::create($main, 'boss', PASS, 'admin');
    Auth::create($main, 'guest', PASS, 'viewer');
    $fetch = fn (string $path) => ['clientID' => '2000', 'time_date' => date('Y-m-d H:i:s', T0), 'inputC' => '900'];
    $api = new Api($main, $config, 'ip', T0, $fetch);
    $put = fn (array $ids) => call($api, 'PUT', 'users', [], ['id' => 2, 'devices' => $ids], ADMIN)['status'];
    $ids = fn () => array_column(call($api, 'GET', 'devices', [], [], VIEWER)['body']['devices'], 'id');
    $push = ['endpoint' => 'https://fcm.googleapis.com/fcm/send/abc'];
    same(200, call($api, 'POST', 'devices', [], ['id' => '2000'], ADMIN)['status']);

    // Bad assignments change nothing.
    same(400, call($api, 'PUT', 'users', [], ['id' => 1, 'devices' => ['2000']], ADMIN)['status'], 'admins are not assigned');
    same(400, $put(['9999']), 'unknown device');
    same(400, call($api, 'PUT', 'users', [], ['id' => 2, 'devices' => '2000'], ADMIN)['status'], 'not a list');
    same(403, call($api, 'GET', 'users', [], [], VIEWER)['status']);
    same([], $ids());

    same(200, $put(['1112', '2000']));
    same(['1112', '2000'], $ids());
    same(200, call($api, 'GET', 'settings', ['device' => '2000'], [], VIEWER)['status']);
    same(200, call($api, 'POST', 'push', [], $push, VIEWER)['status']);

    // Revoking one device: the other stays, the revoked one answers "no device" at once.
    same(200, $put(['1112']));
    same(['1112'], $ids());
    same(404, call($api, 'GET', 'settings', ['device' => '2000'], [], VIEWER)['status']);
    same('no_device', call($api, 'GET', 'live', ['device' => '2000'], [], VIEWER)['body']['error']);
    same(200, call($api, 'GET', 'settings', ['device' => '1112'], [], VIEWER)['status']);

    // Revoking the last one: no data, no wake-ups, no new subscription.
    same(200, $put([]));
    same([], $ids());
    same(404, call($api, 'GET', 'settings', [], [], VIEWER)['status']);
    same(0, (int) $main->value('select count(*) from push where user_id = 2'), 'subscription dropped');
    same(404, call($api, 'POST', 'push', [], $push, VIEWER)['status']);

    // Removing and re-adding a device never brings an old grant back.
    same(200, $put(['2000']));
    same(200, call($api, 'DELETE', 'devices', ['id' => '2000'], [], ADMIN)['status']);
    same(200, call($api, 'POST', 'devices', [], ['id' => '2000'], ADMIN)['status']);
    same([], $ids());

    // Deleting an account drops its grants and subscriptions.
    same(200, $put(['2000']));
    same(200, call($api, 'DELETE', 'users', ['id' => '2'], [], ADMIN)['status']);
    same(0, (int) $main->value('select count(*) from user_devices'));
    unset($main, $api);
    gc_collect_cycles();
    array_map(fn ($f) => @unlink($f), glob("$dir/*"));
    @rmdir($dir);
});

test('devices keep separate data but share users and subscribers', function () {
    $dir = sys_get_temp_dir() . '/frost-test-' . bin2hex(random_bytes(6));
    mkdir($dir);
    $config = ['db' => "$dir/frost.sqlite", 'device_id' => '1112'];
    $main = Db::open($config['db']);
    Auth::create($main, 'boss', PASS, 'admin');
    $fetch = fn (string $path) => str_contains($path, 'id=2000')
        ? ['clientID' => '2000', 'time_date' => date('Y-m-d H:i:s', T0), 'inputC' => '900']
        : throw new RuntimeException('unknown');
    $api = new Api($main, $config, 'ip', T0, $fetch);

    same(400, call($api, 'POST', 'devices', [], ['id' => '../x'], ADMIN)['status']);
    same(400, call($api, 'POST', 'devices', [], ['id' => '3000'], ADMIN)['status'], 'unreachable');
    same(403, call($api, 'POST', 'devices', [], ['id' => '2000'], VIEWER)['status']);
    same(200, call($api, 'POST', 'devices', [], ['id' => '2000'], ADMIN)['status']);
    Auth::create($main, 'guest', PASS, 'viewer');
    same([],call($api,'GET','devices',[],[],VIEWER)['body']['devices']);
    same(404,call($api,'GET','live',[],[],VIEWER)['status']);
    $grant = ['id'=>2,'devices'=>['2000']];
    same(403,call($api,'PUT','users',[],$grant,VIEWER)['status']);
    same(200,call($api,'PUT','users',[],$grant,ADMIN)['status']);
    same(['2000'],array_column(call($api,'GET','devices',[],[],VIEWER)['body']['devices'],'id'));
    foreach (['glass','live','history','report','hourly','samples','export','events','settings','stats'] as $r)
        same(404,call($api,'GET',$r,['device'=>'1112'],[],VIEWER)['status'],$r);
    same(404,call($api,'POST','ack',['device'=>'1112'],['id'=>1],VIEWER)['status']);
    same(['1112', '2000'], array_column(call($api, 'GET', 'devices', [], [], ADMIN)['body']['devices'], 'id'));

    $second = Devices::open($main, $config, '2000');
    $second->addSamples([['ts' => T0, 'a' => null, 'b' => null, 'c' => 900, 'd' => null, 'e' => null]]);
    $second->run('insert into subscribers(chat_id) values (5)');
    same(1, (int) $main->value('select count(*) from subscribers'), 'shared');
    same(0, (int) $main->value('select count(*) from samples'), 'separate');
    near(9.0, call($api, 'GET', 'live', ['device' => '2000'], [], VIEWER)['body']['current']['t']);
    near(9.0, call($api, 'GET', 'live', [], [], VIEWER)['body']['current']['t']);
    same(404, call($api, 'GET', 'live', ['device' => '9999'], [], VIEWER)['status']);

    same(409, call($api, 'DELETE', 'devices', ['id' => '1112'], [], ADMIN)['status']);
    same(200, call($api, 'DELETE', 'devices', ['id' => '2000'], [], ADMIN)['status']);
    same(404, call($api, 'GET', 'live', ['device' => '2000'], [], VIEWER)['status']);
    unset($second, $main, $api);
    gc_collect_cycles();
    array_map(fn ($f) => @unlink($f), glob("$dir/*"));
    @rmdir($dir);
});

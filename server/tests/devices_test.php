<?php
declare(strict_types=1);
use Frost\Api;
use Frost\Auth;
use Frost\Db;
use Frost\Devices;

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
    same(['1112', '2000'], array_column(call($api, 'GET', 'devices', [], [], VIEWER)['body']['devices'], 'id'));

    $second = Devices::open($main, $config, '2000');
    $second->addSamples([['ts' => T0, 'a' => null, 'b' => null, 'c' => 900, 'd' => null, 'e' => null]]);
    $second->run('insert into subscribers(chat_id) values (5)');
    same(1, (int) $main->value('select count(*) from subscribers'), 'shared');
    same(0, (int) $main->value('select count(*) from samples'), 'separate');
    near(9.0, call($api, 'GET', 'live', ['device' => '2000'], [], VIEWER)['body']['current']['t']);
    same(null, call($api, 'GET', 'live', [], [], VIEWER)['body']['current']);
    same(404, call($api, 'GET', 'live', ['device' => '9999'], [], VIEWER)['status']);

    same(409, call($api, 'DELETE', 'devices', ['id' => '1112'], [], ADMIN)['status']);
    same(200, call($api, 'DELETE', 'devices', ['id' => '2000'], [], ADMIN)['status']);
    same(404, call($api, 'GET', 'live', ['device' => '2000'], [], VIEWER)['status']);
    unset($second, $main, $api);
    gc_collect_cycles();
    array_map(fn ($f) => @unlink($f), glob("$dir/*"));
    @rmdir($dir);
});

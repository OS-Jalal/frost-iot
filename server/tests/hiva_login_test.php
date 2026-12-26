<?php
declare(strict_types=1);
use Frost\{Api, Auth, Db, Devices, Ingest, Settings};

/** A fake Hiva: one user, two devices. It echoes the password back, as the real user-check does. */
function hiva_world(array &$world): Closure {
    return function (string $endpoint, array $params) use (&$world): array {
        $world['calls'][] = $endpoint;
        if ($world['down'] ?? false) throw new RuntimeException('Hiva HTTP 500');
        if ($endpoint === 'user-check') {
            return ($world['pass'][$params['usr']] ?? null) === $params['pass']
                ? ['success' => true, 'username' => $params['usr'], 'password' => $params['pass']]
                : ['success' => false];
        }
        if ($endpoint === 'all-data-user') return $world['devices'][$params['usr']] ?? [];
        throw new RuntimeException("unexpected $endpoint");
    };
}

function hiva_setup(): array {
    $dir = sys_get_temp_dir() . '/frost-test-' . bin2hex(random_bytes(6));
    mkdir($dir);
    $config = ['db' => "$dir/frost.sqlite", 'device_id' => '1112', 'setup_key' => 'open-sesame-123456'];
    $world = ['pass' => ['customer-a' => 'fake-pass-a', 'boss' => 'hiva-boss'], 'devices' => ['customer-a' => [
        ['clientID' => '2048', 'active_input' => ['inputB'],
            'labels' => ['deviceName' => 'سردخانه تولید 1', 'inputB' => 'دما'],
            'config report' => ['minB' => 0, 'maxB' => 10, 'enB' => '1']],
        ['clientID' => '2049', 'labels' => null, 'config report' => null],
    ]]];
    return [$dir, $config, Db::open($config['db']), $world];
}

function hiva_cleanup(string $dir): void {
    gc_collect_cycles();
    array_map(fn ($f) => @unlink($f), glob("$dir/*"));
    @rmdir($dir);
}

function login(Api $api, string $name, string $password): array {
    return call($api, 'POST', 'login', [], ['username' => $name, 'password' => $password]);
}

test('a hiva account signs in as a viewer of exactly its own devices', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    $api = new Api($main, $config, 'ip', T0, null, hiva_world($world));
    $result = login($api, 'customer-a', 'fake-pass-a');
    same(200, $result['status']);
    same('viewer', $result['body']['user']['role']);
    $user = $result['body']['user'];
    same(['2048', '2049'], array_column(call($api, 'GET', 'devices', [], [], $user)['body']['devices'], 'id'));
    same(404, call($api, 'GET', 'settings', ['device' => '1112'], [], $user)['status']);
    $s = call($api, 'GET', 'settings', ['device' => '2048'], [], $user)['body']['settings'];
    same(['سردخانه تولید 1', 'b', 0.0, 10.0], [$s['name'], $s['channel'], $s['low'], $s['high']]);
    // Neither the password nor a usable hash of it is kept.
    $hash = (string) $main->value('select password from users where username = ?', ['customer-a']);
    same(false, password_verify('fake-pass-a', $hash));
    unset($main, $api);
    hiva_cleanup($dir);
});

test('wrong hiva password, outage and throttling', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    $api = new Api($main, $config, 'ip', T0, null, hiva_world($world));
    same(401, login($api, 'customer-a', 'nope')['status']);
    $world['down'] = true;
    same(502, login($api, 'customer-a', 'fake-pass-a')['status']);
    $world['down'] = false;
    same(0, (int) $main->value('select count(*) from users'));
    for ($i = 0; $i < 4; $i++) login($api, 'customer-a', 'nope');
    same(429, login($api, 'customer-a', 'fake-pass-a')['status']);
    unset($main, $api);
    hiva_cleanup($dir);
});

test('local accounts never reach hiva, and setup still works after hiva logins', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    $api = new Api($main, $config, 'ip', T0, null, hiva_world($world));
    same(200, login($api, 'customer-a', 'fake-pass-a')['status']);
    same(200, call($api, 'POST', 'setup', [], ['key' => 'open-sesame-123456', 'username' => 'boss', 'password' => PASS])['status']);
    $world['calls'] = [];
    same(401, login($api, 'boss', 'hiva-boss')['status'], 'a hiva password cannot take over a local admin');
    same(200, login($api, 'BOSS', PASS)['status']);
    same([], $world['calls']);
    unset($main, $api);
    hiva_cleanup($dir);
});

test('the device list follows hiva, and admins cannot reassign it', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    $fake = hiva_world($world);
    $user = login(new Api($main, $config, 'ip', T0, null, $fake), 'customer-a', 'fake-pass-a')['body']['user'];
    Settings::update(Devices::open($main, $config, '2048'), ['name' => 'نام دلخواه']);
    Auth::create($main, 'boss', PASS, 'admin');
    $boss = ['id' => (int) $main->value('select id from users where username = ?', ['boss']), 'username' => 'boss', 'role' => 'admin'];
    $later = new Api($main, $config, 'ip', T0 + 700, null, $fake);
    same(400, call($later, 'PUT', 'users', [], ['id' => $user['id'], 'devices' => []], $boss)['status']);
    array_pop($world['devices']['customer-a']);
    $list = call($later, 'GET', 'devices', [], [], $user)['body']['devices'];
    same([['id' => '2048', 'name' => 'نام دلخواه']], $list);
    // An outage keeps what is already granted.
    $world['down'] = true;
    same(1, count(call(new Api($main, $config, 'ip', T0 + 1400, null, $fake), 'GET', 'devices', [], [], $user)['body']['devices']));
    unset($main, $later);
    hiva_cleanup($dir);
});

test('history asks for every channel in one request', function () {
    $paths = [];
    $rows = Ingest::archive(function (string $path) use (&$paths): array {
        $paths[] = $path;
        return ['time_date' => ['H:2026-12-20 14:38:00', 'H:2026-12-20 14:33:00'], 'inputB' => ['510', '400']];
    }, '2048', 50, strtotime('2026-12-21'));
    same(1, count($paths));
    same(true, str_starts_with($paths[0], 'array-data?id=2048&row=50&in=time_date,inputA,'));
    same([400.0, 510.0], array_column($rows, 'b'));
});

test('a hiva user without devices signs in to an empty account', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    $fake = function (string $endpoint, array $params): array {
        if ($endpoint === 'user-check') return ['success' => true];
        throw new RuntimeException('Hiva HTTP 404');
    };
    $api = new Api($main, $config, 'ip', T0, null, $fake);
    $user = login($api, 'newbie', 'secret')['body']['user'];
    same([], call($api, 'GET', 'devices', [], [], $user)['body']['devices']);
    unset($main, $api);
    hiva_cleanup($dir);
});

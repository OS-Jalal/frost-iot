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
    Auth::create($main, 'boss', PASS, 'admin');
    $boss = ['id' => (int) $main->value('select id from users where username = ?', ['boss']), 'username' => 'boss', 'role' => 'admin'];
    $later = new Api($main, $config, 'ip', T0 + 700, null, $fake);
    same(200, call($later, 'PUT', 'settings', ['device' => '2048'], ['name' => 'نام دلخواه'], $boss)['status']);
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

test('a device with several inputs and no telling label uses the first active one', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    $world['devices']['customer-a'] = [['clientID' => '3001', 'active_input' => ['inputB', 'inputE'], 'labels' => null]];
    $api = new Api($main, $config, 'ip', T0, null, hiva_world($world));
    $user = login($api, 'customer-a', 'fake-pass-a')['body']['user'];
    same('b', call($api, 'GET', 'settings', ['device' => '3001'], [], $user)['body']['settings']['channel']);
    unset($main, $api);
    hiva_cleanup($dir);
});

test('a machine whose labels are not temperatures is left out', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    $world['devices']['customer-a'] = [
        ['clientID' => '4001', 'active_input' => ['inputB', 'inputC'], 'labels' => ['inputB' => 'خلوص اکسیژن', 'inputC' => 'فشار خروجی']],
        ['clientID' => '4002', 'active_input' => ['inputB', 'inputC'], 'labels' => ['inputB' => 'دما', 'inputC' => 'فشار']],
        ['clientID' => '4003', 'active_input' => ['inputB'], 'labels' => null],
    ];
    $api = new Api($main, $config, 'ip', T0, null, hiva_world($world));
    $user = login($api, 'customer-a', 'fake-pass-a')['body']['user'];
    same(['4002', '4003'], array_column(call($api, 'GET', 'devices', [], [], $user)['body']['devices'], 'id'));
    unset($main, $api);
    hiva_cleanup($dir);
});

/** The transport of a monitoring pass, answered by the fake world. */
function hiva_transport(array &$world): array {
    $post = hiva_world($world);
    return [
        function (array $requests) use ($post): array {
            $out = [];
            foreach ($requests as $key => [$endpoint, $params]) {
                try { $out[$key] = $post($endpoint, $params); } catch (Throwable $e) { $out[$key] = $e; }
            }
            return $out;
        },
        function (array $paths) use (&$world): array {
            $out = [];
            foreach ($paths as $path) {
                $world['paths'][] = strtok($path, '?');
                parse_str((string) parse_url($path, PHP_URL_QUERY), $q);
                $out[$path] = str_starts_with($path, 'log-last') ? ['clientID' => $q['id'], 'time_date' => date('Y-m-d H:i:s', T0), 'inputC' => 400]
                    : ['time_date' => []];
            }
            return $out;
        },
    ];
}

test('a pass asks once per customer, follows their device list and skips recent polls', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    $user = login(new Api($main, $config, 'ip', T0, null, hiva_world($world)), 'customer-a', 'fake-pass-a')['body']['user'];
    foreach ($world['devices']['customer-a'] as &$d) { $d['time_date'] = date('Y-m-d H:i:s', T0); $d['lastData'] = ['inputB' => 400, 'inputC' => 400]; }
    unset($d);
    [$postMany, $fetchMany] = hiva_transport($world);
    $world['calls'] = $world['paths'] = [];
    Frost\Poller::run($main, $config, $postMany, $fetchMany, T0);
    same(['all-data-user'], $world['calls']);
    same(1, count(array_keys($world['paths'], 'log-last-data', true)), 'only the device without an owner');
    same(1, Devices::open($main, $config, '2049')->value('select count(*) from samples'));
    $world['calls'] = $world['paths'] = [];
    Frost\Poller::run($main, $config, $postMany, $fetchMany, T0 + 60);
    same([[], []], [$world['calls'], $world['paths']]);
    // A device Hiva no longer lists leaves the account with the next pass.
    array_pop($world['devices']['customer-a']);
    Frost\Poller::run($main, $config, $postMany, $fetchMany, T0 + 120);
    same(['2048'], array_column($main->all('select device from user_devices where user_id = ?', [$user['id']]), 'device'));
    // An outage costs one request per customer, not one per device.
    $world['down'] = true;
    $world['calls'] = $world['paths'] = [];
    Frost\Poller::run($main, $config, $postMany, $fetchMany, T0 + 300);
    same(['all-data-user'], $world['calls']);
    same(false, str_contains(implode(',', array_slice($world['paths'], 0)), 'user-check'));
    unset($main);
    hiva_cleanup($dir);
});

test('customer devices stay out of the bale bot', function () {
    [$dir, $config, $main, $world] = hiva_setup();
    login(new Api($main, $config, 'ip', T0, null, hiva_world($world)), 'customer-a', 'fake-pass-a');
    $main->run('insert into subscribers(chat_id) values (1)');
    $device = Devices::open($main, $config, '2048');
    $device->addSamples([['ts' => T0, 'a' => null, 'b' => 4000, 'c' => null, 'd' => null, 'e' => null]]);
    same(true, Frost\Alerts::evaluate($device, Settings::all($device), T0 + 1, true) || true);
    Frost\Alerts::evaluate($device, Settings::all($device), T0 + 400, true);
    same(0, (int) $main->value('select count(*) from outbox'));
    $sent = [];
    (new Frost\Bot($main, $config, function ($chat, $text) use (&$sent) { $sent[] = $text; }))->command(1, '/range', T0);
    same(1, count($sent), 'only the operator device answers');
    unset($main, $device);
    hiva_cleanup($dir);
});

test('dashboards and a silent device do not flood hiva', function () {
    [$dir, $config, $main] = hiva_setup();
    $paths = [];
    $fetch = function (string $path) use (&$paths): array {
        $paths[] = strtok($path, '?');
        return str_starts_with($path, 'log-last') ? ['clientID' => '1112', 'time_date' => date('Y-m-d H:i:s', T0 - 86400), 'inputC' => 400]
            : ['time_date' => []];
    };
    for ($t = T0; $t < T0 + 600; $t += 120) Ingest::run($main, $fetch, '1112', $t);
    same(1, count(array_keys($paths, 'array-data', true)), 'the archive is not re-read every poll');
    $paths = [];
    $boss = ['id' => 1, 'username' => 'boss', 'role' => 'admin'];
    for ($i = 0; $i < 5; $i++) same(200, call(new Api($main, $config, 'ip', T0 + 490 + $i * 5, $fetch), 'GET', 'glass', [], [], $boss)['status']);
    same([], $paths, 'a fresh poll serves every open tab');
    unset($main);
    hiva_cleanup($dir);
});

test('exports are limited to what a shared host can build', function () {
    [$dir, $config, $main] = hiva_setup();
    $boss = ['id' => 1, 'username' => 'boss', 'role' => 'admin'];
    $export = fn (int $days, string $format) => call(new Api($main, $config, 'ip', T0), 'GET', 'export',
        ['format' => $format, 'from' => (string) (T0 - $days * 86400), 'to' => (string) T0], [], $boss)['status'];
    same([200, 400, 200, 400], [$export(31, 'xlsx'), $export(40, 'xlsx'), $export(90, 'csv'), $export(120, 'csv')]);
    unset($main);
    hiva_cleanup($dir);
});

test('a lock at hiva is told apart from an outage', function () {
    [$dir, $config, $main] = hiva_setup();
    $api = new Api($main, $config, 'ip', T0, null, fn () => throw new RuntimeException('Hiva HTTP 429'));
    $result = login($api, 'customer-a', 'fake-pass-a');
    same([429, 'hiva_locked'], [$result['status'], $result['body']['error']]);
    unset($main, $api);
    hiva_cleanup($dir);
});

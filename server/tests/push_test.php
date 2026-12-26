<?php
declare(strict_types=1);
use Frost\Auth;
use Frost\Db;
use Frost\Push;

test('only real push services are accepted', function () {
    same(true, Push::allowed('https://fcm.googleapis.com/fcm/send/abc'));
    same(true, Push::allowed('https://updates.push.services.mozilla.com/wpush/v2/x'));
    same(false, Push::allowed('http://fcm.googleapis.com/x'));
    same(false, Push::allowed('https://127.0.0.1/x'));
    same(false, Push::allowed('https://fcm.googleapis.com.evil.example/x'));
    same(false, Push::allowed('https://fcm.googleapis.com:8443/x'));
});
test('the VAPID token is signed with the published key', function () {
    $db = Db::open(':memory:');
    $keys = Push::keys($db);
    same($keys, Push::keys($db), 'stable');
    [$head, $claims, $sig] = explode('.', Push::token($keys['private'], 'https://fcm.googleapis.com', 'mailto:a@b.c', T0));
    $raw = base64_decode(strtr($sig, '-_', '+/'));
    same(64, strlen($raw));
    $int = function (string $v): string {
        $v = ltrim($v, "\0");
        if (ord($v[0]) > 127) $v = "\0" . $v;
        return "\x02" . chr(strlen($v)) . $v;
    };
    $der = $int(substr($raw, 0, 32)) . $int(substr($raw, 32));
    $public = openssl_pkey_get_details(openssl_pkey_get_private($keys['private']))['key'];
    same(1, openssl_verify("$head.$claims", "\x30" . chr(strlen($der)) . $der, $public, OPENSSL_ALGO_SHA256));
    same(65, strlen(base64_decode(strtr($keys['public'], '-_', '+/'))));
});
test('dead subscriptions are removed after a send', function () {
    $db = Db::open(':memory:');
    Auth::create($db, 'boss', PASS, 'admin');
    $db->run("insert into push values ('https://fcm.googleapis.com/a', 1), ('https://fcm.googleapis.com/b', 1)");
    $seen = [];
    Push::notify($db, ['site_url' => 'https://x.test/'], T0, function (string $url, array $headers) use (&$seen) {
        $seen[] = $url;
        return str_ends_with($url, '/a') ? 410 : 201;
    });
    same(2, count($seen));
    same(['https://fcm.googleapis.com/b'], array_column($db->all('select endpoint from push'), 'endpoint'));
});
test('only accounts that can see a device are woken', function () {
    $db = Db::open(':memory:');
    Auth::create($db, 'boss', PASS, 'admin');   // 1
    Auth::create($db, 'guest', PASS, 'viewer'); // 2, allowed
    Auth::create($db, 'other', PASS, 'viewer'); // 3, no access
    $db->run("insert into user_devices values (2, '1112')");
    $db->run("insert into push values ('https://fcm.googleapis.com/admin', 1), ('https://fcm.googleapis.com/guest', 2),
        ('https://fcm.googleapis.com/other', 3), ('https://fcm.googleapis.com/gone', 99)");
    $seen = [];
    Push::notify($db, ['site_url' => 'https://x.test/'], T0, function (string $url, array $headers) use (&$seen) {
        $seen[] = basename($url);
        return 201;
    });
    sort($seen);
    same(['admin', 'guest'], $seen);
    // Withdrawing the last device stops the wake-ups at once.
    $db->run('delete from user_devices where user_id = 2');
    $seen = [];
    Push::notify($db, ['site_url' => 'https://x.test/'], T0, function (string $url, array $headers) use (&$seen) {
        $seen[] = basename($url);
        return 201;
    });
    same(['admin'], $seen);
});

<?php
declare(strict_types=1);
// HTTP entry point. The private folder is either beside this one or named frost-v2-private above it.
$dir = __DIR__;
for ($i = 0; $i < 6 && !is_file("$dir/app/bootstrap.php") && !is_file("$dir/frost-v2-private/app/bootstrap.php"); $i++) {
    $dir = dirname($dir);
}
require is_file("$dir/frost-v2-private/app/bootstrap.php") ? "$dir/frost-v2-private/app/bootstrap.php" : "$dir/app/bootstrap.php";

use Frost\{Api, Bale, Bot, Db};

ini_set('display_errors', '0');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
header('X-Frame-Options: DENY');
header('X-Content-Type-Options: nosniff');

function reply(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    exit;
}

try {
    $config = config();
    $db = Db::open($config['db']);
    $method = $_SERVER['REQUEST_METHOD'];
    $route = is_string($_GET['r'] ?? null) ? $_GET['r'] : '';
    $raw = (string) file_get_contents('php://input', false, null, 0, 65536);
    $body = json_decode($raw, true);
    $body = is_array($body) ? $body : [];

    if ($route === 'bot') {
        $bale = new Bale($config['bale_token']);
        if ($method !== 'POST' || !hash_equals($bale->hookKey(), (string) ($_GET['k'] ?? ''))) reply(404, ['error' => 'not_found']);
        $message = $body['message'] ?? [];
        $chat = $message['chat'] ?? [];
        $update = $body['update_id'] ?? null;
        if ($update !== null && isset($chat['id']) && ($chat['type'] ?? 'private') === 'private') {
            // Recorded before handling, so a retry after a slow reply does not run the command twice.
            $fresh = $db->tx(function () use ($db, $update) {
                $seen = $db->get('updates', []);
                if (in_array($update, $seen, true)) return false;
                $db->put('updates', array_slice([...$seen, $update], -300));
                return true;
            });
            if ($fresh) {
                (new Bot($db, $config, $bale->send(...)))->command((int) $chat['id'], (string) ($message['text'] ?? ''), time());
            }
        }
        reply(200, ['ok' => true]);
    }

    // A custom header cannot be sent cross-site without a CORS preflight, which is never granted.
    if ($method !== 'GET' && ($_SERVER['HTTP_X_FROST'] ?? '') !== '1') reply(403, ['error' => 'csrf']);

    $secure = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') reply(403, ['error'=>'csrf']);
    if ($method !== 'GET') {
        if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 65536) reply(413,['error'=>'too_large']);
        if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') reply(415,['error'=>'json_required']);
        if ($raw !== '' && !is_array(json_decode($raw,true))) reply(400,['error'=>'invalid_json']);
    }
    ini_set('session.use_only_cookies','1');
    ini_set('session.use_trans_sid','0');
    session_name('frost');
    session_set_cookie_params(['lifetime' => 7 * 86400, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Strict']);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.gc_maxlifetime', (string) (7 * 86400));
    // Own folder, so other sites on a shared host cannot expire these sessions early.
    $sessions = dirname($config['db']) . '/sessions';
    if (!is_dir($sessions)) mkdir($sessions, 0700, true);
    session_save_path($sessions);
    session_start();

    // Re-read the account so deleted users lose access immediately.
    $user = null;
    if (isset($_SESSION['uid']) && (time() - ($_SESSION['started'] ?? 0) >= 604800
        || time() - ($_SESSION['seen'] ?? 0) >= 86400)) {
        $_SESSION = [];
        session_regenerate_id(true);
    }
    if (isset($_SESSION['uid'])) {
        $row = $db->one('select id, username, role, password from users where id = ?', [$_SESSION['uid']]);
        if (!$row || !hash_equals(hash('sha256',$row['password']), $_SESSION['binding'] ?? '')) {
            $_SESSION = [];
            session_regenerate_id(true);
        } else {
            $_SESSION['seen'] = time();
            $user = ['id' => (int) $row['id'], 'username' => $row['username'], 'role' => $row['role']];
        }
    }
    if ($method === 'POST' && $route === 'logout') {
        $_SESSION = [];
        setcookie(session_name(), '', ['expires'=>1,'path'=>'/','secure'=>$secure,'httponly'=>true,'samesite'=>'Strict']);
        session_destroy();
        reply(200, ['ok' => true]);
    }

    $api = new Api($db, $config, (string) ($_SERVER['REMOTE_ADDR'] ?? ''), time());
    $result = $api->handle($method, $route, $_GET, $body, $user);
    if ($route === 'login' && $result['status'] === 200) {
        session_regenerate_id(true);
        $uid = $result['body']['user']['id'];
        $hash = $db->value('select password from users where id = ?', [$uid]);
        if (!$hash) reply(401,['error'=>'login_required']);
        $_SESSION = ['uid'=>$uid,'started'=>time(),'seen'=>time(),'binding'=>hash('sha256',$hash)];
    }
    // The session is bound to the password hash: this one is bound again, every other one ends.
    if ($method === 'POST' && $route === 'password' && $result['status'] === 200) {
        session_regenerate_id(true);
        $_SESSION['binding'] = hash('sha256', (string) $db->value('select password from users where id = ?', [$user['id']]));
    }
    if (isset($result['body']['file'])) {
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="' . ($result['body']['filename'] ?? 'frost-' . date('Y-m-d')) . '.xlsx"');
        echo $result['body']['file'];
        exit;
    }
    if (isset($result['body']['csv'])) {
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="frost-' . date('Y-m-d') . '.csv"');
        echo $result['body']['csv'];
        exit;
    }
    reply($result['status'], $result['body']);
} catch (Throwable $e) {
    error_log('frost: ' . get_class($e));
    reply(500, ['error' => 'server']);
}

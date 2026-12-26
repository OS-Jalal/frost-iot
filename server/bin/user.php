<?php
declare(strict_types=1);
// Usage: php bin/user.php <username> <admin|viewer>   (password is read from standard input)
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../app/bootstrap.php';

[, $name, $role] = $argv + [1 => '', 2 => ''];
fwrite(STDERR, 'Password (at least ' . Frost\Auth::MIN_PASSWORD . ' characters): ');
$password = rtrim((string) fgets(STDIN), "\r\n");
try {
    Frost\Auth::create(Frost\Db::open(config()['db']), $name, $password, $role);
    echo "Created $role $name\n";
} catch (InvalidArgumentException $e) {
    fwrite(STDERR, "Failed: invalid {$e->getMessage()}\n");
    exit(1);
}

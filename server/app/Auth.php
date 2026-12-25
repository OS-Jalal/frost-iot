<?php
declare(strict_types=1);
namespace Frost;

final class Auth
{
    public const MIN_PASSWORD = 10;
    private const WINDOW = 900, LIMIT = 5;

    public static function create(Db $db, string $username, string $password, string $role): void
    {
        if (!preg_match('/^[A-Za-z0-9._-]{2,32}$/D', $username)) throw new \InvalidArgumentException('username');
        if (strlen($password) < self::MIN_PASSWORD || strlen($password) > 200) throw new \InvalidArgumentException('password');
        if (!in_array($role, ['admin', 'viewer'], true)) throw new \InvalidArgumentException('role');
        if ($db->value('select 1 from users where username = ?', [$username])) throw new \InvalidArgumentException('exists');
        $db->run('insert into users(username, password, role) values (?, ?, ?)',
            [$username, password_hash($password, PASSWORD_DEFAULT), $role]);
    }

    public static function verify(Db $db, string $username, string $password): ?array
    {
        $user = $db->one('select * from users where username = ?', [$username]);
        // Hash even for unknown names so timing does not reveal which accounts exist.
        $hash = $user['password'] ?? '$2y$10$usesomesillystringforsalt0000000000000000000000000000';
        if (!password_verify($password, $hash) || !$user) return null;
        return ['id' => (int) $user['id'], 'username' => $user['username'], 'role' => $user['role']];
    }

    public static function throttled(Db $db, string $key, int $now): bool
    {
        $db->run('delete from attempts where ts < ?', [$now - self::WINDOW]);
        return (int) $db->value('select count(*) from attempts where k = ?', [$key]) >= self::LIMIT;
    }
    public static function failed(Db $db, string $key, int $now): void
    {
        $db->run('insert into attempts(k, ts) values (?, ?)', [$key, $now]);
    }
}

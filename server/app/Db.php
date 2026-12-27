<?php
declare(strict_types=1);
namespace Frost;

use PDO;

final class Db
{
    /** Per device. */
    private const DATA = <<<'SQL'
    create table if not exists samples(ts integer primary key, a real, b real, c real, d real, e real);
    create table if not exists kv(k text primary key, v text not null);
    create table if not exists events(
        id integer primary key, type text not null, started integer not null, ended integer,
        value real, worst real, critical integer not null default 0, last_notified integer not null,
        ack_by text, ack_at integer, note text);
    create unique index if not exists events_open on events(type) where ended is null;
    create index if not exists events_started on events(started);
    create table if not exists runs(ts integer primary key, ms integer not null, ok integer not null, error text);
    SQL;

    /** One copy, in the main database. */
    private const SHARED = <<<'SQL'
    create table if not exists outbox(
        id integer primary key, chat_id integer not null, body text not null,
        created integer not null, attempts integer not null default 0);
    create table if not exists subscribers(chat_id integer primary key);
    create table if not exists users(
        id integer primary key, username text not null unique collate nocase,
        password text not null, role text not null check(role in ('admin','viewer')));
    create table if not exists user_devices(user_id integer not null,device text not null,primary key(user_id,device));
    create table if not exists attempts(k text not null, ts integer not null);
    create table if not exists push(endpoint text primary key, user_id integer not null);
    SQL;

    private function __construct(private PDO $pdo) {}

    public static function open(string $path, ?string $shared = null): self
    {
        if ($path !== ':memory:' && !is_dir(dirname($path))) mkdir(dirname($path), 0700, true);
        $pdo = new PDO('sqlite:' . $path, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        $pdo->exec('pragma busy_timeout = 5000');
        if ($path !== ':memory:') $pdo->exec('pragma journal_mode = WAL');
        $pdo->exec(self::DATA);
        if ($shared === null) $pdo->exec(self::SHARED);
        $db = new self($pdo);
        // Added for Hiva sign-in; older databases get the columns on first open.
        if ($shared === null && !in_array('source', array_column($db->all('pragma table_info(users)'), 'name'), true)) {
            $pdo->exec("alter table users add column source text not null default 'local'");
            $pdo->exec('alter table users add column synced integer not null default 0');
        }
        // Unqualified names such as "subscribers" then resolve to the main database.
        if ($shared !== null) $db->run('attach database ? as shared', [$shared]);
        return $db;
    }

    public function run(string $sql, array $params = []): \PDOStatement
    {
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt;
    }
    public function all(string $sql, array $params = []): array { return $this->run($sql, $params)->fetchAll(); }
    public function one(string $sql, array $params = []): ?array { return $this->run($sql, $params)->fetch() ?: null; }
    public function value(string $sql, array $params = []): mixed
    {
        $v = $this->run($sql, $params)->fetchColumn();
        return $v === false ? null : $v;
    }

    /** Immediate transaction, so two writers cannot both decide to open the same alert. */
    public function tx(callable $fn): mixed
    {
        $this->pdo->exec('begin immediate');
        try {
            $result = $fn();
            $this->pdo->exec('commit');
            return $result;
        } catch (\Throwable $e) {
            $this->pdo->exec('rollback');
            throw $e;
        }
    }

    public function get(string $key, mixed $default = null): mixed
    {
        $v = $this->value('select v from kv where k = ?', [$key]);
        return $v === null ? $default : json_decode($v, true, 512, JSON_THROW_ON_ERROR);
    }
    public function put(string $key, mixed $value): void
    {
        $this->run('insert or replace into kv(k, v) values (?, ?)',
            [$key, json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION)]);
    }

    /** Merges readings; a missing channel never erases a stored value. */
    public function addSamples(array $rows): void
    {
        $stmt = $this->pdo->prepare('insert into samples(ts,a,b,c,d,e) values (:ts,:a,:b,:c,:d,:e)
            on conflict(ts) do update set a=coalesce(excluded.a,a), b=coalesce(excluded.b,b),
            c=coalesce(excluded.c,c), d=coalesce(excluded.d,d), e=coalesce(excluded.e,e)');
        // One disk write for the whole batch; a savepoint also works inside an open transaction.
        $this->pdo->exec('savepoint samples');
        foreach ($rows as $row) $stmt->execute($row);
        $this->pdo->exec('release samples');
    }
    public function samples(int $from, int $to): array
    {
        return $this->all('select * from samples where ts between ? and ? order by ts', [$from, $to]);
    }
    public function latestSample(): ?array { return $this->one('select * from samples order by ts desc limit 1'); }
}

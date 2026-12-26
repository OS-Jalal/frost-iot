<?php
declare(strict_types=1);
use Frost\Bot;
use Frost\Db;
use Frost\Ingest;

function bot(Db $db, array &$sent, bool $fail = false, string $code = ''): Bot {
    return new Bot($db, ['bot_code' => $code], function (int $chat, string $text, ?string $png) use (&$sent, $fail) {
        if ($fail) throw new RuntimeException('network');
        $sent[] = [$chat, $text];
    });
}
function subscribers(Db $db): int { return (int) $db->value('select count(*) from subscribers'); }

test('subscription requires the code when one is set', function () {
    $db = Db::open(':memory:'); $sent = [];
    $b = bot($db, $sent, false, 'sesame');
    $b->command(7, '/start wrong', T0);
    same(0, subscribers($db));
    $b->command(7, '/status', T0);
    same(false, str_contains($sent[1][1], '°C'), 'strangers see no data');
    $b->command(7, '/start sesame', T0);
    same(1, subscribers($db));
    $b->command(7, '/stop', T0);
    same(0, subscribers($db));
});
test('a failed message stays queued and is retried', function () {
    $db = Db::open(':memory:'); $sent = [];
    $db->run('insert into outbox(chat_id, body, created) values (7, ?, ?)', ['alarm', T0]);
    bot($db, $sent, true)->flush(T0);
    same(1, (int) $db->value('select attempts from outbox'));
    bot($db, $sent)->flush(T0 + 60);
    same([[7, 'alarm']], $sent);
    same(0, (int) $db->value('select count(*) from outbox'));
});
test('ingest records a failed source without storing anything', function () {
    $db = Db::open(':memory:');
    Ingest::run($db, fn (string $path) => throw new RuntimeException('down'), '1112', T0);
    same(0, (int) $db->value('select ok from runs'));
    same(0, (int) $db->value('select count(*) from samples'));
});
test('ingest stores the latest reading and the archive once', function () {
    $db = Db::open(':memory:');
    $now = T0;
    $time = date('Y-m-d H:i:s', $now);
    $fetch = function (string $path) use ($now, $time): array {
        if (str_starts_with($path, 'loglast')) return ['clientID' => '1112', 'time_date' => $time, 'inputC' => '500'];
        $key = substr($path, strpos($path, 'in=') + 3);
        $value = $key === 'TiME_DATE' ? 'H:' . date('Y-m-d', $now - 240) . ' ' . date('H:i:s', $now - 240) : '450';
        return [$key => [$value]];
    };
    Ingest::run($db, $fetch, '1112', $now);
    Ingest::run($db, $fetch, '1112', $now);
    same(2, (int) $db->value('select count(*) from samples'));
    same(1, (int) $db->value('select ok from runs'));
});

<?php
declare(strict_types=1);
use Frost\{Api, Db};

/** A fake Hiva archive: one reading a day; windows longer than $maxDays are refused like the real one. */
function hiva_archive(array &$asked, int $maxDays = 366): Closure {
    return function (string $path) use (&$asked, $maxDays): array {
        parse_str((string) parse_url($path, PHP_URL_QUERY), $q);
        $asked[] = [$q['from'], $q['to']];
        $days = [];
        for ($d = new DateTimeImmutable($q['from']); $d <= new DateTimeImmutable($q['to']); $d = $d->modify('+1 day')) $days[] = $d->format('Y-m-d');
        if (count($days) > $maxDays) throw new RuntimeException('Hiva too many records');
        return ['time_date' => array_map(fn ($day) => "H:$day 01:00:00", $days), 'inputC' => array_fill(0, count($days), '450')];
    };
}

function backfill(Api $api, string $from, string $to, array $user = ADMIN): array {
    return call($api, 'POST', 'backfill', [], ['from' => $from, 'to' => $to], $user);
}

function day(int $back): string {
    return (new DateTimeImmutable('@' . (T0 - $back * 86400)))->setTimezone(new DateTimeZone('Asia/Tehran'))->format('Y-m-d');
}

test('history is imported from hiva in windows, newest first', function () {
    $db = Db::open(':memory:');
    $asked = [];
    $api = new Api($db, ['device_id' => '1112'], 'ip', T0, hiva_archive($asked));
    $first = backfill($api, day(24), day(0))['body'];
    same([10, day(10), 0], [$first['added'], $first['next'], $first['skipped']]);
    $second = backfill($api, day(24), $first['next'])['body'];
    $third = backfill($api, day(24), $second['next'])['body'];
    same([5, null], [$third['added'], $third['next']]);
    same([day(9), day(0)], $asked[0]);
    same(25, (int) $db->value('select count(*) from samples'));
});

test('a window with too many records is halved', function () {
    $asked = [];
    $api = new Api(Db::open(':memory:'), ['device_id' => '1112'], 'ip', T0, hiva_archive($asked, 3));
    $result = backfill($api, day(24), day(0))['body'];
    same([2, day(2)], [$result['added'], $result['next']]);
});

test('a window without readings is skipped, an outage is reported', function () {
    $fail = fn (string $code) => new Api(Db::open(':memory:'), ['device_id' => '1112'], 'ip', T0,
        fn () => throw new RuntimeException($code));
    same(['added' => 0, 'skipped' => 0, 'next' => day(10)], backfill($fail('Hiva HTTP 404'), day(20), day(0))['body']);
    same(502, backfill($fail('Hiva HTTP 500'), day(20), day(0))['status']);
    same(502, backfill($fail('Hiva HTTP 400'), day(20), day(0))['status']);
});

test('history import is for admins and at most one year back', function () {
    $asked = [];
    $api = new Api(Db::open(':memory:'), ['device_id' => '1112'], 'ip', T0, hiva_archive($asked));
    same(403, backfill($api, day(5), day(0), VIEWER)['status']);
    foreach ([[day(400), day(0)], [day(0), day(5)], [day(5), day(-2)], ['2026-02-31', day(0)]] as [$from, $to]) {
        same(400, backfill($api, $from, $to)['status'], "$from..$to");
    }
    same([], $asked);
});

test('a day too large for hiva is skipped and counted', function () {
    $api = new Api(Db::open(':memory:'), ['device_id' => '1112'], 'ip', T0,
        fn () => throw new RuntimeException('Hiva too many records'));
    same(['added' => 0, 'skipped' => 1, 'next' => day(1)], backfill($api, day(20), day(0))['body']);
});

test('dense history is thinned to one reading a minute', function () {
    $db = Db::open(':memory:');
    $api = new Api($db, ['device_id' => '1112'], 'ip', T0, fn () => [
        'time_date' => array_map(fn ($s) => 'H:' . day(1) . " 01:$s", ['00:00', '00:20', '00:40', '01:00', '01:50']),
        'inputC' => ['450', '451', '452', '453', '454'],
    ]);
    same(2, backfill($api, day(1), day(1))['body']['added']);
    same(2, (int) $db->value('select count(*) from samples'));
});

test('the refusal of a large window is recognised', function () {
    same('Hiva too many records', Frost\Hiva::failure(400, '{"status":"Too many records, choose a shorter range"}'));
    same('Hiva HTTP 400', Frost\Hiva::failure(400, '{"status":"Invalid information entered"}'));
    same('Hiva HTTP 429', Frost\Hiva::failure(429, false));
});

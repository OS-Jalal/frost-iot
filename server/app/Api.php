<?php
declare(strict_types=1);
namespace Frost;

/** Framework-free request handling; api.php does the HTTP and session work. */
final class Api
{
    private const MAX_RANGE = 400 * 86400, DAY = 86400, MAX_POINTS = 2000;
    private const ROUTES = [
        // "METHOD route" => minimum role (null = public)
        'POST setup' => null, 'POST login' => null,
        'GET me' => 'viewer', 'GET live' => 'viewer', 'GET history' => 'viewer', 'GET stats' => 'viewer',
        'GET report' => 'viewer', 'GET hourly' => 'viewer', 'GET samples' => 'viewer', 'GET events' => 'viewer', 'POST ack' => 'viewer', 'GET export' => 'viewer',
        'GET settings' => 'viewer', 'PUT settings' => 'admin', 'GET health' => 'viewer',
        'GET users' => 'admin', 'POST users' => 'admin', 'DELETE users' => 'admin',
        'GET push' => 'viewer', 'POST push' => 'viewer', 'DELETE push' => 'viewer',
        'GET devices' => 'viewer', 'POST devices' => 'admin', 'DELETE devices' => 'admin',
    ];

    private Db $main;
    /** @var callable(string):array */
    private $fetch;

    public function __construct(private Db $db, private array $config, private string $ip, private int $now, ?callable $fetch = null)
    {
        $this->main = $db;
        $this->fetch = $fetch ?? Hiva::fetch(...);
    }

    public function handle(string $method, string $route, array $query, array $body, ?array $user): array
    {
        $key = "$method $route";
        if (!array_key_exists($key, self::ROUTES)) return self::error(404, 'not_found');
        $need = self::ROUTES[$key];
        if ($need !== null && $user === null) return self::error(401, 'login_required');
        if ($need === 'admin' && $user['role'] !== 'admin') return self::error(403, 'admin_only');
        try {
            // Data routes read the selected device; accounts and devices always use the main database.
            $this->db = $this->main;
            if (isset($query['device']) && !str_ends_with($route, 'users') && $route !== 'devices' && $route !== 'push') {
                $ids = Devices::ids($this->main, $this->config);
                if (!in_array($query['device'], $ids, true)) return self::error(404, 'no_device');
                $this->db = Devices::open($this->main, $this->config, $query['device']);
            }
            return match ($key) {
                'POST setup' => $this->setup($body),
                'POST login' => $this->login($body),
                'GET me' => self::ok(['user' => $user]),
                'GET live' => $this->live(),
                'GET history' => $this->history($query),
                'GET stats' => $this->stats($query),
                'GET report' => $this->report($query),
                'GET hourly' => $this->hourly($query),
                'GET samples' => $this->samples($query),
                'GET events' => $this->events($query),
                'POST ack' => $this->ack($body, $user),
                'GET export' => $this->export($query),
                'GET settings' => self::ok(['settings' => Settings::all($this->db)]),
                'PUT settings' => self::ok(['settings' => Settings::update($this->db, $body)]),
                'GET health' => $this->health(),
                'GET users' => self::ok(['users' => $this->db->all('select id, username, role from users order by id')]),
                'POST users' => $this->addUser($body),
                'DELETE users' => $this->deleteUser($query),
                'GET push' => self::ok(['key' => Push::keys($this->main)['public']]),
                'POST push' => $this->subscribe($body, $user),
                'DELETE push' => $this->unsubscribe($body, $user),
                'GET devices' => $this->devices(),
                'POST devices' => $this->addDevice($body),
                'DELETE devices' => Devices::remove($this->main, $this->config, self::text($query, 'id'))
                    ? self::ok(['removed' => true]) : self::error(409, 'primary_device'),
            };
        } catch (\InvalidArgumentException $e) {
            return self::error(400, $e->getMessage());
        }
    }

    private static function ok(array $body): array { return ['status' => 200, 'body' => $body]; }
    private static function error(int $status, string $code): array { return ['status' => $status, 'body' => ['error' => $code]]; }
    private static function text(array $in, string $key): string { return is_string($in[$key] ?? null) ? $in[$key] : ''; }

    private function setup(array $body): array
    {
        $key = (string) ($this->config['setup_key'] ?? '');
        if (strlen($key) < 16 || !hash_equals($key, self::text($body, 'key'))) return self::error(403, 'bad_key');
        return $this->db->tx(function () use ($body) {
            if ($this->db->value('select count(*) from users')) return self::error(409, 'already_set_up');
            Auth::create($this->db, self::text($body, 'username'), self::text($body, 'password'), 'admin');
            return self::ok(['created' => true]);
        });
    }

    private function login(array $body): array
    {
        $name = strtolower(substr(self::text($body, 'username'), 0, 32));
        $keys = ["ip:$this->ip", "user:$name"];
        foreach ($keys as $k) if (Auth::throttled($this->db, $k, $this->now)) return self::error(429, 'too_many_attempts');
        $user = Auth::verify($this->db, $name, self::text($body, 'password'));
        if (!$user) {
            foreach ($keys as $k) Auth::failed($this->db, $k, $this->now);
            return self::error(401, 'bad_login');
        }
        return self::ok(['user' => $user]);
    }

    /** @return array{0:int,1:int} */
    private function range(array $query, int $default = self::DAY): array
    {
        $num = function (string $key, int $fallback) use ($query): int {
            if (!isset($query[$key])) return $fallback;
            if (!is_string($query[$key]) || !ctype_digit($query[$key])) throw new \InvalidArgumentException('range');
            return (int) $query[$key];
        };
        $to = $num('to', $this->now);
        $from = $num('from', $to - $default);
        if ($from >= $to || $to - $from > self::MAX_RANGE) throw new \InvalidArgumentException('range');
        return [$from, $to];
    }

    /** Series with a little margin so intervals that cross the range edges are counted. */
    private function series(int $from, int $to, array $s): array
    {
        return Analysis::series($this->db->samples($from - Analysis::GAP, $to + Analysis::GAP), $s);
    }

    private function live(): array
    {
        $s = Settings::all($this->db);
        $series = $this->series($this->now - self::DAY, $this->now, $s);
        $last = $series ? $series[count($series) - 1] : null;
        $raw = $this->db->latestSample();
        // Stale or faulty data is reported as such, never as a current value.
        $fresh = $last && $raw && $last['ts'] === (int) $raw['ts'] && $this->now - $last['ts'] <= Alerts::FRESH;
        $state = 'offline';
        if ($fresh) $state = $last['t'] > $s['high'] ? 'high' : ($last['t'] < $s['low'] ? 'low' : 'ok');
        elseif ($raw && $this->now - (int) $raw['ts'] <= Alerts::FRESH) $state = 'fault';
        if ($fresh && $last['on'] === null && count($series) > 1) $last['on'] = $series[count($series) - 2]['on'];
        return self::ok([
            'now' => $this->now, 'state' => $state,
            'current' => $fresh ? $last : null, 'last' => $last,
            'today' => Analysis::stats($series, $this->now - self::DAY, $this->now, $s),
            'open' => $this->db->all('select * from events where ended is null order by started desc'),
            'device' => ['name' => $s['name'], 'place' => $s['place'], 'low' => $s['low'], 'high' => $s['high']],
        ]);
    }

    private function history(array $query): array
    {
        [$from, $to] = $this->range($query);
        $asked = isset($query['bucket']) && is_string($query['bucket']) ? (int) $query['bucket'] : 0;
        $bucket = max($asked, 120, (int) ceil(($to - $from) / self::MAX_POINTS));
        $s = Settings::all($this->db);
        $bins = [];
        foreach ($this->series($from, $to, $s) as $p) {
            if ($p['ts'] < $from || $p['ts'] > $to) continue;
            $bins[intdiv($p['ts'] - $from, $bucket)][] = $p;
        }
        $points = [];
        for ($i = 0; $from + $i * $bucket <= $to; $i++) {
            $bin = $bins[$i] ?? [];
            $t = array_column($bin, 't');
            $rh = array_values(array_filter(array_column($bin, 'rh'), fn ($v) => $v !== null));
            $on = array_values(array_filter(array_column($bin, 'on'), fn ($v) => $v !== null));
            $points[] = [
                'ts' => $from + $i * $bucket,
                'avg' => $t ? array_sum($t) / count($t) : null,
                'min' => $t ? min($t) : null, 'max' => $t ? max($t) : null,
                'rh' => $rh ? array_sum($rh) / count($rh) : null,
                'duty' => $on ? count(array_filter($on)) * 100 / count($on) : null,
            ];
        }
        return self::ok(['from' => $from, 'to' => $to, 'bucket' => $bucket, 'points' => $points]);
    }

    private function stats(array $query): array
    {
        [$from, $to] = $this->range($query);
        $s = Settings::all($this->db);
        return self::ok(['from' => $from, 'to' => $to, 'stats' => Analysis::stats($this->series($from, $to, $s), $from, $to, $s)]);
    }

    private function report(array $query): array
    {
        $days = ['day' => 1, 'week' => 7, 'month' => 30][$query['period'] ?? 'day'] ?? throw new \InvalidArgumentException('period');
        $s = Settings::all($this->db);
        $zone = new \DateTimeZone('Asia/Tehran');
        $today = (new \DateTimeImmutable('@' . $this->now))->setTimezone($zone)->setTime(0, 0);
        $start = $today->modify('-' . ($days - 1) . ' days')->getTimestamp();
        $series = $this->series($start, $this->now, $s);
        $rows = [];
        for ($i = 0; $i < $days; $i++) {
            $from = $start + $i * self::DAY;
            $to = min($from + self::DAY - 1, $this->now);
            $slice = array_values(array_filter($series, fn ($p) => $p['ts'] >= $from - Analysis::GAP && $p['ts'] <= $to + Analysis::GAP));
            $events = (int) $this->db->value('select count(*) from events where started between ? and ?', [$from, $to]);
            $rows[] = ['date' => $from, 'events' => $events] + Analysis::stats($slice, $from, $to, $s);
        }
        return self::ok([
            'days' => $rows,
            'total' => Analysis::stats($series, $start, $this->now, $s),
        ]);
    }

    private function events(array $query): array
    {
        $where = ($query['status'] ?? '') === 'open' ? 'where ended is null' : '';
        return self::ok(['events' => $this->db->all("select * from events $where order by started desc, id desc limit 200")]);
    }

    private function ack(array $body, array $user): array
    {
        $id = is_int($body['id'] ?? null) ? $body['id'] : 0;
        if (!$this->db->value('select 1 from events where id = ?', [$id])) return self::error(404, 'no_event');
        $note = \utf8_cut(trim(self::text($body, 'note')), 500);
        $this->db->run('update events set ack_by = ?, ack_at = ?, note = ? where id = ?',
            [$user['username'], $this->now, $note, $id]);
        return self::ok(['acknowledged' => true]);
    }

    private function export(array $query): array
    {
        [$from, $to] = $this->range($query);
        if (($query['format'] ?? '') === 'xlsx') return $this->workbook($from, $to);
        $csv = "\xEF\xBB\xBFtimestamp_utc,tehran,temp_C,humidity_percent,compressor_estimate\r\n";
        foreach ($this->series($from, $to, Settings::all($this->db)) as $p) {
            if ($p['ts'] < $from || $p['ts'] > $to) continue;
            $csv .= implode(',', [
                gmdate('Y-m-d\TH:i:s\Z', $p['ts']), date('Y-m-d H:i:s', $p['ts']), $p['t'], $p['rh'],
                $p['on'] === null ? '' : (int) $p['on'],
            ]) . "\r\n";
        }
        return self::ok(['csv' => $csv]);
    }

    private function workbook(int $from, int $to): array
    {
        $s = Settings::all($this->db);
        $series = $this->series($from, $to, $s);
        $readings = [['Tehran time', 'Temperature C', 'Humidity %', 'Compressor (estimate)']];
        $days = [];
        foreach ($series as $p) {
            if ($p['ts'] < $from || $p['ts'] > $to) continue;
            $readings[] = [date('Y-m-d H:i:s', $p['ts']), $p['t'], $p['rh'], $p['on'] === null ? null : (int) $p['on']];
            $days[date('Y-m-d', $p['ts'])][] = $p;
        }
        $summary = [['Date', 'Lowest C', 'Average C', 'Highest C', 'Minutes out of range', 'Running %', 'kWh (estimate)', 'Readings']];
        foreach ($days as $date => $slice) {
            $st = Analysis::stats($slice, $slice[0]['ts'], $slice[count($slice) - 1]['ts'], $s);
            $summary[] = [$date, $st['min'], round($st['avg'], 2), $st['max'],
                $st['outside'] === null ? null : round($st['outside'] / 60, 1),
                $st['duty'] === null ? null : round($st['duty'], 1),
                $st['kwh'] === null ? null : round($st['kwh'], 4), $st['samples']];
        }
        return self::ok(['file' => Xlsx::build(['Daily' => $summary, 'Readings' => $readings])]);
    }

    private function hourly(array $query): array
    {
        [$from, $to] = $this->range($query);
        if ($to - $from > 7 * self::DAY) throw new \InvalidArgumentException('range');
        $s = Settings::all($this->db);
        $series = $this->series($from, $to, $s);
        $hours = [];
        // Tehran is UTC+03:30, so local hours begin at half past in UTC.
        for ($start = intdiv($from + 12600, 3600) * 3600 - 12600; $start <= $to; $start += 3600) {
            $end = min($start + 3599, $to);
            $slice = array_values(array_filter($series, fn ($p) => $p['ts'] >= $start - Analysis::GAP && $p['ts'] <= $end + Analysis::GAP));
            $hours[] = ['ts' => $start] + Analysis::stats($slice, $start, $end, $s);
        }
        return self::ok(['hours' => array_values($hours)]);
    }

    private function samples(array $query): array
    {
        [$from, $to] = $this->range($query);
        if ($to - $from > 2 * self::DAY) throw new \InvalidArgumentException('range');
        $rows = array_filter($this->series($from, $to, Settings::all($this->db)), fn ($p) => $p['ts'] >= $from && $p['ts'] <= $to);
        return self::ok(['samples' => array_values($rows)]);
    }

    private function health(): array
    {
        $day = $this->db->one('select count(*) total, coalesce(sum(ok), 0) ok, max(ts) last from runs where ts > ?',
            [$this->now - self::DAY]);
        $last = $this->db->latestSample();
        return self::ok([
            'runs' => $day,
            'lastError' => $this->db->value('select error from runs where ok = 0 order by ts desc limit 1'),
            'lastSample' => $last ? (int) $last['ts'] : null,
            'samples' => (int) $this->db->value('select count(*) from samples'),
            'queued' => (int) $this->db->value('select count(*) from outbox'),
            'subscribers' => (int) $this->db->value('select count(*) from subscribers'),
        ]);
    }

    private function subscribe(array $body, array $user): array
    {
        $endpoint = self::text($body, 'endpoint');
        if (!Push::allowed($endpoint)) throw new \InvalidArgumentException('endpoint');
        $this->main->run('insert or replace into push(endpoint, user_id) values (?, ?)', [$endpoint, $user['id']]);
        // A handful of devices per account is plenty.
        $this->main->run('delete from push where user_id = ? and rowid not in
            (select rowid from push where user_id = ? order by rowid desc limit 10)', [$user['id'], $user['id']]);
        return self::ok(['subscribed' => true]);
    }

    private function unsubscribe(array $body, array $user): array
    {
        $this->main->run('delete from push where endpoint = ? and user_id = ?', [self::text($body, 'endpoint'), $user['id']]);
        return self::ok(['subscribed' => false]);
    }

    private function devices(): array
    {
        $list = array_map(fn ($id) => [
            'id' => $id, 'name' => Settings::all(Devices::open($this->main, $this->config, $id))['name'],
        ], Devices::ids($this->main, $this->config));
        return self::ok(['devices' => $list]);
    }

    private function addDevice(array $body): array
    {
        Devices::add($this->main, $this->config, self::text($body, 'id'), $this->fetch, $this->now);
        return self::ok(['created' => true]);
    }

    private function addUser(array $body): array
    {
        Auth::create($this->db, self::text($body, 'username'), self::text($body, 'password'), self::text($body, 'role'));
        return self::ok(['created' => true]);
    }

    private function deleteUser(array $query): array
    {
        $id = is_string($query['id'] ?? null) ? (int) $query['id'] : 0;
        return $this->db->tx(function () use ($id) {
            $user = $this->db->one('select role from users where id = ?', [$id]);
            if (!$user) return self::error(404, 'no_user');
            if ($user['role'] === 'admin' && (int) $this->db->value("select count(*) from users where role = 'admin'") < 2) {
                return self::error(409, 'last_admin');
            }
            $this->db->run('delete from users where id = ?', [$id]);
            $this->db->run('delete from push where user_id = ?', [$id]);
            return self::ok(['deleted' => true]);
        });
    }
}

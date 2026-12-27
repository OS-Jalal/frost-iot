<?php
declare(strict_types=1);
namespace Frost;

/**
 * One monitoring pass over many devices. Requests are prepared for a chunk of devices and sent
 * together, so hundreds of customers fit into one pass without asking Hiva for anything twice.
 */
final class Poller
{
    public const CHUNK = 40;
    /** A device silent for longer than this is out of service: no more history requests for it. */
    private const DORMANT = 86400;

    /**
     * @param callable(array<string,array{0:string,1:array}>):array<string,array|\Throwable> $postMany
     * @param callable(list<string>):array<string,array|\Throwable> $fetchMany ingestion paths
     * @param callable(Db,string,int):void|null $after called once per processed device
     * @return list<string> devices with something new to notify about
     */
    public static function run(Db $main, array $config, callable $postMany, callable $fetchMany, int $now,
        float $budget = 50, ?callable $after = null): array
    {
        $deadline = microtime(true) + $budget;
        $polled = $main->get('polled', []);
        $due = array_values(array_filter(Devices::ids($main, $config),
            fn ($id) => $now - ($polled[$id] ?? 0) >= Ingest::POLL_EVERY));
        // Oldest first; devices of one customer keep the same age and therefore stay together.
        usort($due, fn ($a, $b) => ($polled[$a] ?? 0) <=> ($polled[$b] ?? 0));

        $owners = [];
        foreach ($main->all("select d.device, u.id, u.username from user_devices d
            join users u on u.id = d.user_id where u.source = 'hiva' order by u.id") as $row) {
            $owners[(string) $row['device']] ??= ['id' => (int) $row['id'], 'name' => $row['username']];
        }

        $lists = $notify = [];
        foreach (array_chunk($due, self::CHUNK) as $chunk) {
            if (microtime(true) >= $deadline) break;

            // 1. One all-data-user request per customer not asked yet in this pass.
            $ask = [];
            foreach ($chunk as $id) {
                $owner = $owners[$id] ?? null;
                if ($owner && !isset($lists[$owner['id']])) $ask[$owner['id']] = ['all-data-user', ['usr' => $owner['name']]];
            }
            foreach ($ask ? $postMany($ask) : [] as $uid => $answer) {
                if ($answer instanceof \Throwable && $answer->getMessage() === 'Hiva HTTP 404') $answer = [];
                if (is_array($answer)) {
                    try {
                        $answer = Hiva::keyed($answer);
                        HivaAccounts::sync($main, $config, (int) $uid, $answer, $now);
                    } catch (\Throwable $e) {
                        $answer = $e;
                    }
                }
                $lists[$uid] = $answer;
            }

            // 2. Everything still needed, sent together.
            $answers = $paths = $skip = [];
            foreach ($chunk as $id) {
                $latest = "log-last-data?id=$id";
                $owner = $owners[$id] ?? null;
                $list = $owner ? ($lists[$owner['id']] ?? null) : null;
                if ($list instanceof \Throwable) {
                    // One failed request is one failure; asking again per device would multiply the load.
                    $answers[$latest] = $list;
                } elseif (isset($list[$id])) {
                    if (is_array($list[$id]['lastData'] ?? null)) {
                        $answers[$latest] = ['clientID' => (string) $id, 'time_date' => $list[$id]['time_date'] ?? null] + $list[$id]['lastData'];
                    } else {
                        $skip[$id] = true; // never reported anything yet
                        continue;
                    }
                } else {
                    $paths[] = $latest;
                }
                $db = Devices::open($main, $config, $id);
                if (!($answers[$latest] ?? null) instanceof \Throwable && $now - (int) $db->get('archive_at', 0) >= Ingest::ARCHIVE_EVERY) {
                    $newest = $db->latestSample();
                    if (!$newest || $now - (int) $newest['ts'] < self::DORMANT) {
                        $paths[] = Ingest::archivePath($id, Ingest::archiveRows($db, $now));
                    }
                }
            }
            $answers += $paths ? $fetchMany($paths) : [];
            $fetch = function (string $path) use ($answers): array {
                $answer = $answers[$path] ?? new \RuntimeException('not requested');
                if ($answer instanceof \Throwable) throw $answer;
                return $answer;
            };

            // 3. Store and judge. One failing device must not stop the others.
            foreach ($chunk as $id) {
                $polled[$id] = $now;
                if (isset($skip[$id])) continue;
                try {
                    $db = Devices::open($main, $config, $id);
                    if (Ingest::run($db, $fetch, (string) $id, $now)) $notify[] = (string) $id;
                    Devices::remember($main, (string) $id, Settings::all($db)['name']);
                    if ($after) $after($db, (string) $id, $now);
                } catch (\Throwable $e) {
                    error_log("frost poll ($id): " . $e->getMessage());
                }
            }
            $main->put('polled', $polled);
        }
        return $notify;
    }
}

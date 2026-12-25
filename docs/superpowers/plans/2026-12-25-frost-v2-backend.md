# Frost v2 Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** A PHP backend that stores sensor history, raises alerts, serves a secured JSON API and runs the Bale bot.

**Architecture:** One SQLite database. Pure logic (parsing, analysis, alert rules) is separated from I/O
(database, HTTP, Bale) so it is testable without network. Cron drives ingestion; api.php serves reads.

**Tech Stack:** PHP 8.1+, PDO SQLite, curl, gd. No Composer.

**Spec:** docs/superpowers/specs/2026-12-25-frost-v2-design.md

## Global Constraints
- PHP >= 8.1 syntax only. `declare(strict_types=1)` in every file. Namespace `Frost`.
- Timestamps are Unix seconds; days are Asia/Tehran days.
- Gap limit 180 s, freshness 300 s, power 180/8 W, low 2, high 8, critical margin 3,
  reminder 1800 s, alert delay 300 s.
- No secrets in git: server/config.php and server/data/ are ignored.

## Review Focus
- Hiva returns a wrong device, bad timestamp or future timestamp: rejected, nothing stored.
- Archive columns of unequal length: that channel is null, never shifted.
- No data in a range: null statistics, not zero.
- Cron overlaps or runs twice: no duplicate events or messages.
- Bale delivery fails: message stays queued and is retried.

## Interfaces
```
Frost\Sensor::time(string): ?int
Frost\Sensor::latest(array $json, string $deviceId, int $now): array{ts,a,b,c,d,e}
Frost\Sensor::archive(array $times, array $columns, int $now): list<sample>
Frost\Sensor::celsius(?float $raw, float $divisor): ?float
Frost\Analysis::series(list<sample>, array $settings): list<array{ts,t,rh,on}>
Frost\Analysis::stats(series, int $from, int $to, array $settings): array
Frost\Db::open(string $path): Db      // samples, settings, events, outbox, users, subscribers, runs, attempts
Frost\Settings::all(Db): array ; Settings::update(Db, array): array (throws InvalidArgumentException)
Frost\Alerts::evaluate(Db, array $settings, int $now, bool $apiOk): void   // writes events + outbox
Frost\Auth::create/verify/throttled
Frost\Bot::command(chatId, text, now) ; Bot::flush(now)
Frost\Api::handle(string $method, string $route, array $query, array $body, ?array $user): array{status,body}
```

### Task 1: Sensor parsing and analysis
**Files:** server/app/{bootstrap,Sensor,Analysis}.php, server/tests/{run,sensor_test,analysis_test}.php
- [ ] Failing tests: Tehran time (`2026-12-20 14:42:59` -> 1797765179, invalid date -> null); wrong device
      and future time throw; unequal column -> null; -153 and out of range -> null; on/off thresholds;
      gap -> unknown; 1 h at 180 W -> 0.18 kWh; empty range -> nulls.
- [ ] Run `server/test.ps1`, see them fail, implement, see them pass, commit.

### Task 2: Database, settings, alert engine
**Files:** server/app/{Db,Settings,Alerts}.php, server/tests/alerts_test.php
- [ ] Failing tests: high for < 300 s opens nothing; >= 300 s opens one event and one message; second run adds
      nothing; reminder after 1800 s; critical (> high+3) opens at once; recovery closes and notifies;
      stale data and 2 API failures open events; stale data suppresses temperature rules;
      8 identical samples -> stuck; settings reject low >= high and unknown keys.
- [ ] Red, implement, green, commit.

### Task 3: API and authentication
**Files:** server/app/{Auth,Api}.php, server/public/api.php, server/tests/api_test.php
Routes: setup, login, logout, me, live, history, stats, report, events, ack, export, settings, users, health, bot.
- [ ] Failing tests: anonymous gets 401; viewer cannot PUT settings or manage users (403); setup needs the
      setup key and works only with no users; 5 wrong passwords -> 429; history buckets min/avg/max and keeps
      gaps; range over 400 days -> 400; CSV has a BOM and header; last admin cannot be deleted.
- [ ] Red, implement, green, commit.

### Task 4: Ingestion, cron, Bale bot
**Files:** server/app/{Hiva,Ingest,Bot,Graph}.php, server/bin/{cron,user}.php, server/tests/bot_test.php
- [ ] Failing tests with fake transports: failed send stays in outbox and is retried; `/start` with a wrong code
      does not subscribe; `/stop` unsubscribes; ingest with failing source records a failed run.
- [ ] Red, implement, green, `php -l` all files, run cron once against the real API, commit.

### Task 5: Deployment files
**Files:** server/{config.example.php,test.ps1,dev.ps1,README-fa.md}, .gitignore
- [ ] Verify with the built-in server: setup, login, live, stats over real data. Commit.

The frontend gets its own plan after this one is verified.

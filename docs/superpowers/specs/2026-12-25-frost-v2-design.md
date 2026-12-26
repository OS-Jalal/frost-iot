# Frost v2 design

## Intent
Monitor refrigerator 1112 reliably: keep its history, alert even when no page is open,
and give a professional Persian/English UI on phone, tablet and laptop.

## Goals
- Permanent history (SQLite), daily/weekly/monthly reports, CSV export.
- One alert engine and one settings store shared by the web app and the Bale bot.
- Login with admin and viewer roles. Alert log with acknowledge and note.
- New React + TypeScript frontend, mobile first, RTL/LTR, dark and light.

## Non-goals
- No hardware commands. No door or compressor measurement (needs hardware).
- No replacement of the live site until the new version is verified.

## Anti-goals
- Showing stale or estimated values as if they were measured.

## Approaches
1. PHP 8 + SQLite on the existing shared host (chosen by the owner): no new cost, cron available.
2. Cloudflare Worker + D1: close to current tooling, reachability from and to Iran unproven.
3. VPS (Node/Python): strongest, true push, but cost and maintenance.

## Constraints
- PHP >= 8.1 with pdo_sqlite, curl; gd only for the bot graph. No Composer.
- Device timestamps are Asia/Tehran wall clock. Sample interval is about 120 s.
- Secrets live in a private config.php or environment variables, never in git.
- Code, comments and commits in English.

## Decisions
- Layout: server/public (web root), server/app (private), server/bin (CLI), server/tests.
- API entry: api.php?r=<route>, so no URL rewriting is required.
- Cron runs every minute: fetch, store, evaluate, deliver.
- Temperature is raw/100 (channel and divisor configurable). Valid range -55..85 C; raw -153 is a fault.
- Compressor is estimated: drop >= 0.12 C means cooling, rise >= 0.05 C means resting,
  otherwise unchanged; gaps over 180 s are unknown. Power estimate 180 W / 8 W (configurable).
- Data is stale after 300 s.
- Defaults: low 2, high 8, critical margin 3, reminder 30 min.
- New: a non-critical temperature alert opens only after 5 minutes out of range (configurable),
  because the current chart shows brief spikes above 8 C.
- Humidity (channel E) is off by default until the owner confirms the scale.
- Bot subscription can require a code (/start CODE).

# ❄️ Frost IoT

[![CI](https://github.com/OS-Jalal/frost-iot/actions/workflows/ci.yml/badge.svg)](https://github.com/OS-Jalal/frost-iot/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

**English** · [فارسی](README.fa.md)

Frost is a digital twin of a refrigerator. It turns sensor readings into an interactive 3D model, live charts and an energy estimate, and a [Bale](https://bale.ai) messenger bot sends alerts when something goes wrong.

The dashboard is a static site in Persian and English, built with React, TypeScript and three.js. The bot is plain PHP.

**[▶ Open the live demo](https://os-jalal.github.io/frost-iot/en.html)** (simulated data)

![Overview with the 3D model](docs/overview.jpg)

## Run it yourself

You need Node.js 22.18 or newer. With no settings, the app runs on simulated data, so no hardware is required:

```sh
git clone https://github.com/OS-Jalal/frost-iot.git
cd frost-iot
npm ci
npm run build
npm run preview
```

Open the address it prints. The page starts in Persian; the **EN** button switches to English.

For development, `npm run dev` serves the Persian page. The English page is translated during the build.

## Features

- **3D twin.** Rotate the fridge, open its doors, show its parts, or switch to a thermal view colored by the cabin temperature.
- **Compressor estimate.** There is no sensor on the compressor. Frost infers when it runs from how the temperature rises and falls, then fits a sawtooth curve to find the cycle length.
- **Energy.** Read an active-power or energy-counter channel, or estimate usage from the compressor's running and idle power.
- **Honest about gaps.** Readings more than 3 minutes apart are never joined, and missing time is shown as missing instead of zero. Data older than 5 minutes is not presented as live.
- **Reports.** Hourly tables, events, CSV export and a printable report.

![Dashboard](docs/dashboard.jpg)

## Connect a device

Create `.env.local`, then build again:

```ini
VITE_DEVICE_ID=1
VITE_LATEST_URL=https://example.com/latest.php?id={id}
VITE_HISTORY_URL=https://example.com/history.php?id={id}&rows=50&in={input}
```

These values end up in the public JavaScript, so do not put a secret in them. The browser calls the API directly, so the API must allow your site through CORS.

**Latest reading.** Times are Tehran local time, and temperatures are in hundredths of a degree:

```json
{"clientID": "1", "time_date": "2026-12-20 14:42:59", "inputA": "2300", "inputC": "450", "delay": 10}
```

**History.** One request per column (`TiME_DATE`, `inputC`, …). Each string is one block, and its values line up with the times in the same block:

```json
{"TiME_DATE": ["H:2026-12-20 14:38:00,14:40:00"]}
{"inputC": ["400,430"]}
```

`inputC` is the cabin temperature by default. You can change the channel and scale in the app's settings.

## The bot

The bot checks the device every 5 minutes and reports temperature, sensor, device and API problems, with a reminder every 30 minutes for as long as they last. Every 20 minutes it sends a summary and a chart.

Commands: `/status` · `/live` · `/report` · `/graph` · `/health` · `/range` · `/start` · `/stop`

To install it you need PHP 8.1 or newer with `curl` and `gd`, cron, and an HTTPS site:

1. Upload `bot/private/` **outside** your web root and name it `frost-private`, for example `/home/USER/frost-private`.
2. Upload `bot/public/frost-hook.php` to your site. It looks for `frost-private` in its parent folders.
3. In `frost-private`, copy `config.example.php` to `config.php` and fill it in.
4. Register the webhook: `php /home/USER/frost-private/install.php`
5. Add a cron job: `*/5 * * * * php /home/USER/frost-private/cron.php`

Anyone who can message the bot can read the device's data and subscribe to alerts.

## Tests

```sh
npm test
php tests/bot.php
```

CI also builds the dashboard and tests the bot's chart. The bot tests replace the network, so they need no token.

## Credits

The interface uses the [Vazirmatn](https://github.com/rastikerdar/vazirmatn) font under the [SIL Open Font License](public/Vazirmatn-LICENSE.txt). Frost is released under the [Apache License 2.0](LICENSE).

For a smaller, dependency-free take on the same idea, see [FridgeGuard](https://github.com/OS-Jalal/fridgeguard).

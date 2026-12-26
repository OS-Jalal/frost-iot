# ❄️ Frost IoT

[![CI](https://github.com/OS-Jalal/frost-iot/actions/workflows/ci.yml/badge.svg)](https://github.com/OS-Jalal/frost-iot/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

**English** · [فارسی](README.fa.md)

Temperature monitoring for refrigerators and cold rooms: a 3D digital twin, alerts, Persian Excel reports and per-user device access. React and three.js in front, plain PHP and SQLite behind.

**[▶ Open the live demo](https://os-jalal.github.io/frost-iot/)** (made-up data). Use the buttons at the bottom to sign in:

| Account | Sees |
| --- | --- |
| Administrator | every device; manages users, devices and access |
| User 1 / User 2 | only their own devices |

![3D twin](docs/visual/Cabinet-home.png)

## Run it

Node.js 22.13+ and PHP 8.1+ with `curl`, `openssl`, `pdo_sqlite` and `gd`:

```sh
npm ci
cp server/config.example.php server/config.php   # fill in; never commit it
npm run build:web
php -S 127.0.0.1:8765 -t server/public
php server/tests/run.php
```

On Windows use `./server/dev.ps1 serve` and `./server/dev.ps1 test`.

## Documentation

The full guide is in Persian: [PDF](docs/Frost-Guide-fa.pdf). Server installation: [server/README-fa.md](server/README-fa.md).

The earlier static version is kept under the `v1.0` tag.

## License

[Apache License 2.0](LICENSE). The [Vazirmatn](https://github.com/rastikerdar/vazirmatn) font is under the SIL Open Font License.

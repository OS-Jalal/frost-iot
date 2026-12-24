<?php
declare(strict_types=1);
date_default_timezone_set("Asia/Tehran");
ini_set("display_errors", "0");
defined("FROST_CONFIG") || define("FROST_CONFIG", __DIR__ . "/config.php"); // tests use their own
defined("FROST_DATA_DIR") || define("FROST_DATA_DIR", __DIR__ . "/data");
function config($key)
{
    static $c = null;
    $c ??= require FROST_CONFIG;
    return $c[$key] ?? throw new Exception("config");
}
function site()
{
    return rtrim(config("site_url"), "/") . "/";
}
const KEYS = [
    "وضعیت" => "status",
    "خوانش لحظه‌ای" => "live",
    "گزارش ۲۰ دقیقه" => "report",
    "گراف" => "graph",
    "سلامت سیستم" => "health",
    "محدوده" => "range",
    "راهنما" => "help",
    "دریافت هشدارها" => "start",
    "قطع هشدارها" => "stop",
];
const LIMITS = "محدوده ۲ تا ۸ درجه\nبحرانی زیر منفی ۱ یا بالای ۱۱ درجه\nبررسی هر پنج دقیقه و یادآوری هر نیم ساعت";
function token(): string
{
    $t = trim(getenv("BALE_TOKEN") ?: config("bale_token"));
    if (!preg_match('/^\d+:[\w-]+$/D', $t)) {
        throw new Exception("token");
    }
    return $t;
}
function hookKey()
{
    return hash_hmac("sha256", "frost-bale-v1", token());
}
function hookURL()
{
    return site() . "frost-hook.php?k=" . hookKey();
}
if (!function_exists("httpCall")) {
    // tests replace the network
    function httpCall($url, $data = null, $limit = 9)
    {
        $h = curl_init($url);
        curl_setopt_array($h, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_TIMEOUT => $limit,
            CURLOPT_FAILONERROR => true,
            CURLOPT_FOLLOWLOCATION => false,
        ]);
        if ($data !== null) {
            curl_setopt($h, CURLOPT_POSTFIELDS, $data);
        }
        $body = curl_exec($h);
        if (!is_string($body) || curl_getinfo($h, CURLINFO_RESPONSE_CODE) !== 200) {
            throw new Exception("network");
        }
        return json_decode($body, true, 512, JSON_THROW_ON_ERROR);
    }
}
function bale($method, $data = [])
{
    $r = httpCall("https://tapi.bale.ai/bot" . token() . "/" . $method, $data, 18);
    if (empty($r["ok"])) {
        throw new Exception("Bale API");
    }
    return $r["result"];
}
function sendMsg($chat, $text, $image = null)
{
    if ($image !== null) {
        return bale("sendPhoto", [
            "chat_id" => $chat,
            "photo" => new CURLStringFile($image, "graph.png", "image/png"),
            "caption" => $text,
        ]);
    }
    $keyboard = array_chunk(array_map(fn($v) => ["text" => $v], array_keys(KEYS)), 2);
    return bale("sendMessage", [
        "chat_id" => $chat,
        "text" => $text,
        "reply_markup" => json_encode(
            ["keyboard" => $keyboard, "resize_keyboard" => true],
            JSON_UNESCAPED_UNICODE,
        ),
    ]);
}
function saveRows($rows)
{
    stateFile("samples", function (&$s) use ($rows) {
        foreach ($rows as $r) {
            $s[$r[0]] = $r;
        }
        ksort($s, SORT_NUMERIC);
        $s = array_slice($s, -6500, null, true);
    });
}
function records($t, $len)
{
    return stateFile(
        "samples",
        fn($s) => array_values(array_filter($s, fn($row) => $row[0] > $t - $len && $row[0] <= $t)),
    );
}
function runsAfter($start)
{
    return stateFile("runs", fn($s) => array_values(array_filter($s, fn($row) => $row[0] >= $start)));
}
function stateFile($key, $fn)
{
    if (!is_dir(FROST_DATA_DIR)) {
        mkdir(FROST_DATA_DIR, 0700, true);
    }
    $f = FROST_DATA_DIR . "/" . $key . ".json";
    $lock = fopen($f . ".lock", "c");
    if (!$lock || !flock($lock, LOCK_EX)) {
        throw new Exception("lock");
    }
    try {
        $s = is_file($f) ? json_decode(file_get_contents($f), true, 512, JSON_THROW_ON_ERROR) : [];
        $result = $fn($s);
        if (
            file_put_contents($f . ".new", json_encode($s, JSON_THROW_ON_ERROR)) === false ||
            !rename($f . ".new", $f)
        ) {
            throw new Exception("save");
        }
        return $result;
    } finally {
        fclose($lock);
    }
}
function degree($v)
{
    return is_numeric($v) && $v >= -5500 && $v < 8500 && (float) $v !== -153.0 ? (float) $v / 100 : null;
}
function source($key, $input = "")
{
    return httpCall(strtr(config($key), ["{id}" => rawurlencode(config("device_id")), "{input}" => $input]));
}
function latest()
{
    $d = source("latest_url");
    $t = strtotime($d["time_date"] ?? "");
    if ((string) ($d["clientID"] ?? "") !== (string) config("device_id") || !$t || $t > time() + 60) {
        throw new Exception("device");
    }
    return [$t, degree($d["inputA"] ?? null), degree($d["inputB"] ?? null), degree($d["inputC"] ?? null)];
}
function archive()
{
    $cols = [];
    $out = [];
    foreach (["TiME_DATE", "inputA", "inputB", "inputC"] as $k) {
        $v = source("history_url", $k);
        if (!is_array($v[$k] ?? null)) {
            throw new Exception("archive");
        }
        $cols[] = $v[$k];
    }
    foreach ($cols[0] as $i => $str) {
        if (!preg_match('/^H:(\d{4}-\d\d-\d\d) (.+)$/', $str, $m)) {
            continue;
        }
        $times = explode(",", $m[2]);
        $data = [];
        foreach ([1, 2, 3] as $j) {
            $data[$j] = explode(",", $cols[$j][$i] ?? "");
            if (count($cols[$j]) !== count($cols[0]) || count($data[$j]) !== count($times)) {
                continue 2;
            }
        }
        foreach ($times as $n => $h) {
            $t = strtotime($m[1] . " " . $h);
            if ($t && $t <= time() + 60) {
                $out[] = [$t, degree($data[1][$n]), degree($data[2][$n]), degree($data[3][$n])];
            }
        }
    }
    if (!$out) {
        throw new Exception("empty");
    }
    return $out;
}
function val($v)
{
    return $v === null ? "—" : number_format($v, 2) . "°C";
}
function clockT($t)
{
    return date("H:i", $t);
}
function durationT($s)
{
    return intdiv(max(0, $s), 3600) . " ساعت و " . intdiv(max(0, $s), 60) % 60 . " دقیقه";
}
function level($v)
{
    return $v === null
        ? "خطای خوانش"
        : ($v > 8 ? "بالا" : ($v < 2 ? "پایین" : "عادی")) . ($v > 11 || $v < -1 ? " · بحرانی" : "");
}
function gauge($v)
{
    if ($v === null) {
        return "";
    }
    $n = max(0, min(10, (int) round($v)));
    return "۰ " . str_repeat("─", $n) . "●" . str_repeat("─", 10 - $n) . " ۱۰°C";
}
function segments($rows)
{
    $on = null;
    for ($i = 1; $i < count($rows); $i++) {
        $a = $rows[$i - 1];
        $b = $rows[$i];
        $dt = $b[0] - $a[0];
        if ($a[3] === null || $b[3] === null || $dt > 180 || $dt <= 0) {
            $on = null;
            continue;
        }
        $diff = $b[3] - $a[3];
        $on = $diff <= -0.12 ? true : ($diff >= 0.05 ? false : $on);
        yield [$a, $b, $on];
    }
}
function energy($rows)
{
    $secs = $sum = 0;
    foreach (segments($rows) as [$a, $b, $on]) {
        if ($on === null) {
            continue;
        }
        $dt = $b[0] - $a[0];
        $secs += $dt;
        $sum += $dt * ($on ? 180 : 8);
    }
    return $secs
        ? "برق تخمینی " . round($sum / 3600000, 4) . " kWh · " . durationT($secs) . " پوشش"
        : "برق تخمینی در دسترس نیست";
}
function valuesFor($rows, $i)
{
    return array_values(array_filter(array_column($rows, $i), fn($x) => $x !== null));
}
function reportText($t)
{
    $rows = records($t, 1200);
    $bins = [];
    foreach ($rows as $r) {
        if ($r[3] !== null) {
            $bins[min(9, intdiv($t - $r[0], 120))] = 1;
        }
    }
    $cov = count($bins) * 10;
    $lines = [
        "گزارش ۲۰ دقیقه‌ای | " . clockT($t - 1200) . " تا " . clockT($t),
        count(valuesFor($rows, 3)) . " خوانش معتبر · پوشش {$cov}٪" . ($cov < 75 ? " · پوشش کم" : ""),
        "میانگین / کمینه / بیشینه",
    ];
    foreach ([1 => "A", 2 => "B", 3 => "C"] as $i => $k) {
        $a = valuesFor($rows, $i);
        $avg = $a ? array_sum($a) / count($a) : null;
        $lines[] = $k . "   " . ($a ? val($avg) . " / " . val(min($a)) . " / " . val(max($a)) : "بدون داده");
    }
    $lines[] = "کابین " . val($avg) . " · " . level($avg);
    $lines[] = energy($rows);
    $lines[] = "فرض توان کار و استراحت ۱۸۰ و ۸ وات";
    return implode("\n", $lines);
}
function chart($t)
{
    $rows = records($t, 10800);
    $v = valuesFor($rows, 3);
    sort($v);
    $im = imagecreatetruecolor(960, 480);
    imagefill($im, 0, 0, 0x0b192c);
    $lo = min(0, floor(min($v ?: [0])) - 1);
    $hi = max(10, ceil(max($v ?: [8])) + 1);
    $x = fn($n) => (int) round(55 + (870 * ($n - $t + 10800)) / 10800);
    $y = fn($n) => (int) round(422 - (342 * ($n - $lo)) / ($hi - $lo));
    $label = fn($a, $b, $c, $color = 0xc6def5) => imagestring($im, 5, $a, $b, $c, $color);
    $label(
        52,
        15,
        "FROST   /   " . config("device_id") . "       3H      " . date("Y-m-d H:i", $t) . " Tehran",
    );
    $label(52, 46, "Measured C", 0x4abaff);
    $label(215, 46, "Sawtooth fit", 0xffaf54);
    $label(420, 46, "Estimated cooling", 0x82aed2);
    $prev = null;
    $lows = [];
    $period = [];
    foreach (segments($rows) as [$a, $b, $on]) {
        if ($on) {
            imagefilledrectangle($im, $x($a[0]), 80, $x($b[0]), 422, 0x204470);
        }
        if ($prev === true && $on === false) {
            $gap = $a[0] - (end($lows) ?: 0);
            if ($gap >= 600 && $gap < 7200) {
                $period[] = $gap;
            }
            $lows[] = $a[0];
        }
        $prev = $on;
    }
    for ($i = 0; $i <= 5; $i++) {
        $z = $lo + ($i * ($hi - $lo)) / 5;
        imageline($im, 55, $y($z), 925, $y($z), 0x334965);
        $label(6, $y($z) - 8, (string) round($z, 1));
    }
    for ($i = 0; $i <= 6; $i++) {
        $at = $t - 10800 + 1800 * $i;
        $label($x($at) - 20, 440, clockT($at));
    }
    foreach ([2, 8] as $z) {
        imageline($im, 55, $y($z), 925, $y($z), 0x297363);
    }
    if ($period) {
        sort($period);
        $T = $period[intdiv(count($period), 2)];
        $low = $v[intdiv(count($v), 20)];
        $high = $v[count($v) - 1 - intdiv(count($v), 20)];
        $fit = function ($s) use ($T, $lows, $low, $high) {
            $p = (((($s - end($lows)) % $T) + $T) % $T) / $T;
            return $low + ($high - $low) * min($p / 0.9, (1 - $p) / 0.1);
        };
        foreach (segments($rows) as [$a, $b]) {
            for ($j = $a[0]; $j < $b[0]; $j += 10) {
                imageline($im, $x($j), $y($fit($j)), $x($j + 10), $y($fit($j + 10)), 0xffaa44);
            };
        }
    } else {
        $label(655, 46, "Insufficient cycles");
    }
    imagesetthickness($im, 3);
    foreach (segments($rows) as [$a, $b]) {
        imageline($im, $x($a[0]), $y($a[3]), $x($b[0]), $y($b[3]), 0x41caff);
    }
    if (!$v) {
        $label(390, 234, "No recent samples");
    }
    ob_start();
    imagepng($im);
    return ob_get_clean();
}
function statusText($now, $fresh)
{
    $row = stateFile("samples", fn($s) => end($s));
    if (!$row || ($fresh && $now - $row[0] >= 120)) {
        try {
            $row = latest();
            saveRows([$row]);
        } catch (Throwable) {
            return "خوانش تازه دریافت نشد.";
        }
    }
    [$t, $a, $b, $c] = $row;
    $start = strtotime("today");
    $rows = records($now, $now - $start + 1);
    $vs = valuesFor($rows, 3);
    $n = array_sum(array_column(runsAfter($start), 4));
    $since = $t;
    foreach (array_reverse($rows) as $p) {
        if ($since - $p[0] > 300 || level($p[3]) !== level($c)) {
            break;
        }
        $since = $p[0];
    }
    $intro = $now - $t > 300 ? "قطع ارسال داده · " . durationT($now - $t) . " پیش\nآخرین ثبت" : "دمای کابین";
    return implode("\n", [
        $intro . " " . val($c) . " · " . level($c),
        gauge($c),
        "مدت ثبت این وضعیت " . durationT($t - $since),
        "A " . val($a) . "   B " . val($b) . "   C " . val($c),
        "امروز " . count($vs) . " ثبت معتبر · $n هشدار",
        $vs ? "کمینه " . val(min($vs)) . " · بیشینه " . val(max($vs)) : "بدون داده امروز",
        energy($rows),
        "آخرین ثبت " . date("Y-m-d H:i:s", $t),
    ]);
}
function healthText($t)
{
    $r = runsAfter($t - 86400);
    if (!$r) {
        return "در انتظار اولین بررسی";
    }
    $n = count($r);
    $last = end($r);
    $counts = array_count_values(array_column($r, 2));
    $blocks = min(10, (int) round($n / 28.8));
    return implode("\n", [
        "پایش ۲۴ ساعت · $n از ۲۸۸ بررسی · " . round($n / 2.88, 1) . "٪",
        str_repeat("■", $blocks) . str_repeat("□", 10 - $blocks),
        "آخرین اجرا " . clockT($last[0]) . " · " . $last[1] . " ms",
        "موفق " .
        ($counts["ok"] ?? 0) .
        " · هشدار " .
        ($counts["warn"] ?? 0) .
        " · خطا " .
        ($counts["error"] ?? 0),
        "گزارش‌ها " . array_sum(array_column($r, 3)) . " · کندترین اجرا " . max(array_column($r, 1)) . " ms",
        site(),
    ]);
}
function graphCaption()
{
    return "سه ساعت اخیر | آبی دمای ثبت‌شده، نارنجی مدل دندان‌اره‌ای، سایه زمان تقریبی سرمایش\n" . site();
}
function command($id, $text)
{
    if (trim($text) === "/test") {
        stateFile("testqueue", function (&$q) use ($id) {
            $q[$id] = time();
        });
        return sendMsg(
            $id,
            "تست زمان‌بندی در اجرای بعدی کرون انجام می‌شود. هشدار نمونه روی داده واقعی اثری ندارد.",
        );
    }
    $now = time();
    $cmd = KEYS[$text] ?? ltrim(explode("@", explode(" ", $text)[0])[0], "/");
    $help = "فراست | پایش هوشمند یخچال";
    foreach (KEYS as $label => $k) {
        $help .= "\n/$k   $label";
    }
    if (in_array($cmd, ["start", "stop"], true)) {
        stateFile("users", function (&$u) use ($id, $cmd) {
            if ($cmd === "start") {
                $u[$id] = 1;
            } else {
                unset($u[$id]);
            }
        });
        return sendMsg(
            $id,
            $cmd === "start"
                ? "هشدارهای دما، حسگر، ارتباط و گزارش ۲۰ دقیقه‌ای فعال شدند.\n" . LIMITS . "\n" . $help
                : "ارسال خودکار متوقف شد.",
        );
    }
    if ($cmd === "graph") {
        return sendMsg($id, graphCaption(), chart($now));
    }
    $msg = match ($cmd) {
        "live", "status" => statusText($now, $cmd === "live"),
        "report" => reportText($now),
        "health" => healthText($now),
        "range" => LIMITS,
        default => $help,
    };
    return sendMsg($id, $msg);
}
function warnings(&$s, $now, $row, $broken, $dbError)
{
    $out = [];
    $check = function ($key, $bad, $title, $details, $value = null, $critical = false) use (
        &$s,
        &$out,
        $now,
    ) {
        $old = $s["open"][$key] ?? null;
        if (!$bad) {
            if ($old) {
                $out[] =
                    "رفع مشکل | " .
                    $title .
                    "\nمدت " .
                    durationT($now - $old["start"]) .
                    ($value !== null
                        ? " · بدترین " .
                            val($old["worst"]) .
                            "\nدمای فعلی " .
                            val($value) .
                            "\n" .
                            gauge($value)
                        : "");
                unset($s["open"][$key]);
            }
            return;
        }
        $o = $old ?? ["start" => $now, "last" => 0, "critical" => false, "worst" => $value];
        if ($value !== null && abs($value - 5) > abs($o["worst"] - 5)) {
            $o["worst"] = $value;
        }
        if (!$old || ($critical && !$o["critical"]) || $now - $o["last"] >= 1800) {
            $prefix = !$old ? "" : ($critical && !$o["critical"] ? "تشدید وضعیت | " : "ادامه دارد | ");
            $out[] =
                $prefix .
                $title .
                "\n" .
                $details .
                "\n" .
                clockT($now) .
                " · مدت " .
                durationT($now - $o["start"]) .
                ($value !== null ? " · بدترین " . val($o["worst"]) : "");
            $o["last"] = $now;
        }
        $o["critical"] = $critical;
        $s["open"][$key] = $o;
    };
    $check("db", $dbError, "خطای پایگاه داده", "فضای دیسک و دسترسی فایل بررسی شود.");
    $s["fail"] = $broken ? ($s["fail"] ?? 0) + 1 : 0;
    $check("api", $s["fail"] >= 2, "اختلال ارتباط با API دما", "دو درخواست متوالی ناموفق بود.");
    if (!$row) {
        return $out;
    }
    $t = $row[0];
    $c = $row[3];
    $stale = $now - $t > 300 || $t === ($s["t"] ?? 0);
    $s["t"] = $t;
    $check(
        "device",
        $stale,
        "توقف ارسال دستگاه",
        "آخرین ثبت " . date("Y-m-d H:i:s", $t) . "\nبرق و شبکه ماژول بررسی شود.",
    );
    if ($stale) {
        return $out;
    }
    foreach ([1 => "A", 2 => "B", 3 => "C"] as $i => $k) {
        $v = $row[$i];
        $check("fault$k", $v === null, "خطای حسگر $k", "خوانش نامعتبر است. سیم و اتصال بررسی شود.");
        $seq = array_slice([...$s["seq"][$k] ?? [], $v], -4);
        $s["seq"][$k] = $seq;
        if ($v !== null) {
            $check(
                "stuck$k",
                count($seq) === 4 && count(array_unique($seq)) === 1,
                "ثبات غیرعادی حسگر $k",
                "چهار خوانش یکسان " . val($v) . " · اتصال بررسی شود.",
            );
        }
    }
    if ($c !== null) {
        foreach (
            [
                ["high", $c - 8, "دمای بالا", "درب و کمپرسور بررسی شود."],
                ["low", 2 - $c, "دمای پایین", "ترموستات و احتمال یخ‌زدگی بررسی شود."],
            ]
            as [$k, $delta, $title, $tip]
        ) {
            $check(
                $k,
                $delta > 0,
                $title,
                val($c) .
                    " · " .
                    level($c) .
                    "\nانحراف " .
                    round($delta, 2) .
                    " درجه از محدوده ۲ تا ۸\n" .
                    gauge($c) .
                    "\n" .
                    $tip,
                $c,
                $delta > 3,
            );
        };
    }
    return $out;
}
function tick()
{
    if (!is_dir(FROST_DATA_DIR)) {
        mkdir(FROST_DATA_DIR, 0700, true);
    }
    $lock = fopen(FROST_DATA_DIR . "/job.lock", "c");
    if (!flock($lock, LOCK_EX | LOCK_NB)) {
        return;
    }
    $begin = microtime(true);
    $now = time();
    $slot = intdiv($now, 300) * 300;
    if (stateFile("health", fn($s) => ($s["slot"] ?? 0) === $slot)) {
        return;
    }
    $bad = false;
    $err = false;
    $row = null;
    $batch = [];
    try {
        $row = latest();
    } catch (Throwable) {
    }
    try {
        $batch = archive();
    } catch (Throwable) {
        $bad = true;
    }
    try {
        if ($row) {
            $batch[] = $row;
        }
        saveRows($batch);
    } catch (Throwable) {
        $err = true;
    }
    $alerts = stateFile("health", function (&$s) use ($slot, $now, $row, $err) {
        $s["slot"] = $slot;
        return warnings($s, $now, $row, !$row, $err);
    });
    $msgs = array_map(fn($v) => [$v, null], $alerts);
    $rep = 0;
    if (in_array(date("i", $slot), ["10", "30", "50"], true) && !$err) {
        try {
            $msgs[] = [reportText($slot), null];
            $msgs[] = [graphCaption(), chart($slot)];
            $rep = 1;
        } catch (Throwable) {
            $bad = true;
        }
    }
    foreach (stateFile("users", fn($u) => array_keys($u)) as $id) {
        foreach ($msgs as [$text, $img]) {
            try {
                sendMsg($id, $text, $img);
            } catch (Throwable) {
                $bad = true;
            };
        };
    }
    $tests = stateFile("testqueue", function (&$q) {
        $x = $q;
        $q = [];
        return $x;
    });
    foreach ($tests as $id => $at) {
        if ($now - $at < 1200) {
            $fake = [];
            $test = warnings($fake, $now, [$now, 1, 1, 9.5], false, false);
            try {
                sendMsg($id, "آزمون کرون | هشدار شبیه‌سازی‌شده، دمای واقعی نیست\n" . $test[0]);
                sendMsg($id, "آزمون کرون | داده واقعی\n" . reportText($slot));
                sendMsg($id, graphCaption(), chart($slot));
            } catch (Throwable) {
                $bad = true;
            }
        }
    }
    $entry = [
        $slot,
        round((microtime(true) - $begin) * 1000),
        $bad || !$row ? "error" : ($alerts ? "warn" : "ok"),
        $rep,
        count($alerts),
        PHP_SAPI,
    ];
    stateFile("runs", function (&$s) use ($entry, $slot) {
        $s[$slot] = $entry;
        $s = array_slice($s, -600, null, true);
    });
}

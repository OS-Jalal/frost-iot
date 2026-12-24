<?php
ini_set("display_errors", "0");
header("Cache-Control: no-store");
try {
    $folder = __DIR__;
    for ($i = 0; $i < 6; $i++) {
        if (is_file($folder . "/frost-private/lib.php")) {
            break;
        }
        $folder = dirname($folder);
    }
    require $folder . "/frost-private/lib.php";
    if (!hash_equals(hookKey(), $_GET["k"] ?? "")) {
        http_response_code(404);
        exit();
    }
    if ($_SERVER["REQUEST_METHOD"] === "GET") {
        header("Content-Type: application/json");
        if (isset($_GET["health"])) {
            $runs = runsAfter(time() - 3600);
            $row = stateFile("samples", fn($s) => end($s));
            echo json_encode([
                "frost" => "ok",
                "php" => PHP_VERSION,
                "extensions" => array_map("extension_loaded", ["curl", "gd"]),
                "runs" => $runs,
                "sample" => $row[0] ?? null,
                "users" => stateFile("users", fn($u) => count($u)),
            ]);
        } else {
            echo '{"frost":"ok"}';
        }
        exit();
    }
    if ($_SERVER["REQUEST_METHOD"] !== "POST") {
        http_response_code(405);
        exit();
    }
    $u = json_decode(file_get_contents("php://input"), true);
    $m = $u["message"] ?? [];
    $chat = $m["chat"] ?? [];
    if (isset($u["update_id"], $chat["id"]) && ($chat["type"] ?? "private") === "private") {
        $key = (string) $u["update_id"];
        $process = stateFile("updates", function (&$s) use ($key) {
            if (in_array($key, $s, true)) {
                return false;
            }
            $s = array_slice([...$s, $key], -500);
            return true;
        });
        if ($process) {
            try {
                command($chat["id"], trim($m["text"] ?? ""));
            } catch (Throwable) {
                stateFile("updates", function (&$s) use ($key) {
                    $s = array_values(array_diff($s, [$key]));
                });
                throw new Exception("retry");
            };
        }
    }
    echo "OK";
} catch (Throwable) {
    http_response_code(503);
}

<?php
if (PHP_SAPI !== "cli") {
    http_response_code(404);
    exit();
}
require __DIR__ . "/lib.php";
try {
    token();
    tick();
} catch (Throwable) {
    fwrite(STDERR, "Frost check failed. Verify configuration.\n");
    exit(1);
}

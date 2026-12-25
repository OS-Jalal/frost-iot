<?php
declare(strict_types=1);
date_default_timezone_set('Asia/Tehran');
spl_autoload_register(function (string $class): void {
    if (str_starts_with($class, 'Frost\\')) {
        $file = __DIR__ . '/' . substr($class, 6) . '.php';
        if (is_file($file)) require $file;
    }
});

/** Truncates to whole UTF-8 characters without requiring mbstring. */
function utf8_cut(string $text, int $chars): string
{
    return preg_match('/^.{0,' . $chars . '}/us', $text, $m) ? $m[0] : '';
}

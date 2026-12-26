<?php
declare(strict_types=1);
// Minimal test runner: every *_test.php file registers cases with test().
require __DIR__ . '/../app/bootstrap.php';

$tests = [];
function test(string $name, callable $fn): void { global $tests; $tests[$name] = $fn; }
function same(mixed $expected, mixed $actual, string $what = ''): void {
    if ($expected !== $actual) throw new RuntimeException(trim("$what expected " . var_export($expected, true) . ' got ' . var_export($actual, true)));
}
function near(float $expected, ?float $actual, float $eps = 1e-6): void {
    if ($actual === null || abs($expected - $actual) > $eps) throw new RuntimeException("expected $expected got " . var_export($actual, true));
}
function throws(callable $fn): void {
    try { $fn(); } catch (Throwable) { return; }
    throw new RuntimeException('expected an exception');
}

foreach (glob(__DIR__ . '/*_test.php') as $file) require $file;
$failed = 0;
foreach ($tests as $name => $fn) {
    try { $fn(); }
    catch (Throwable $e) { $failed++; echo "FAIL $name: {$e->getMessage()} ({$e->getFile()}:{$e->getLine()})\n"; }
}
echo count($tests) - $failed, ' passed, ', $failed, " failed\n";
exit($failed ? 1 : 0);

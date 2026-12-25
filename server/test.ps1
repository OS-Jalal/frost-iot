# Runs the test suite. Loads the needed extensions even without a php.ini.
$php = (Get-Command php).Source
$ext = Join-Path (Split-Path $php) 'ext'
$cnf = Join-Path (Split-Path $php) 'extras/ssl/openssl.cnf'
if ((Test-Path $cnf) -and -not $env:OPENSSL_CONF) { $env:OPENSSL_CONF = $cnf }
& $php -d extension_dir=$ext -d extension=openssl -d extension=pdo_sqlite -d extension=curl -d extension=gd "$PSScriptRoot/tests/run.php"
exit $LASTEXITCODE

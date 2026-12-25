# Runs the test suite. Loads the needed extensions even without a php.ini.
$php = (Get-Command php).Source
$ext = Join-Path (Split-Path $php) 'ext'
& $php -d extension_dir=$ext -d extension=pdo_sqlite -d extension=curl -d extension=gd "$PSScriptRoot/tests/run.php"
exit $LASTEXITCODE

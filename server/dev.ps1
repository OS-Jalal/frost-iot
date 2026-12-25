# Local development: ./server/dev.ps1 serve | cron | user <name> <role> | test
param([string]$Command = 'serve', [string]$Name, [string]$Role)
$php = (Get-Command php).Source
$flags = '-d', "extension_dir=$(Join-Path (Split-Path $php) 'ext')", '-d', 'extension=pdo_sqlite', '-d', 'extension=curl', '-d', 'extension=gd', '-d', 'extension=openssl'
$cnf = Join-Path (Split-Path $php) 'extras/ssl/openssl.cnf'
if ((Test-Path $cnf) -and -not $env:OPENSSL_CONF) { $env:OPENSSL_CONF = $cnf }
switch ($Command) {
  'serve' { & $php @flags -S 127.0.0.1:8765 -t "$PSScriptRoot/public" }
  'cron'  { & $php @flags "$PSScriptRoot/bin/cron.php" }
  'user'  { & $php @flags "$PSScriptRoot/bin/user.php" $Name $Role }
  'test'  { & $php @flags "$PSScriptRoot/tests/run.php" }
  default { throw "Unknown command: $Command" }
}
exit $LASTEXITCODE

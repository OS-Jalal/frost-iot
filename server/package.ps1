# Builds the two upload archives in outputs/frost-v2: Web.zip (site root) and Private.zip (outside public_html).
param([string]$SiteUrl = 'https://frost.aliasgharjalalieh.ir/')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$out = Join-Path $root 'outputs/frost-v2'
$stage = Join-Path $out 'stage'

Push-Location $root
try { npm run build:web; if ($LASTEXITCODE) { throw 'Frontend build failed' } } finally { Pop-Location }

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
$private = New-Item -ItemType Directory -Force "$stage/private/frost-v2-private"
$web = New-Item -ItemType Directory -Force "$stage/web"
Copy-Item "$PSScriptRoot/public/*" $web -Recurse
Copy-Item "$PSScriptRoot/app", "$PSScriptRoot/bin" $private -Recurse
# Defence in depth in case the folder ends up inside the web root.
Set-Content "$private/.htaccess" 'Require all denied'

function New-Secret([int]$Bytes) { [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes($Bytes)).ToLower() }
$config = Get-Content "$PSScriptRoot/config.example.php" -Raw
$config = $config.Replace("'https://example.com'", "'$SiteUrl'")
$config = $config -replace "'setup_key'\s*=>\s*''", "'setup_key'  => '$(New-Secret 16)'"
$config = $config -replace "'bot_code'\s*=>\s*''", "'bot_code'   => '$(New-Secret 4)'"
Set-Content "$private/config.php" $config -NoNewline

Compress-Archive "$stage/web/*" "$out/Web.zip"
Compress-Archive "$stage/private/*" "$out/Private.zip"
Copy-Item "$PSScriptRoot/README-fa.md" "$out/README-fa.md"
Remove-Item $stage -Recurse -Force
Get-ChildItem $out | Select-Object Name, Length

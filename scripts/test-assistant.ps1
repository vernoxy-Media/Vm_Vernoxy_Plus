# Browser test of Pulse Assistant, on the TEST database (.env.test). Starts its own API and web, and stops them afterwards.
# Usage (from the repo root):  powershell -ExecutionPolicy Bypass -File scripts\test-assistant.ps1 [-Watch] [-Only "phone"]
# -Watch opens a visible, slowed-down browser with captions.
# -All asks about 150 questions in four visible Chrome windows, with the real AI (keys from .env). Result: logs\assistant\all-questions.md
param([switch]$Watch, [switch]$All, [string]$Only = '.', [int]$ApiPort = 3130, [int]$WebPort = 5195)

$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path (Join-Path $root '.env.test'))) { Write-Host '.env.test not found in the repo root.' -ForegroundColor Red; exit 1 }
foreach ($port in $ApiPort, $WebPort) {
  if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { Write-Host "Port $port is in use." -ForegroundColor Red; exit 1 }
}

$logs = Join-Path $root 'logs\assistant'
New-Item -ItemType Directory -Force $logs | Out-Null
$env:DOTENV_CONFIG_PATH = Join-Path $root '.env.test'
$env:PORT = "$ApiPort"
$env:VITE_API_URL = "http://127.0.0.1:$ApiPort"
$env:PLAYWRIGHT_BASE_URL = "http://localhost:$WebPort"
$env:STORAGE_DRIVER = 'local'
$env:SMTP_HOST = '127.0.0.1'; $env:SMTP_PORT = '2599'; $env:SMTP_USER = ' '
if ($Watch) { $env:PW_SLOW_MO = '600' }
$spec = 'e2e/assistant.spec.ts'
if ($All) {
  $spec = 'e2e/assistant-all.spec.ts'
  $env:ASSISTANT_ALL = '1'; $env:PW_CHANNEL = 'chrome'
  foreach ($line in Get-Content (Join-Path $root '.env')) {
    if ($line -match '^(CLOUDFLARE_ACCOUNT_ID|CLOUDFLARE_AI_TOKEN|GROQ_API_KEY)=(.+)$') { Set-Item "env:$($Matches[1])" $Matches[2].Trim() }
  }
}

function Wait-Port([int]$Port, $Process, [string]$Name) {
  $deadline = (Get-Date).AddMinutes(3)
  while ((Get-Date) -lt $deadline) {
    if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) { return }
    if ($Process.HasExited) { throw "$Name stopped while starting. See $logs" }
    Start-Sleep -Milliseconds 500
  }
  throw "$Name did not start. See $logs"
}

$started = @(); $code = 1
try {
  $web = Start-Process cmd.exe -ArgumentList '/c', "pnpm exec vite --port $WebPort --strictPort" -WorkingDirectory (Join-Path $root 'apps\web') -WindowStyle Hidden -PassThru -RedirectStandardOutput "$logs\web.log" -RedirectStandardError "$logs\web.err.log"
  $started += $web
  Push-Location (Join-Path $root 'apps\api')
  try { pnpm exec nest build; if ($LASTEXITCODE -ne 0) { throw 'The API did not build.' } } finally { Pop-Location }
  $api = Start-Process node.exe -ArgumentList 'dist/main.js' -WorkingDirectory (Join-Path $root 'apps\api') -WindowStyle Hidden -PassThru -RedirectStandardOutput "$logs\api.log" -RedirectStandardError "$logs\api.err.log"
  $started += $api
  Wait-Port $ApiPort $api 'API'
  Wait-Port $WebPort $web 'Web'
  Push-Location (Join-Path $root 'apps\web')
  try {
    $extra = @(); if ($Watch -or $All) { $extra += '--headed' }
    pnpm exec playwright test $spec --grep $Only @extra
    $code = $LASTEXITCODE
  } finally { Pop-Location }
} catch {
  Write-Host $_ -ForegroundColor Red
} finally {
  foreach ($p in $started) { if (-not $p.HasExited) { taskkill /PID $p.Id /T /F | Out-Null } }
}
exit $code

# Browser test of the office network rule, on the TEST database (.env.test). Starts its own API and web, and stops them afterwards.
# Usage (from the repo root):  powershell -ExecutionPolicy Bypass -File scripts\test-network-access.ps1 [-Watch] [-Only "Admin at home"]
# -Watch opens a visible, slowed-down browser with captions.
param([switch]$Watch, [string]$Only = '.', [int]$ApiPort = 3120, [int]$WebPort = 5190)

$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path (Join-Path $root '.env.test'))) { Write-Host '.env.test not found in the repo root.' -ForegroundColor Red; exit 1 }
foreach ($port in $ApiPort, $WebPort) {
  if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { Write-Host "Port $port is in use." -ForegroundColor Red; exit 1 }
}

$logs = Join-Path $root 'logs\network-access'
New-Item -ItemType Directory -Force $logs | Out-Null
$env:DOTENV_CONFIG_PATH = Join-Path $root '.env.test'
$env:PORT = "$ApiPort"
$env:VITE_API_URL = "http://127.0.0.1:$ApiPort"
$env:PLAYWRIGHT_BASE_URL = "http://localhost:$WebPort"
$env:STORAGE_DRIVER = 'local'
# The test is the mail server, and plays the web app's host with this secret (see apps/web/e2e/network-access.spec.ts)
$env:SMTP_HOST = '127.0.0.1'; $env:SMTP_PORT = '2599'; $env:SMTP_USER = ' '
$env:WEB_PROXY_SECRET = 'browser-test-proxy-secret-0123456789-abcdef'
if ($Watch) { $env:PW_SLOW_MO = '600' }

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
    $extra = @(); if ($Watch) { $extra += '--headed' }
    pnpm exec playwright test e2e/network-access.spec.ts --grep $Only @extra
    $code = $LASTEXITCODE
  } finally { Pop-Location }
} catch {
  Write-Host $_ -ForegroundColor Red
} finally {
  foreach ($p in $started) { if (-not $p.HasExited) { taskkill /PID $p.Id /T /F | Out-Null } }
}
exit $code

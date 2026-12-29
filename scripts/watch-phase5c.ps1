# Runs a browser test in a visible, slowed-down Chromium window. Default: Phase 5C (automation rules).
# Usage (from repo root):  powershell -ExecutionPolicy Bypass -File scripts\watch-phase5c.ps1 [-SlowMo 700] [-Spec messenger-quick-task] [-Only "Quick task"]
# Starts its own API (3100) and web (5180) against the TEST database (.env.test) and stops them afterwards.
param([ValidateRange(1, 5000)][int]$SlowMo = 700, [ValidatePattern('^[\w-]+$')][string]$Spec = 'jira-phase5c', [string]$Only = '.')

$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $root '.env.test'
if (-not (Test-Path $envFile)) { Write-Host '.env.test not found in repo root.' -ForegroundColor Red; exit 1 }

foreach ($port in 3100, 5180) {
  if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
    Write-Host "Port $port is in use. Stop the running dev server first, then try again." -ForegroundColor Red
    exit 1
  }
}

$logs = Join-Path $root 'logs\phase-5c\watch'
New-Item -ItemType Directory -Force $logs | Out-Null

# The API reads this file instead of .env (see apps/api/src/core/config/env.config.ts)
$env:DOTENV_CONFIG_PATH = '.env.test'
$env:PORT = '3100'
$env:VITE_API_URL = 'http://127.0.0.1:3100'
$env:PLAYWRIGHT_BASE_URL = 'http://localhost:5180'
$env:PW_SLOW_MO = "$SlowMo"
# Test files stay on this computer, never in the shared Cloudinary account.
$env:STORAGE_DRIVER = 'local'

function Wait-Port([int]$Port, $Process, [string]$Name) {
  $deadline = (Get-Date).AddMinutes(4)
  while ((Get-Date) -lt $deadline) {
    if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) { return }
    if ($Process.HasExited) { throw "$Name stopped while starting. See $logs" }
    Start-Sleep -Seconds 1
  }
  throw "$Name did not start within 4 minutes. See $logs"
}

$started = @()
$code = 1
try {
  Write-Host 'Starting API and web on the TEST database...' -ForegroundColor Cyan
  $api = Start-Process cmd.exe -ArgumentList '/c', 'pnpm exec nest start' -WorkingDirectory (Join-Path $root 'apps\api') -WindowStyle Hidden -PassThru -RedirectStandardOutput "$logs\api.log" -RedirectStandardError "$logs\api.err.log"
  $started += $api
  $web = Start-Process cmd.exe -ArgumentList '/c', 'pnpm exec vite --port 5180 --strictPort' -WorkingDirectory (Join-Path $root 'apps\web') -WindowStyle Hidden -PassThru -RedirectStandardOutput "$logs\web.log" -RedirectStandardError "$logs\web.err.log"
  $started += $web
  Wait-Port 3100 $api 'API'
  Wait-Port 5180 $web 'Web'

  Write-Host 'Opening the browser. Please do not click inside it while the test runs.' -ForegroundColor Green
  Push-Location (Join-Path $root 'apps\web')
  try {
    pnpm exec playwright test "e2e/$Spec.spec.ts" --headed --grep $Only
    $code = $LASTEXITCODE
  } finally { Pop-Location }
} catch {
  Write-Host $_ -ForegroundColor Red
} finally {
  foreach ($p in $started) { if (-not $p.HasExited) { taskkill /PID $p.Id /T /F | Out-Null } }
}
if ($code -eq 0) { Write-Host 'PASSED' -ForegroundColor Green } else { Write-Host 'FAILED' -ForegroundColor Red }
exit $code

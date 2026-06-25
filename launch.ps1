$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$GraphFile = Join-Path $ProjectDir ".understand-anything\knowledge-graph.json"

if (-not (Test-Path $GraphFile)) {
    Write-Host "[Error] knowledge-graph.json not found. Run /understand first." -ForegroundColor Red
    exit 1
}

$env:GRAPH_DIR = $ProjectDir

# Auto-discover dashboard directory (works for any user/version)
$ua = Join-Path $env:USERPROFILE ".claude\plugins\cache\Egonex-AI-Understand-Anything\understand-anything"
$dd = Get-ChildItem $ua -Directory -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending |
    ForEach-Object { Join-Path $_.FullName "packages\dashboard" } |
    Where-Object { Test-Path $_ } |
    Select-Object -First 1

if (-not $dd) {
    Write-Host "[Error] Dashboard not found. Ensure Understand Anything plugin is installed." -ForegroundColor Red
    exit 1
}

Set-Location $dd

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) "vite-dash.log"
Start-Process cmd "/c cd /d `"$dd`" && npx vite --host 127.0.0.1 > `"$tmp`" 2>&1" -WindowStyle Hidden

$url = $null
Write-Host "Starting dashboard..." -ForegroundColor Cyan
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-Path $tmp) {
        $c = Get-Content $tmp -Raw -ErrorAction SilentlyContinue
        if ($c -match '(https?://127\.0\.0\.1:\d+/\?token=\w+)') { $url = $matches[1]; break }
    }
}
Remove-Item $tmp -ErrorAction SilentlyContinue

if ($url) {
    Write-Host "`n  Dashboard is running!" -ForegroundColor Green
    Write-Host "  URL: $url`n" -ForegroundColor Yellow
    Start-Process $url
} else {
    Write-Host "Could not detect token. Check if vite is installed." -ForegroundColor Red
}

Write-Host "Press Ctrl+C to exit..." -ForegroundColor Gray
while ($true) { Start-Sleep 1 }

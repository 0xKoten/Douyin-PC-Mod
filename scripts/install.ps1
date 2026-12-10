param(
    [string]$DouyinRoot = "C:\Program Files (x86)\ByteDance\douyin",
    [switch]$DryRun,
    [switch]$NoRestartPrompt
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BootstrapPath = Join-Path $ProjectRoot "plugin\bootstrap.js"

if (-not (Test-Path $BootstrapPath)) {
    Write-Error "找不到插件入口檔案：$BootstrapPath"
    exit 1
}

# Self-elevate when modifying Program Files (skipped in DryRun)
if (-not $DryRun) {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($id)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        Write-Host "需要系統管理員權限以寫入抖音安裝目錄，正在請求 UAC 授權..." -ForegroundColor Yellow
        $argList = @(
            "-NoProfile",
            "-ExecutionPolicy", "Bypass",
            "-File", "`"$PSCommandPath`"",
            "-DouyinRoot", "`"$DouyinRoot`""
        )
        if ($NoRestartPrompt) { $argList += "-NoRestartPrompt" }
        Start-Process powershell.exe -Verb RunAs -ArgumentList $argList
        exit 0
    }
}

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  抖音 PC 增強插件 (DouyinMod) 安裝程式" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

if (-not (Test-Path $DouyinRoot)) {
    Write-Error "找不到抖音安裝目錄：$DouyinRoot"
    exit 1
}

# Detect active version from launcher_config.json
$VersionDir = $null
$LauncherCfgPath = Join-Path $DouyinRoot "launcher_config.json"
if (Test-Path $LauncherCfgPath) {
    try {
        $cfg = Get-Content $LauncherCfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($cfg.cur_path) {
            $cand = Join-Path $DouyinRoot $cfg.cur_path
            if (Test-Path (Join-Path $cand "resources\app.asar.unpacked\preload.js")) {
                $VersionDir = $cand
            }
        }
    } catch {
        Write-Warning "讀取 launcher_config.json 失敗，改以自動掃描版本目錄。"
    }
}

if (-not $VersionDir) {
    $dirs = Get-ChildItem $DouyinRoot -Directory | Sort-Object LastWriteTime -Descending
    foreach ($d in $dirs) {
        if (Test-Path (Join-Path $d.FullName "resources\app.asar.unpacked\preload.js")) {
            $VersionDir = $d.FullName
            break
        }
    }
}

if (-not $VersionDir) {
    Write-Error "在 $DouyinRoot 中找不到 resources\app.asar.unpacked\preload.js"
    exit 1
}

$PreloadPath = Join-Path $VersionDir "resources\app.asar.unpacked\preload.js"
$PreloadBak  = "$PreloadPath.douyinmod.bak"
$Md5Path     = Join-Path $VersionDir "md5.json"
$Md5Bak      = "$Md5Path.douyinmod.bak"

Write-Host "偵測到抖音版本目錄：$VersionDir" -ForegroundColor Green
Write-Host "目標 preload.js ：$PreloadPath"
Write-Host "插件載入位置    ：$BootstrapPath"

$StartMarker = "/* === DOUYIN_PC_MOD_START === */"
$EndMarker   = "/* === DOUYIN_PC_MOD_END === */"
$EscapedBootstrap = $BootstrapPath.Replace("\", "\\")
$HookBlock = @"

$StartMarker
try { require("$EscapedBootstrap"); } catch (e) { console.error("[DouyinMod] Bootstrap error:", e); }
$EndMarker
"@

$origContent = [System.IO.File]::ReadAllText($PreloadPath, [System.Text.UTF8Encoding]::new($false))
# Remove any existing hook block cleanly (idempotent)
$pattern = "(?s)\r?\n?/\* === DOUYIN_PC_MOD_START === \*/.*?/\* === DOUYIN_PC_MOD_END === \*/\r?\n?"
$cleanContent = [System.Text.RegularExpressions.Regex]::Replace($origContent, $pattern, "")
$newContent = $cleanContent.TrimEnd() + $HookBlock

if ($DryRun) {
    Write-Host "`n[DRY-RUN] 檢查通過！未修改任何檔案。" -ForegroundColor Yellow
    Write-Host "[DRY-RUN] 原始 preload.js 長度：$($origContent.Length) 字元 -> 預計修改後：$($newContent.Length) 字元"
    Write-Host "[DRY-RUN] md5.json 存在：$(Test-Path $Md5Path)"
    exit 0
}

# Backup true originals (only if backup doesn't already exist)
if (-not (Test-Path $PreloadBak)) {
    Copy-Item -Path $PreloadPath -Destination $PreloadBak -Force
    Write-Host "已備份原始 preload.js -> $PreloadBak" -ForegroundColor DarkGray
}
if ((Test-Path $Md5Path) -and (-not (Test-Path $Md5Bak))) {
    Copy-Item -Path $Md5Path -Destination $Md5Bak -Force
    Write-Host "已備份原始 md5.json   -> $Md5Bak" -ForegroundColor DarkGray
}

# Write patched preload.js (UTF-8 without BOM)
[System.IO.File]::WriteAllText($PreloadPath, $newContent, [System.Text.UTF8Encoding]::new($false))
Write-Host "已成功寫入插件載入掛鉤至 preload.js" -ForegroundColor Green

# Update md5.json so Douyin integrity check matches
if (Test-Path $Md5Path) {
    $newHash = (Get-FileHash -Path $PreloadPath -Algorithm MD5).Hash.ToLowerInvariant()
    $md5Raw = [System.IO.File]::ReadAllText($Md5Path, [System.Text.UTF8Encoding]::new($false))
    $md5KeyRegex = '("resources\\\\app\.asar\.unpacked\\\\preload\.js"\s*:\s*")([a-fA-F0-9]{32})(")'
    if ($md5Raw -match $md5KeyRegex) {
        $md5Updated = [System.Text.RegularExpressions.Regex]::Replace($md5Raw, $md5KeyRegex, "`${1}$newHash`${3}")
        [System.IO.File]::WriteAllText($Md5Path, $md5Updated, [System.Text.UTF8Encoding]::new($false))
        Write-Host "已同步更新 md5.json 校驗碼：$newHash" -ForegroundColor Green
    } else {
        Write-Warning "md5.json 中未找到 preload.js 鍵值，略過校驗碼更新。"
    }
}

# Pre-configure integrated DouyinRouteOptimizer path & language
$DroCfgPath = Join-Path $ProjectRoot "tools\DouyinRouteOptimizer\Data\config.json"
if (Test-Path $DroCfgPath) {
    try {
        $droCfg = Get-Content $DroCfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if (-not $droCfg.Language) { $droCfg.Language = "zh-TW" }
        if (-not $droCfg.DouyinPath) { $droCfg.DouyinPath = Join-Path $DouyinRoot "douyin.exe" }
        $droJson = $droCfg | ConvertTo-Json -Depth 4
        [System.IO.File]::WriteAllText($DroCfgPath, $droJson, [System.Text.UTF8Encoding]::new($false))
        Write-Host "已自動綁定整合工具 DouyinRouteOptimizer 路徑設定。" -ForegroundColor Green
    } catch {}
}

Write-Host "`n✅ 安裝完成！" -ForegroundColor Green
Write-Host "開啟抖音後，右上角會出現「MOD」圓鈕（或按 Alt+M 開啟插件設定面板）。" -ForegroundColor Cyan

if (-not $NoRestartPrompt) {
    $running = Get-Process -Name "douyin" -ErrorAction SilentlyContinue
    if ($running) {
        $ans = Read-Host "`n偵測到抖音正在執行中，是否立即重新啟動抖音以載入插件？(Y/N)"
        if ($ans -match "^[Yy]") {
            Write-Host "正在重新啟動抖音..." -ForegroundColor Yellow
            Get-Process -Name "douyin","douyin_tray" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
            Start-Sleep -Seconds 2
            Start-Process (Join-Path $DouyinRoot "douyin.exe")
            Write-Host "抖音已重新啟動！" -ForegroundColor Green
        }
    }
    Write-Host "`n按任意鍵關閉視窗..."
    $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
}

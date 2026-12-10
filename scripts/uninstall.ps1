param(
    [string]$DouyinRoot = "C:\Program Files (x86)\ByteDance\douyin",
    [switch]$NoPause
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$id = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($id)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host "需要系統管理員權限以還原抖音檔案，正在請求 UAC 授權..." -ForegroundColor Yellow
    $argList = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$PSCommandPath`"", "-DouyinRoot", "`"$DouyinRoot`"")
    if ($NoPause) { $argList += "-NoPause" }
    Start-Process powershell.exe -Verb RunAs -ArgumentList $argList
    exit 0
}

Write-Host "==========================================" -ForegroundColor Yellow
Write-Host "  抖音 PC 增強插件 (DouyinMod) 卸載還原" -ForegroundColor Yellow
Write-Host "==========================================" -ForegroundColor Yellow

$restored = 0
$dirs = Get-ChildItem $DouyinRoot -Directory -ErrorAction SilentlyContinue
foreach ($d in $dirs) {
    $PreloadPath = Join-Path $d.FullName "resources\app.asar.unpacked\preload.js"
    $PreloadBak  = "$PreloadPath.douyinmod.bak"
    $Md5Path     = Join-Path $d.FullName "md5.json"
    $Md5Bak      = "$Md5Path.douyinmod.bak"

    if (Test-Path $PreloadBak) {
        Copy-Item -Path $PreloadBak -Destination $PreloadPath -Force
        Remove-Item -Path $PreloadBak -Force
        Write-Host "已還原：$PreloadPath" -ForegroundColor Green
        $restored++
    } elseif (Test-Path $PreloadPath) {
        $raw = [System.IO.File]::ReadAllText($PreloadPath, [System.Text.UTF8Encoding]::new($false))
        $pattern = "(?s)\r?\n?/\* === DOUYIN_PC_MOD_START === \*/.*?/\* === DOUYIN_PC_MOD_END === \*/\r?\n?"
        if ($raw -match $pattern) {
            $cleaned = [System.Text.RegularExpressions.Regex]::Replace($raw, $pattern, "")
            [System.IO.File]::WriteAllText($PreloadPath, $cleaned, [System.Text.UTF8Encoding]::new($false))
            Write-Host "已清除掛鉤：$PreloadPath" -ForegroundColor Green
            $restored++
        }
    }

    if (Test-Path $Md5Bak) {
        Copy-Item -Path $Md5Bak -Destination $Md5Path -Force
        Remove-Item -Path $Md5Bak -Force
        Write-Host "已還原：$Md5Path" -ForegroundColor Green
    }
}

if ($restored -eq 0) {
    Write-Host "未偵測到已安裝的插件掛鉤。" -ForegroundColor Cyan
} else {
    Write-Host "`n✅ 已完整還原抖音原始檔案！重新啟動抖音即可恢復原狀。" -ForegroundColor Green
}

if (-not $NoPause) {
    Write-Host "`n按任意鍵關閉視窗..."
    $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
}

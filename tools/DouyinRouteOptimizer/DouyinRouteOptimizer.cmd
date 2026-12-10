@echo off
setlocal
chcp 65001 >nul
set "ROOT=%~dp0"
"%ROOT%Core\DRO.Launcher.exe" Menu
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo Douyin Route Optimizer 啟動失敗，錯誤碼：%RC%
  echo 請保留上方錯誤訊息供除錯使用。
  pause
)
endlocal & exit /b %RC%

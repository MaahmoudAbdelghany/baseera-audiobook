@echo off
chcp 65001 >nul
title منصة الكتاب الصوتي — بصيرة تتحدى الظلام
cd /d "%~dp0"

echo ========================================================
echo   جاري تشغيل منصة الكتاب الصوتي: بصيرة تتحدى الظلام
echo ========================================================
echo.

REM 1) التحقق من وجود Python حقيقي (وليس اختصار متجر مايكروسوفت الوهمي)
python -c "import http.server" >nul 2>nul
if %errorlevel%==0 (
    echo تم تشغيل الخادم المحلي عبر Python على المنفذ 8080...
    echo سيفتح المتصفح بعد ثانيتين. أبقِ هذه النافذة مفتوحة أثناء الاستماع.
    start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8080"
    python -m http.server 8080
    goto :eof
)

py -c "import http.server" >nul 2>nul
if %errorlevel%==0 (
    echo تم تشغيل الخادم المحلي عبر Python Launcher على المنفذ 8080...
    echo سيفتح المتصفح بعد ثانيتين. أبقِ هذه النافذة مفتوحة أثناء الاستماع.
    start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8080"
    py -m http.server 8080
    goto :eof
)

REM 2) تشغيل خادم PowerShell المدمج في Windows (لا يحتاج تثبيت أي برامج)
where powershell >nul 2>nul
if %errorlevel%==0 (
    echo جاري تشغيل الخادم المحلي المدمج عبر Windows PowerShell...
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-local-server.ps1" -Port 8080
    if %errorlevel%==0 goto :eof
)

REM 3) حل بديل أخير: فتح الصفحة مباشرة في المتصفح
echo جاري فتح المنصة مباشرة في المتصفح...
start "" "%~dp0index.html"
pause

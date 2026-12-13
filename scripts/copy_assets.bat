@echo off
setlocal
title Xiaohebao - Sync HBuilderX resources to Android assets

rem Run from the repo root no matter where this script is launched from.
cd /d "%~dp0.."

rem Source: output of HBuilderX "Release -> Native App local packaging -> Generate app resources"
set "SOURCE_DIR=xhb-uniapp\unpackage\resources\app-android\__UNI__54DFBFA"
set "TARGET_DIR=xhb-android\app\src\main\assets\apps\__UNI__54DFBFA"

echo =========================================
echo Syncing uni-app resources...
echo =========================================

if not exist "%SOURCE_DIR%" (
    echo [ERROR] Source not found: %SOURCE_DIR%
    echo         Run HBuilderX "Generate app resources" first.
    pause
    exit /b 1
)

if exist "%TARGET_DIR%" (
    echo [1/2] Removing old target folder...
    rd /s /q "%TARGET_DIR%"
    if errorlevel 1 (
        echo [ERROR] Failed to remove target. Close Android Studio or any program holding these files.
        pause
        exit /b 1
    )
    echo [1/2] Removed.
) else (
    echo [1/2] Target not found, skip removing.
)

if not exist "xhb-android\app\src\main\assets\apps\" (
    md "xhb-android\app\src\main\assets\apps\"
)

echo [2/2] Copying...
rem /E copy subdirs incl. empty, /COPY:DAT copy data+attributes+timestamps,
rem /R:1 /W:1 retry once and wait 1s to avoid infinite hang on locked files.
robocopy "%SOURCE_DIR%" "%TARGET_DIR%" /E /COPY:DAT /R:1 /W:1 >nul

rem robocopy returns >= 8 only on real failures (1-7 mean files copied/skipped).
if errorlevel 8 (
    echo [ERROR] Copy failed.
    pause
    exit /b 1
)
echo [2/2] Done.

echo =========================================
echo Resources synced. You can build in Android Studio now.
echo =========================================
pause

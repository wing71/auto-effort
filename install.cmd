@echo off
setlocal
cd /d "%~dp0"
echo.
echo Auto effort - installer
echo.
if not exist "index.ts" goto nofiles
if not exist "rule.md" goto nofiles

set "OC=%USERPROFILE%\.config\opencode\plugins\auto-effort"
if not exist "%OC%" mkdir "%OC%"
copy /y "index.ts" "%OC%\index.ts" >nul
if errorlevel 1 (echo [ERROR] OpenCode: could not copy the plugin.) else (echo [ok] OpenCode: plugin installed and on.)
if exist "%OC%\DESLIGADO" del "%OC%\DESLIGADO"
if exist "%OC%\OFF" del "%OC%\OFF"

if exist "%USERPROFILE%\.claude\" call :rule "Claude Code" "%USERPROFILE%\.claude\CLAUDE.md"
if exist "%USERPROFILE%\.codex\" call :rule "Codex" "%USERPROFILE%\.codex\AGENTS.md"
if exist "%USERPROFILE%\.gemini\" call :gemini

echo.
echo Done. Restart the programs and start a new conversation.
echo.
pause
exit /b 0

:rule
if not exist "%~2" goto copy
fc /b "rule.md" "%~2" >nul 2>nul
if not errorlevel 1 (
  echo [ok] %~1: rule already installed.
  exit /b 0
)
if exist "%~2" (
  echo [skipped] %~1: %~2 already exists
  echo         Paste the text of rule.md at the end of that file if you want it.
  exit /b 0
)
:copy
copy "rule.md" "%~2" >nul
echo [ok] %~1: rule installed.
exit /b 0

:gemini
set "GR=%USERPROFILE%\.gemini\config\rules"
if not exist "%GR%" mkdir "%GR%"
(
  echo ---
  echo trigger: always_on
  echo ---
  echo.
  type "rule.md"
) > "%GR%\automatic-effort.md"
echo [ok] Antigravity: rule installed.
exit /b 0

:nofiles
echo Extract the whole zip before opening the installer.
echo.
pause
exit /b 1

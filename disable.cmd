@echo off
setlocal
cd /d "%~dp0"
echo.
echo Auto effort - turn off
echo.
if not exist "rule.md" goto nofiles

set "OC=%USERPROFILE%\.config\opencode\plugins\auto-effort"
if not exist "%OC%\index.ts" goto noplugin
echo Delete this file to turn it back on.> "%OC%\OFF"
if exist "%OC%\OFF" (echo [ok] OpenCode: turned off.) else (echo [ERROR] OpenCode: could not turn it off.)
:noplugin

call :remove "Claude Code" "%USERPROFILE%\.claude\CLAUDE.md"
call :remove "Codex" "%USERPROFILE%\.codex\AGENTS.md"
set "GR=%USERPROFILE%\.gemini\config\rules\automatic-effort.md"
if exist "%GR%" (
  del "%GR%"
  echo [ok] Antigravity: rule removed.
)

echo.
echo To turn it back on, open install.cmd.
echo OpenCode: from the next message. The others: in a new conversation.
echo ChatGPT: delete the text in Custom instructions.
echo.
pause
exit /b 0

:remove
if not exist "%~2" exit /b 0
fc /b "rule.md" "%~2" >nul 2>nul
if errorlevel 1 (
  echo [skipped] %~1: %~2 has other text in it.
  echo         Delete the "Automatic effort" part from it, if present.
  exit /b 0
)
del "%~2"
echo [ok] %~1: rule removed.
exit /b 0

:nofiles
echo Extract the whole zip before opening this file.
echo.
pause
exit /b 1

@echo off
setlocal
cd /d "%~dp0"
echo.
echo Esforco automatico - instalador
echo.
if not exist "index.ts" goto semarquivos
if not exist "regra.md" goto semarquivos

set "OC=%USERPROFILE%\.config\opencode\plugins\auto-effort"
if not exist "%OC%" mkdir "%OC%"
copy /y "index.ts" "%OC%\index.ts" >nul
if errorlevel 1 (echo [ERRO] OpenCode: nao consegui copiar o plugin.) else (echo [ok] OpenCode: plugin instalado e ligado.)
if exist "%OC%\DESLIGADO" del "%OC%\DESLIGADO"
if exist "%OC%\OFF" del "%OC%\OFF"

if exist "%USERPROFILE%\.claude\" call :regra "Claude Code" "%USERPROFILE%\.claude\CLAUDE.md"
if exist "%USERPROFILE%\.codex\" call :regra "Codex" "%USERPROFILE%\.codex\AGENTS.md"
if exist "%USERPROFILE%\.gemini\" call :gemini

echo.
echo Pronto. Feche e abra os programas e comece uma conversa nova.
echo.
pause
exit /b 0

:regra
if not exist "%~2" goto copiar
fc /b "regra.md" "%~2" >nul 2>nul
if not errorlevel 1 (
  echo [ok] %~1: regra ja instalada.
  exit /b 0
)
if exist "%~2" (
  echo [pulei] %~1: ja existe %~2
  echo         Cole o texto de regra.md no fim desse arquivo, se quiser.
  exit /b 0
)
:copiar
copy "regra.md" "%~2" >nul
echo [ok] %~1: regra instalada.
exit /b 0

:gemini
set "GR=%USERPROFILE%\.gemini\config\rules"
if not exist "%GR%" mkdir "%GR%"
(
  echo ---
  echo trigger: always_on
  echo ---
  echo.
  type "regra.md"
) > "%GR%\esforco-automatico.md"
echo [ok] Antigravity: regra instalada.
exit /b 0

:semarquivos
echo Extraia o zip inteiro antes de abrir o instalador.
echo.
pause
exit /b 1

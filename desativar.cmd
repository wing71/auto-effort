@echo off
setlocal
cd /d "%~dp0"
echo.
echo Esforco automatico - desligar
echo.
if not exist "regra.md" goto semarquivos

set "OC=%USERPROFILE%\.config\opencode\plugins\auto-effort"
if not exist "%OC%\index.ts" goto semplugin
echo Apague este arquivo para ligar de novo.> "%OC%\DESLIGADO"
if exist "%OC%\DESLIGADO" (echo [ok] OpenCode: desligado.) else (echo [ERRO] OpenCode: nao consegui desligar.)
:semplugin

call :tirar "Claude Code" "%USERPROFILE%\.claude\CLAUDE.md"
call :tirar "Codex" "%USERPROFILE%\.codex\AGENTS.md"
set "GR=%USERPROFILE%\.gemini\config\rules\esforco-automatico.md"
if exist "%GR%" (
  del "%GR%"
  echo [ok] Antigravity: regra removida.
)

echo.
echo Para ligar de novo, abra o instalar.cmd.
echo No OpenCode vale na proxima mensagem. Nos outros, em conversa nova.
echo ChatGPT: apague o texto em Instrucoes personalizadas.
echo.
pause
exit /b 0

:tirar
if not exist "%~2" exit /b 0
fc /b "regra.md" "%~2" >nul 2>nul
if errorlevel 1 (
  echo [pulei] %~1: %~2 tem outros textos.
  echo         Apague nele a parte "Esforco automatico", se existir.
  exit /b 0
)
del "%~2"
echo [ok] %~1: regra removida.
exit /b 0

:semarquivos
echo Extraia o zip inteiro antes de abrir este arquivo.
echo.
pause
exit /b 1

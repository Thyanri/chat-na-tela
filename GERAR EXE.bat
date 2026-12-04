@echo off
chcp 65001 >nul
title Gerar o Chat na Tela (versao leve)
cd /d "%~dp0"
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"

echo.
echo  ==============================================
echo     Chat na Tela - gerando a versao leve
echo  ==============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Instalando o Node.js LTS...
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  echo Feche esta janela e abra o GERAR EXE.bat de novo.
  pause
  exit /b 1
)

where cargo >nul 2>nul
if errorlevel 1 (
  echo [1/4] Instalando o Rust - gratis, so na primeira vez...
  winget install -e --id Rustlang.Rustup --accept-source-agreements --accept-package-agreements
  set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
)
where rustup >nul 2>nul
if not errorlevel 1 (
  rustup toolchain install stable-x86_64-pc-windows-msvc --profile minimal
  rustup default stable-x86_64-pc-windows-msvc
)

set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
set "HASVC="
if exist "%VSWHERE%" (
  for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "HASVC=%%i"
)
if not defined HASVC (
  echo [2/4] Instalando as ferramentas de compilacao C++ da Microsoft - gratis, so na primeira vez.
  echo       Vai aparecer um aviso do Windows pedindo permissao: clique em SIM.
  winget install -e --id Microsoft.VisualStudio.2022.BuildTools --accept-source-agreements --accept-package-agreements --override "--passive --wait --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
)

echo.
echo [3/4] Compilando o Chat na Tela. A primeira vez demora uns 5 a 10 minutos...
call npm install --no-audit --no-fund
if errorlevel 1 goto erro
call npx tauri build --no-bundle
if errorlevel 1 goto erro

echo.
echo [4/4] Copiando para a Area de Trabalho...
taskkill /f /im "Chat na Tela.exe" >nul 2>nul
taskkill /f /im "chat-na-tela.exe" >nul 2>nul
copy /y "src-tauri\target\release\chat-na-tela.exe" "%~dp0..\Chat na Tela.exe" >nul
if errorlevel 1 goto erro

echo.
echo  Pronto! O "Chat na Tela.exe" (versao leve) esta na sua Area de Trabalho.
echo.
start "" explorer /select,"%~dp0..\Chat na Tela.exe"
pause
exit /b 0

:erro
echo.
echo  Deu erro. Copie o texto acima e mande no chat.
pause
exit /b 1

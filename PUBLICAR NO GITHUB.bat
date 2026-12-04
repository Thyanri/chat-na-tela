@echo off
chcp 65001 >nul
title Publicar o Chat na Tela no GitHub
cd /d "%~dp0"
where git >nul 2>nul
if errorlevel 1 set "PATH=%ProgramFiles%\Git\cmd;%PATH%"

git config user.name "Thyan"
git config user.email "Thyanri@users.noreply.github.com"

if not exist ".git" (
  git init -b main
  git remote add origin https://github.com/Thyanri/chat-na-tela.git
)

rem Recria o historico do zero: um commit so, feito por voce.
git checkout --orphan publicar
git add -A
git commit -m "Chat na Tela 2.0"
if errorlevel 1 goto erro
git branch -D main >nul 2>nul
git branch -m main
git push -f -u origin main
if errorlevel 1 goto erro

git tag -d v2.0.0 >nul 2>nul
git tag v2.0.0
git push -f origin v2.0.0
if errorlevel 1 goto erro

echo.
echo  Pronto! O GitHub vai gerar o .exe de novo em alguns minutos.
echo.
pause
exit /b 0

:erro
echo.
echo  Deu erro. Copie o texto acima e mande no chat.
pause
exit /b 1

@echo off
REM Inicia o Cyberpunk 2077 ModHub com dois cliques.
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando dependencias pela primeira vez...
  call npm install
)
start "ModHub" /min cmd /c "npm start"

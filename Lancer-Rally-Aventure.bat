@echo off
chcp 65001 >nul
title Rally-Aventure - serveur
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js n'est pas installé sur ce PC.
  echo  La page de téléchargement va s'ouvrir : installe la version LTS, puis relance ce fichier.
  echo.
  start "" https://nodejs.org/fr/download
  pause
  exit /b 1
)

node -e "process.exit(parseInt(process.versions.node) >= 20 ? 0 : 1)"
if errorlevel 1 (
  echo.
  echo  Ta version de Node.js est trop ancienne : il faut la version 20 ou plus.
  echo.
  start "" https://nodejs.org/fr/download
  pause
  exit /b 1
)

echo  Vérification des composants...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 if not exist "node_modules\three\build\three.module.js" (
  echo.
  echo  L'installation a échoué. Vérifie ta connexion internet, puis relance ce fichier.
  echo.
  pause
  exit /b 1
)

echo.
echo  Le jeu va s'ouvrir dans ton navigateur.
echo  Garde cette fenêtre ouverte : la fermer arrête le serveur et la course.
echo.
node server\index.js --ouvrir
echo.
echo  Le serveur est arrêté.
pause

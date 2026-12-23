@echo off
chcp 65001 >nul
title Rally-Aventure - tunnel Cloudflare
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

echo.
node tools\tunnel.js
echo.
pause

@echo off
rem Ouvre le site sur cet ordinateur seulement. Fermer cette fenetre arrete le site local.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serveur.ps1"
pause

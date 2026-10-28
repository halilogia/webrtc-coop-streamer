@echo off
chcp 65001 >nul
title Ates ve Su - %100 Cevrimdisi
cd /d "%~dp0"
node offline.cjs
if errorlevel 1 pause

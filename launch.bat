@echo off
chcp 65001 >nul
title Ates ve Su - 6 Tapinak Koleksiyonu
cd /d "%~dp0"
node launcher.cjs
if errorlevel 1 pause

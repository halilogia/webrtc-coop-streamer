@echo off
chcp 65001 >nul
title Ates ve Su - Uzaktan Co-op
cd /d "%~dp0"
node launcher.cjs
if errorlevel 1 pause

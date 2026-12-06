@echo off
rem Build the AR app in WSL and install it on the plugged-in iPhone.
for /f "delims=" %%p in ('wsl -d Ubuntu-24.04 wslpath -a "%~dp0run.sh"') do set RUNSH=%%p
wsl -d Ubuntu-24.04 -- bash -l "%RUNSH%"
pause

@echo off
rem One-time setup for building the AR app onto the iPhone (xtool in WSL Ubuntu-24.04).
rem Signs xtool in while Xcode downloads, then waits for the .xip and builds the iOS SDK from it.
setlocal

echo === 1. Xcode 27.1 ===
call :findxip
if not defined XIP (
  echo Opening Apple's download page. Sign in, download Xcode 27.1 and leave it in Downloads.
  echo Carry on with the Apple ID step below while it downloads.
  start "" "https://developer.apple.com/download/all/?q=Xcode%%2027.1"
) else (
  echo Found %XIP%
)
echo.

echo === 2. Apple ID for xtool ===
echo Pick 1 (Password) unless you pay for the Apple Developer Program. It asks for your 2FA code.
wsl -d Ubuntu-24.04 -- bash -lc "xtool auth status | grep -q 'Logged out' && xtool auth login; xtool auth status"
echo.

echo === 3. iOS SDK ===
:waitxip
call :findxip
if not defined XIP (
  echo Waiting for Xcode*.xip to finish downloading. Checking every 15 seconds...
  timeout /t 15 /nobreak >nul
  goto waitxip
)
echo Building the iOS SDK from %XIP%. This takes a while.
for /f "delims=" %%d in ('wsl -d Ubuntu-24.04 wslpath -a "%USERPROFILE%\Downloads\%XIP%"') do set XIPWSL=%%d
wsl -d Ubuntu-24.04 -- bash -lc "xtool sdk status | grep -q 'Not installed' && xtool sdk install '%XIPWSL%'; xtool sdk status"
echo.

echo === 4. iPhone ===
echo Plug in the iPhone with a cable, unlock it, and tap Trust if it asks.
wsl -d Ubuntu-24.04 -- bash -lc "xtool devices"
echo.
echo Done. To build and install the app: run-on-phone.cmd
pause
exit /b 0

:findxip
set "XIP="
for /f "delims=" %%F in ('dir /b /o:d "%USERPROFILE%\Downloads\Xcode*.xip" 2^>nul') do set "XIP=%%F"
exit /b 0

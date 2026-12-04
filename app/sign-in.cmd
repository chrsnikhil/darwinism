@echo off
title xtool Apple ID sign-in
echo Sign xtool in to your Apple ID.
echo.
echo  1. At "Choice", type 1 (Password) and press Enter.
echo  2. Enter your Apple ID email, then your password (it stays hidden as you type).
echo  3. Enter the 6-digit code. If no code pops up on your iPhone, get one there:
echo     Settings ^> [your name] ^> Sign-In ^& Security ^> Two-Factor Authentication ^> Get Verification Code
echo.
wsl -d Ubuntu-24.04 -- bash -lc "xtool auth login; echo; xtool auth status"
echo.
pause

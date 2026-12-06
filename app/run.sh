#!/usr/bin/env bash
# Build the AR app in WSL and install it on the iPhone.
#   wsl -d Ubuntu-24.04 -- bash -l <repo>/app/run.sh [build]   (<repo> as WSL sees it, under /mnt/c)
# The source lives here on Windows; it is synced into the Linux home first because SwiftPM
# is much faster on the Linux filesystem than on /mnt/c.
set -e
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/AgentBotsAR"
DST="$HOME/AgentBotsAR"
rsync -a --delete --exclude .build --exclude xtool "$SRC/" "$DST/"
cd "$DST"
if [ "${1:-}" = "build" ]; then
  xtool dev build
else
  xtool dev run
fi

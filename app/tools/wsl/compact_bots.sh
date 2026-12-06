#!/usr/bin/env bash
# Compact the exported bot USDZ files (see usdz_compact.py) and copy them back.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${BOTS_DIR:?set BOTS_DIR to the exported characters folder (as WSL sees it)}"
[ -x ~/.venvs/usd/bin/pip ] || { rm -rf ~/.venvs/usd; python3 -m venv ~/.venvs/usd; }
~/.venvs/usd/bin/python -c "import pxr" 2>/dev/null || ~/.venvs/usd/bin/pip install -q usd-core
rm -rf /tmp/botx && mkdir -p /tmp/botx && cp "$SRC"/*.usdz /tmp/botx/
~/.venvs/usd/bin/python "$HERE/usdz_compact.py" /tmp/botx/watcher.usdz /tmp/botx/newsreader.usdz /tmp/botx/swapper.usdz 2>&1 | grep -v "Warning\|sceneName" || true
unzip -l /tmp/botx/watcher.usdz | tail -5
cp /tmp/botx/*.usdz "$SRC"/
ls -la "$SRC"

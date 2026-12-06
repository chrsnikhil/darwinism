#!/usr/bin/env bash
# One design round, unattended: wait for the iPhone, install the current build, launch the app,
# wait until it answers, and pull every window's picture into OUTDIR (tools/design_review.py).
#   bash tools/design_round.sh OUTDIR [--no-install]
# Run from Git Bash on Windows. The phone must be unlocked.
set -u
out="$1"
here="$(cd "$(dirname "$0")/.." && pwd)"
# the app folder as WSL sees it, for run.sh
app_wsl="$(wsl -d Ubuntu-24.04 wslpath -a "$(cygpath -w "$here")" | tr -d '\r')"
cd "$here"
dev() { python -c "import sys; sys.path.insert(0,'tools'); import phone_stream as p; print(p.usb_device())" 2>/dev/null; }
for _ in $(seq 1 2160); do [ "$(dev)" != "None" ] && [ -n "$(dev)" ] && break; sleep 10; done
if [ "$(dev)" = "None" ] || [ -z "$(dev)" ]; then echo "no iPhone on USB after waiting; stopping"; exit 1; fi
echo "phone: $(dev)"
if [ "${2:-}" != "--no-install" ]; then
  MSYS_NO_PATHCONV=1 timeout 600 wsl -d Ubuntu-24.04 -- bash -l "$app_wsl/run.sh" > /tmp/design_install.log 2>&1
  sed 's/\x1b\[[0-9;]*m//g' /tmp/design_install.log | tr '\r' '\n' | grep -E "Installing to|Verifying\] 100|rror" | tail -2
fi
MSYS_NO_PATHCONV=1 wsl -d Ubuntu-24.04 -- bash -lc "export USBMUXD_SOCKET_ADDRESS=127.0.0.1:27015; iphone-relay; timeout 60 xtool launch XTL-FQSUN54XFM.com.chrsnikhil.agentbotsar" 2>&1 | tail -2
# wait for the app's port, then give it a moment to boot
for _ in $(seq 1 100); do
  python - <<'EOF' && break
import sys; sys.path.insert(0, "tools")
import phone_stream as p
d = p.usb_device()
s = p.open_port(d, 8099)
s.close()
EOF
  sleep 3
done
sleep 5
python tools/design_review.py "$out"

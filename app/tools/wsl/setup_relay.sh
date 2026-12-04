#!/usr/bin/env bash
set -e
S="$(cd "$(dirname "$0")" && pwd)"
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq socat python3.12-venv >/dev/null 2>&1
pkill -f "socat TCP-LISTEN:27015" || true
sudo install -m 755 "$S/iphone-relay" /usr/local/bin/iphone-relay
sudo install -m 755 "$S/usbmux-relay-exec" /usr/local/bin/usbmux-relay-exec
sudo install -m 755 "$S/xtool-wrapper" /usr/local/sbin/xtool
sudo install -m 644 "$S/iphone.sh" /etc/profile.d/iphone.sh
sed -i '/USBMUXD_SOCKET_ADDRESS/d' ~/.bashrc
echo 'export USBMUXD_SOCKET_ADDRESS=127.0.0.1:27015  # iPhone via iphone-relay' >> ~/.bashrc
hash -r
echo "xtool -> $(command -v xtool)"
iphone-relay && echo relay-up
export USBMUXD_SOCKET_ADDRESS=127.0.0.1:27015
set +e
timeout 15 idevice_id -l; echo "list-exit=$?"
cat /tmp/iphone-relay.log

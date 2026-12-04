#!/usr/bin/env bash
# Wait up to ~9 minutes for an iPhone to show up through the relay.
export USBMUXD_SOCKET_ADDRESS=127.0.0.1:27015
iphone-relay
for i in $(seq 1 108); do
  id=$(timeout 8 idevice_id -l 2>/dev/null | head -1)
  if [ -n "$id" ]; then
    echo "device: $id"
    timeout 10 ideviceinfo -u "$id" -k DeviceName 2>&1
    timeout 10 ideviceinfo -u "$id" -k ProductVersion 2>&1
    timeout 10 ideviceinfo -u "$id" -k ProductType 2>&1
    exit 0
  fi
  sleep 5
done
echo "no device"

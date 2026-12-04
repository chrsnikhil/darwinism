#!/usr/bin/env bash
# Record the app's log lines (and ARKit frame-retention warnings) for a while, picking up again
# whenever the phone drops off USB and comes back.
#   app_log.sh OUTFILE [SECONDS]
out=${1:-/tmp/app.log}
secs=${2:-1800}
end=$(( $(date +%s) + secs ))
export USBMUXD_SOCKET_ADDRESS=127.0.0.1:27015
iphone-relay
while [ "$(date +%s)" -lt "$end" ]; do
  left=$(( end - $(date +%s) ))
  timeout "$left" idevicesyslog 2>/dev/null | grep -a --line-buffered 'AgentBots' | grep -a --line-buffered -E 'AgentBots: |retaining' >> "$out"
  sleep 2
done
wc -l "$out"

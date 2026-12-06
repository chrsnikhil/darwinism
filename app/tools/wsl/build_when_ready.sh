#!/usr/bin/env bash
# Wait until the iOS SDK is installed (setup-phone.cmd does that), then build the app once
# (no install) so the first compile errors are ready to fix. Log: /tmp/agentbots-build.log
for i in $(seq 1 720); do
  if ! xtool sdk status 2>/dev/null | grep -q "Not installed" && ! pgrep -f "xtool sdk install" >/dev/null; then
    break
  fi
  sleep 30
done
xtool sdk status
rsync -a --delete --exclude .build --exclude xtool "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/AgentBotsAR/" ~/AgentBotsAR/
cd ~/AgentBotsAR && xtool dev build > /tmp/agentbots-build.log 2>&1
echo "build exit: $?"
grep -E "error:" /tmp/agentbots-build.log | head -40
tail -5 /tmp/agentbots-build.log

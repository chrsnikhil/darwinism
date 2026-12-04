#!/usr/bin/env bash
# Sync the Windows source into the Linux home and build (no install); print just the errors.
SRC=/mnt/c/Users/chrsn/Desktop/agent-os/app/AgentBotsAR
rsync -a --delete --exclude .build --exclude xtool --exclude .bsp "$SRC/" ~/AgentBotsAR/
cd ~/AgentBotsAR && xtool dev build > /tmp/agentbots-build.log 2>&1
code=$?
sed 's/\x1b\[[0-9;]*m//g' /tmp/agentbots-build.log | grep -E "^/home/chris/AgentBotsAR/Sources/.*(error|warning: .*deprecated)" | grep error | sort -u | head -60
echo "build exit: $code"

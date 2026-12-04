#!/usr/bin/env bash
# Stream the iPhone's log for the AR app (lines from our NSLog calls and RealityKit errors).
export USBMUXD_SOCKET_ADDRESS=127.0.0.1:27015
iphone-relay
timeout ${1:-150} idevicesyslog -p AgentBotsAR 2>/dev/null | grep --line-buffered -E "AgentBots: |<Error>|<Fault>"

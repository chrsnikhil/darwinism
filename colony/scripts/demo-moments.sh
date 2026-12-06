#!/usr/bin/env bash
# The Bloxchain moments for the film, one per Enter press, in the order Bloxchain asked for:
#   an agent asks for lower rent -> you deny it (cancelled on-chain) -> it asks again -> you approve
#   -> it tries to cheat twice and the chain refuses both.
# You approve and deny with a pinch in the AR app ("Change a law?"); with --api the script decides
# instead, for a take without the phone. Needs the engine running (API on :8790).
#   bash scripts/demo-moments.sh [agent] [--api]
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
API="http://localhost:8790"
AUTH="Authorization: Bearer ${OWNER_TOKEN:-}"
USE_API=0
AGENT=""
for a in "$@"; do [ "$a" = "--api" ] && USE_API=1 || AGENT="$a"; done

json() { python -c "import sys,json; d=json.load(sys.stdin); print($1)"; }
post() { curl -s -m 120 -X POST -H "$AUTH" -H "content-type: application/json" "$API$1" ${2:+-d "$2"}; }
wait_enter() { read -r -p "    [Enter] $1 " _; }

if [ -z "$AGENT" ]; then
  AGENT=$(curl -s -m 30 "$API/state" | json "[a['name'] for a in d['agents'] if a.get('alive')][0]")
fi
echo "Agent: $AGENT"

ask() {
  local r id
  r=$(post "/demo/law/$AGENT")
  id=$(echo "$r" | json "d.get('id') or d")
  echo "    $AGENT asks: rent $(echo "$r" | json "d.get('from')") -> $(echo "$r" | json "d.get('to')"); held by the Bloxchain time-lock"
  echo "    Etherscan: https://sepolia.etherscan.io/tx/$(echo "$r" | json "d.get('proposeTx')")"
  LAST="$id"
}
decide() {
  if [ "$USE_API" = 1 ]; then
    local r; r=$(post "/$1/$LAST")
    echo "    $1: $(echo "$r" | json "d.get('status') or d.get('error') or d")"
  else
    echo "    Now pinch $( [ "$1" = deny ] && echo Deny || echo Approve ) on the \"Change a law?\" window in the app."
  fi
}

wait_enter "1/5: the agent asks for lower rent"; ask
wait_enter "2/5: deny it"; decide deny
wait_enter "3/5: it asks again"; ask
wait_enter "4/5: approve it"; decide approve
wait_enter "5/5: it tries to cheat"
r=$(post "/demo/rogue/$AGENT")
echo "    writes its own fitness: rejected, https://sepolia.etherscan.io/tx/$(echo "$r" | json "(d.get('cheat') or {}).get('hash')")"
echo "    changes a law on another contract: $(echo "$r" | json "(d.get('stray') or {}).get('error')"), https://sepolia.etherscan.io/tx/$(echo "$r" | json "(d.get('stray') or {}).get('hash')")"
echo "Done. Every moment is on the colony's HCS log too."

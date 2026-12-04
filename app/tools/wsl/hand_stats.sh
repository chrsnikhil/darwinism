#!/usr/bin/env bash
# Summarise the hand tracker's log lines from /tmp/hand.log
L=/tmp/hand.log
echo "lines: $(grep -a -c 'AgentBots: ' $L)  none: $(grep -a -c 'hand none' $L)  found: $(grep -a -c 'hand thumb=' $L)"
grep -a -o 'ms=[0-9]*' $L | cut -d= -f2 | sort -n | awk '{a[NR]=$1} END {if (NR) print "inference ms: median", a[int(NR/2)+1], "p90", a[int(NR*0.9)+1]}'
grep -a 'hand thumb=' $L | sed 's/.*ratio=\([0-9.-]*\).*/\1/' | sort -n | awk '{a[NR]=$1} END {if (NR) print "gap: p10", a[int(NR*0.1)+1], "median", a[int(NR/2)+1], "p90", a[int(NR*0.9)+1]}'
grep -a 'hand thumb=' $L | sed 's/.*thumb=\([0-9.]*\) index=\([0-9.]*\).*/\1 \2/' | awk '{t+=$1; i+=$2; n++} END {if (n) printf "mean confidence: thumb %.2f index %.2f\n", t/n, i/n}'
grep -a -o 'img=[0-9x]*' $L | head -1
echo "pinches:"; grep -a 'pinch began\|pinch ended' $L | sed 's/.*AgentBots: //' | tail -12
# first/last timestamps of hand lines, to estimate the processing rate
grep -a 'AgentBots: hand' $L | awk '{print $3}' | sort | uniq -c | awk '{print $1}' | sort -n | awk '{a[NR]=$1} END {if (NR) print "hand lines per second: median", a[int(NR/2)+1], "max", a[NR]}'

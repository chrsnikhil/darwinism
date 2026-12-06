"""Snapshot the colony once a minute into data/race.jsonl, to see how a race goes: every living
agent's book, lead over holding, health and genes, the replayed date and price.
    python scripts/race-recorder.py [minutes]
"""
import json
import sys
import time
import urllib.request

minutes = int(sys.argv[1]) if len(sys.argv) > 1 else 120
keep = ("trigger", "size", "trend", "thinkRate", "newsTrust", "lookback", "stopLoss", "takeProfit", "caution")
with open("data/race.jsonl", "a", encoding="utf-8") as out:
    for _ in range(minutes):
        try:
            s = json.load(urllib.request.urlopen("http://localhost:8790/state", timeout=20))
            living = [a for a in s["agents"] if a.get("alive")]
            row = {
                "t": time.time(), "tick": s["colony"]["tick"], "at": (s.get("replay") or {}).get("at"), "price": s.get("price"),
                "dead": sum(1 for a in s["agents"] if not a.get("alive")),
                "agents": [{
                    "name": a["name"], "gen": a.get("gen", 0), "parents": a.get("parents", []), "wealth": a.get("wealth"),
                    "edge": a.get("edge"), "season": a.get("seasonEdge"), "health": a.get("health"), "trades": (a.get("paper") or {}).get("trades", 0),
                    "genes": {k: round(a["genes"][k], 3) for k in keep if k in a["genes"]},
                } for a in living],
            }
            out.write(json.dumps(row) + "\n")
            out.flush()
        except Exception as e:  # the engine restarting: try again next minute
            print("snapshot failed:", e, flush=True)
        time.sleep(60)

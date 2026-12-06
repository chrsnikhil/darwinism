"""Copy a race recording (colony/data/<race>.jsonl, from scripts/race-recorder.py) into the film as
src/race.json: per snapshot the replayed time, HBAR, the death and alive counts, and the colony's
lead over just holding.

`lead` is the WHOLE colony: every agent seen so far, the dead counted at their last snapshot, so
selection removing losers can't flatter the number (the same measure as race-report.py's
"colony-wide"). `livingLead` is the average of the agents alive at that moment, kept for reference.

Run from film/:  python scripts/race-to-film.py [race8] [--days 7]   (--days: only the first N replayed days)
"""
import json
import sys

args = [x for x in sys.argv[1:] if not x.startswith("--")]
race = args[0] if args else "race"
rows = [json.loads(l) for l in open(f"../colony/data/{race}.jsonl", encoding="utf-8") if l.strip()]
if "--days" in sys.argv:
    days = float(sys.argv[sys.argv.index("--days") + 1])
    rows = [r for r in rows if r["at"] - rows[0]["at"] <= days * 86400]
out = []
seen = {}
for r in rows:
    for a in r["agents"]:
        if a.get("edge") is not None and a.get("wealth"):
            seen[a["name"]] = a
    w = sum(a["wealth"] for a in seen.values())
    h = sum(a["wealth"] / (1 + a["edge"]) for a in seen.values())
    edges = [a["edge"] for a in r["agents"] if a["edge"] is not None]
    out.append({"at": r["at"], "price": r["price"], "lead": (w / h - 1) if h else 0,
                "livingLead": sum(edges) / len(edges) if edges else 0,
                "best": max(edges, default=0), "dead": r["dead"], "alive": len(r["agents"]),
                "gen": max((a["gen"] for a in r["agents"]), default=0)})
json.dump(out, open("src/race.json", "w"), indent=0)
print(f"{race}: {len(out)} snapshots; whole colony {100 * out[-1]['lead']:+.2f}% vs holding "
      f"(living average {100 * out[-1]['livingLead']:+.2f}%, best {100 * out[-1]['best']:+.2f}%)")

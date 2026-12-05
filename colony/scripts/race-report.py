"""Summarise a race from data/race.jsonl (scripts/race-recorder.py): how the colony did against just
holding, and how its genes moved as agents were born and died.
    python scripts/race-report.py
"""
import json
from datetime import datetime, timezone

rows = [json.loads(l) for l in open("data/race.jsonl", encoding="utf-8") if l.strip()]
if not rows:
    raise SystemExit("no snapshots yet")


def when(r):
    return datetime.fromtimestamp(r["at"], timezone.utc).strftime("%d %b %H:%M") if r.get("at") else "?"


def mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else 0.0


print(f"{'replayed':>13} {'HBAR':>7} {'alive':>5} {'dead':>4} {'max gen':>7} {'books':>9} {'lead':>7} {'best lead':>9} {'trigger':>7} {'size':>5} {'trend':>6}")
step = max(1, len(rows) // 24)
for r in rows[::step] + ([rows[-1]] if (len(rows) - 1) % step else []):
    a = r["agents"]
    edges = [x["edge"] for x in a if x["edge"] is not None]
    print(f"{when(r):>13} {r['price'] or 0:7.4f} {len(a):5d} {r['dead']:4d} {max((x['gen'] for x in a), default=0):7d} "
          f"${sum(x['wealth'] or 0 for x in a):8.0f} {100 * mean(edges):+6.2f}% {100 * max(edges, default=0):+8.2f}% "
          f"{mean([x['genes'].get('trigger') for x in a]):7.2f} {mean([x['genes'].get('size') for x in a]):5.2f} {mean([x['genes'].get('trend') for x in a]):+6.2f}")

first, last = rows[0], rows[-1]
names0 = {x["name"] for x in first["agents"]}
print(f"\nfrom {when(first)} (HBAR {first['price']:.4f}) to {when(last)} (HBAR {last['price']:.4f}), {len(rows)} snapshots")
born = [x for x in last["agents"] if x["name"] not in names0]
print(f"alive now: {len(last['agents'])}, of whom {len(born)} were born during the race; deaths during the race: {last['dead'] - first['dead']}")
for x in sorted(last["agents"], key=lambda x: -(x["edge"] or 0)):
    g = x["genes"]
    print(f"  {x['name']:13s} gen {x['gen']} parent {(x['parents'] or ['-'])[0]:13s} book ${x['wealth'] or 0:8.2f} lead {100 * (x['edge'] or 0):+6.2f}% "
          f"trades {x['trades']:3d}  trigger {g.get('trigger', 0):.2f} size {g.get('size', 0):.2f} trend {g.get('trend', 0):+.2f}")

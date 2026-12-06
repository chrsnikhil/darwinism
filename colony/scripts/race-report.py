"""Summarise a race from data/race.jsonl (scripts/race-recorder.py): how the colony did against just
holding, and how its genes moved as agents were born and died.
    python scripts/race-report.py
"""
import json
from datetime import datetime, timezone

import sys
rows = [json.loads(l) for l in open(f"data/{sys.argv[1] if len(sys.argv) > 1 else 'race'}.jsonl", encoding="utf-8") if l.strip()]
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

# every agent that ever lived (the dead at their last snapshot), by generation and by origin:
# do the colony's later generations trade better than its founders?
seen = {}
for r in rows:
    for a in r["agents"]:
        if a.get("edge") is not None and a.get("wealth"):
            seen[a["name"]] = a
by_gen = {}
for a in seen.values():
    by_gen.setdefault(a["gen"], []).append(a)
print("\nby generation (everyone who lived; the dead at last sight):")
for g in sorted(by_gen):
    xs = by_gen[g]
    traders = [x for x in xs if x["trades"] > 0]
    print(f"  gen {g}: {len(xs):2d} agents, {len(traders):2d} traded; mean lead {100 * mean([x['edge'] for x in xs]):+6.2f}%"
          f"; traders' mean lead {100 * mean([x['edge'] for x in traders]):+6.2f}%; mean trigger {mean([x['genes'].get('trigger') for x in xs]):.2f}")
w = sum(a["wealth"] for a in seen.values())
h = sum(a["wealth"] / (1 + a["edge"]) for a in seen.values())
print(f"colony-wide, everyone who lived: {100 * (w / h - 1):+.2f}% vs holding")

# the fair comparison: in the same snapshots (same market), founders' vs descendants' lead this season
pairs = []
for r in rows:
    f = [a["season"] for a in r["agents"] if a.get("season") is not None and a["gen"] == 0]
    k = [a["season"] for a in r["agents"] if a.get("season") is not None and a["gen"] > 0]
    if f and k:
        pairs.append((mean(f), mean(k)))
if pairs:
    print(f"same seasons, side by side ({len(pairs)} snapshots): founders {100 * mean([p[0] for p in pairs]):+.2f}%"
          f", descendants {100 * mean([p[1] for p in pairs]):+.2f}% lead over holding this season, on average")

# inheritance, the fairest test: each child against its own parent, over the same stretch of market,
# from the child's birth, while both are alive: the lead over holding each gained between the same
# two snapshots, compounded. (Comparing season figures instead is unfair to a child in the season it
# is born: its parent's figure includes the run that earned the child, the child's starts at birth.)
# Founders still alive later have survived culls, so comparing all founders with all descendants
# favours the founders; parent and child are on an equal footing.
import math
shared = {}
for r0, r1 in zip(rows, rows[1:]):
    e0 = {a["name"]: a for a in r0["agents"] if a.get("edge") is not None}
    e1 = {a["name"]: a for a in r1["agents"] if a.get("edge") is not None}
    for n, a in e1.items():
        p = (a.get("parents") or [None])[0]
        if n in e0 and p in e0 and p in e1:
            g = lambda x0, x1: math.log((1 + x1["edge"]) / (1 + x0["edge"]))
            d = shared.setdefault((n, p), [0.0, 0])
            d[0] += g(e0[n], a) - g(e0[p], e1[p])
            d[1] += 1
if shared:
    diffs = [math.exp(v[0]) - 1 for v in shared.values()]
    better = sum(1 for d in diffs if d > 0)
    print(f"child vs its own parent, from the child's birth ({len(diffs)} pairs, {sum(v[1] for v in shared.values())} shared snapshots): "
          f"the child gained {100 * mean(diffs):+.2f} points more lead over holding than its parent, on average; it gained more in {better} of {len(diffs)} ({100 * better / len(diffs):.0f}%)")

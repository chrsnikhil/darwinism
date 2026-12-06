"""How the colony evolved and how much it made, race by race: docs/EVOLUTION.md from the race
recordings (data/race2.jsonl ... data/raceN.jsonl, written by scripts/race-recorder.py). Re-run any
time:  python scripts/evolution.py

Measures (the same as race-report.py):
- colony-wide vs holding: every agent that ever lived, the dead at their last snapshot, against the
  same money just held, so selection removing losers can't flatter it;
- made: what the colony's paper books ended with (the dead at their last snapshot) less the money
  put in (each founder's $1,000, and each newcomer's fresh $1,000 book; a child's book is carved
  from its parent's, so it adds nothing);
- child vs its own parent: the lead each gained over the same stretch of market, from the child's
  birth, while both are alive (the fairest test of inheritance).
"""
import glob
import json
import math
import os
import re
from datetime import datetime, timezone

NOTES = {
    "race2": "Before the selection fixes: one agent won every season on a stale lead (on-chain swaps).",
    "race3": "Seasons judged on themselves; included the hand-set demo trader (on-chain swaps).",
    "race4": "Founders too cautious to trade: nothing to select (stopped early; on-chain swaps).",
    "race5": "Diverse founders, newcomers, idle cull (on-chain swaps).",
    "race6": "Paper-only; breeding from proven winners crossed with the runner-up (stopped early to fix the child benchmark).",
    "race7": "Paper-only, with each child's fair 50/50 benchmark; the last race on the old rules (founders' big buys waited on unanswered approvals, patient agents culled for newcomers; stopped at 02:50 to fix them, colony/scripts/study.ts).",
    "race8": "Paper-only, after the study's fixes: founders and children trade by the same rules, the replay clock counts market hours, children keep their position's entry, nobody dies for patience.",
}


def mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else 0.0


def day(t):
    return datetime.fromtimestamp(t, timezone.utc).strftime("%d %b") if t else "?"


def race(path):
    rows = [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]
    if len(rows) < 2:
        return None
    first, last = rows[0], rows[-1]
    seen, first_seen = {}, {}
    for r in rows:
        for a in r["agents"]:
            if a.get("edge") is not None and a.get("wealth"):
                seen[a["name"]] = a
                first_seen.setdefault(a["name"], a)
    wealth = sum(a["wealth"] for a in seen.values())
    hold = sum(a["wealth"] / (1 + a["edge"]) for a in seen.values())
    # money put in: founders and newcomers open fresh $1,000 books; children split their parent's
    put_in = sum(first_seen[n]["wealth"] for n, a in seen.items() if not a.get("parents") or first_seen[n]["wealth"] > 900)
    gens = {}
    for a in seen.values():
        gens.setdefault(a["gen"], []).append(a)
    # child vs its own parent from the child's birth: the lead each gained between the same two
    # snapshots while both lived, compounded per pair (season figures are unfair in a birth season)
    shared = {}
    for r0, r1 in zip(rows, rows[1:]):
        e0 = {a["name"]: a for a in r0["agents"] if a.get("edge") is not None}
        e1 = {a["name"]: a for a in r1["agents"] if a.get("edge") is not None}
        for n, a in e1.items():
            p = (a.get("parents") or [None])[0]
            if n in e0 and p in e0 and p in e1:
                g = lambda x0, x1: math.log((1 + x1["edge"]) / (1 + x0["edge"]))
                shared[(n, p)] = shared.get((n, p), 0.0) + g(e0[n], a) - g(e0[p], e1[p])
    diffs = [math.exp(v) - 1 for v in shared.values()]
    best = max(seen.values(), key=lambda a: a["edge"])
    g0 = [a["genes"] for a in first["agents"]]
    g1 = [a["genes"] for a in last["agents"]]
    return {
        "from": day(first.get("at")), "to": day(last.get("at")),
        "hbar": (first["price"], last["price"]),
        "agents": len(seen), "births": sum(1 for a in seen.values() if a.get("parents")), "deaths": last["dead"] - first["dead"],
        "maxgen": max(a["gen"] for a in seen.values()),
        "vs_hold": wealth / hold - 1 if hold else 0, "made": wealth - put_in, "put_in": put_in,
        "best": best, "gens": gens, "diffs": diffs,
        "trigger": (mean([g.get("trigger") for g in g0]), mean([g.get("trigger") for g in g1])),
        "trend": (mean([g.get("trend") for g in g0]), mean([g.get("trend") for g in g1])),
        "snapshots": len(rows),
    }


files = sorted(glob.glob("data/race[0-9]*.jsonl"), key=lambda p: int(re.search(r"race(\d+)", p).group(1)))
races = [(os.path.basename(p)[:-6], race(p)) for p in files]
races = [(n, r) for n, r in races if r]

out = ["# How the colony evolved, and what it made", "",
       f"Generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M')} UTC by `colony/scripts/evolution.py` from the race recordings "
       "(`colony/data/raceN.jsonl`). Every race replays real HBAR history, two hours a tick, from 25 Sep 2026 (the most dramatic 72 hours "
       "of the last 90 days), and measures each agent's $1,000 paper book at the real price against just holding the same money.", "",
       "| Race | Replayed | HBAR | Agents (born, died) | Generations | Colony-wide vs holding | Made (paper) | Best agent | Child vs own parent, from its birth |",
       "|---|---|---|---|---|---|---|---|---|"]
for n, r in races:
    d = r["diffs"]
    led = f"{100 * mean(d):+.2f} pts, gained more in {sum(1 for x in d if x > 0)} of {len(d)} pairs" if d else "-"
    out.append(f"| {n[4:]} | {r['from']} - {r['to']} | {r['hbar'][0]:.4f} -> {r['hbar'][1]:.4f} ({100 * (r['hbar'][1] / r['hbar'][0] - 1):+.0f}%) | "
               f"{r['agents']} ({r['births']}, {r['deaths']}) | {r['maxgen'] + 1} | **{100 * r['vs_hold']:+.2f}%** | ${r['made']:+,.0f} on ${r['put_in']:,.0f} | "
               f"{r['best']['name']} {100 * r['best']['edge']:+.1f}% | {led} |")
out += ["", "What each race was:", ""]
for n, r in races:
    out.append(f"- **{n[4:]}**: {NOTES.get(n, '')} {r['snapshots']} snapshots.")
for n, r in races:
    out += ["", f"## Race {n[4:]}", ""]
    out.append(f"- Genes from first to last snapshot: mean trigger {r['trigger'][0]:.2f} -> {r['trigger'][1]:.2f} (lower trades more); mean trend {r['trend'][0]:+.2f} -> {r['trend'][1]:+.2f} (+ follows the move, - fades it).")
    out.append("")
    out.append("| Generation | Agents | Traded | Mean lead vs holding | Traders' mean lead | Mean trigger |")
    out.append("|---|---|---|---|---|---|")
    for g in sorted(r["gens"]):
        xs = r["gens"][g]
        tr = [x for x in xs if x["trades"] > 0]
        out.append(f"| {g} | {len(xs)} | {len(tr)} | {100 * mean([x['edge'] for x in xs]):+.2f}% | {100 * mean([x['edge'] for x in tr]):+.2f}% | {mean([x['genes'].get('trigger') for x in xs]):.2f} |")
out += ["", "## Reading it", "",
        "- **Selection works**: losers die (broke, 6% behind holding, or idle), winners have children, and the traits that win spread "
        "(the mean trigger falls as active strategies win). Winners change with the market.",
        "- **Children vs parents** is the hard test. Until race 7, a child's benchmark was its inherited position instead of 50/50 at "
        "its birth; until race 8, founders could not make big buys in paper-only races while children could (colony/scripts/study.ts). "
        "Race 8 is the first race where children and founders play by the same rules.",
        "- **The offline study** (colony/scripts/study.ts) runs the same selection code over many out-of-sample windows: the colony beats "
        "holding in 114 of 138 runs, from its birth a winner's child gains more than its own parent in 54-64% of pairs, and "
        "selection inside a race is roughly break-even against keeping the founders.",
        "- **Made** is paper money at real prices. Real HBAR revenue (x402 sales) is on the colony's HCS log and on HashScan.", ""]
open("../docs/EVOLUTION.md", "w", encoding="utf-8").write("\n".join(out))
print("\n".join(out[:4 + len(races) + 3]))

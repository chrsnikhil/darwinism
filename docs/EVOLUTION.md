# How the colony evolved, and what it made

Generated 2026-12-06 01:08 UTC by `colony/scripts/evolution.py` from the race recordings (`colony/data/raceN.jsonl`). Every race replays real HBAR history, two hours a tick, from 25 Sep 2026 (the most dramatic 72 hours of the last 90 days), and measures each agent's $1,000 paper book at the real price against just holding the same money.

| Race | Replayed | HBAR | Agents (born, died) | Generations | Colony-wide vs holding | Made (paper) | Best agent | Child vs own parent, from its birth |
|---|---|---|---|---|---|---|---|---|
| 2 | 25 Sep - 08 Oct | 0.0942 -> 0.0911 (-3%) | 18 (11, 11) | 2 | **+2.98%** | $+290 on $7,029 | swapper-614d +12.8% | -0.20 pts, gained more in 5 of 11 pairs |
| 3 | 25 Sep - 19 Oct | 0.0930 -> 0.0844 (-9%) | 10 (3, 4) | 2 | **+1.64%** | $+130 on $7,020 | swapper-bb5c +15.5% | -1.24 pts, gained more in 1 of 3 pairs |
| 4 | 25 Sep - 26 Sep | 0.0930 -> 0.0930 (-0%) | 6 (0, 0) | 1 | **+0.00%** | $-26 on $6,030 | reader-7ebc +0.0% | - |
| 5 | 25 Sep - 08 Oct | 0.0930 -> 0.0934 (+0%) | 17 (9, 10) | 3 | **+1.93%** | $+543 on $10,052 | swapper-2076 +12.9% | -3.34 pts, gained more in 1 of 9 pairs |
| 6 | 25 Sep - 06 Oct | 0.0930 -> 0.1004 (+8%) | 17 (8, 9) | 3 | **-0.14%** | $+427 on $11,018 | reader-cb51 +6.9% | -0.46 pts, gained more in 3 of 8 pairs |
| 7 | 25 Sep - 05 Oct | 0.0930 -> 0.1029 (+11%) | 14 (5, 6) | 2 | **+2.50%** | $+721 on $9,999 | reader-4193 +9.1% | -1.87 pts, gained more in 0 of 4 pairs |
| 8 | 25 Sep - 10 Oct | 0.0942 -> 0.0927 (-2%) | 15 (9, 8) | 3 | **+4.04%** | $+579 on $6,030 | swapper-427a +19.6% | -0.60 pts, gained more in 3 of 9 pairs |

What each race was:

- **2**: Before the selection fixes: one agent won every season on a stale lead (on-chain swaps). 102 snapshots.
- **3**: Seasons judged on themselves; included the hand-set demo trader (on-chain swaps). 150 snapshots.
- **4**: Founders too cautious to trade: nothing to select (stopped early; on-chain swaps). 9 snapshots.
- **5**: Diverse founders, newcomers, idle cull (on-chain swaps). 117 snapshots.
- **6**: Paper-only; breeding from proven winners crossed with the runner-up (stopped early to fix the child benchmark). 80 snapshots.
- **7**: Paper-only, with each child's fair 50/50 benchmark; the last race on the old rules (founders' big buys waited on unanswered approvals, patient agents culled for newcomers; stopped at 02:50 to fix them, docs/STUDY.md). 85 snapshots.
- **8**: Paper-only, after the study's fixes: founders and children trade by the same rules, the replay clock counts market hours, children keep their position's entry, nobody dies for patience. 219 snapshots.

## Race 2

- Genes from first to last snapshot: mean trigger 2.51 -> 2.74 (lower trades more); mean trend -0.11 -> -0.40 (+ follows the move, - fades it).

| Generation | Agents | Traded | Mean lead vs holding | Traders' mean lead | Mean trigger |
|---|---|---|---|---|---|
| 0 | 7 | 5 | +4.80% | +6.72% | 2.27 |
| 1 | 11 | 1 | +0.00% | +0.03% | 2.83 |

## Race 3

- Genes from first to last snapshot: mean trigger 2.37 -> 2.12 (lower trades more); mean trend -0.10 -> -0.23 (+ follows the move, - fades it).

| Generation | Agents | Traded | Mean lead vs holding | Traders' mean lead | Mean trigger |
|---|---|---|---|---|---|
| 0 | 7 | 5 | +3.52% | +4.93% | 2.15 |
| 1 | 3 | 2 | +0.59% | +0.89% | 1.86 |

## Race 4

- Genes from first to last snapshot: mean trigger 3.40 -> 3.40 (lower trades more); mean trend +0.32 -> +0.32 (+ follows the move, - fades it).

| Generation | Agents | Traded | Mean lead vs holding | Traders' mean lead | Mean trigger |
|---|---|---|---|---|---|
| 0 | 6 | 0 | +0.00% | +0.00% | 3.40 |

## Race 5

- Genes from first to last snapshot: mean trigger 2.48 -> 1.64 (lower trades more); mean trend +0.31 -> +0.66 (+ follows the move, - fades it).

| Generation | Agents | Traded | Mean lead vs holding | Traders' mean lead | Mean trigger |
|---|---|---|---|---|---|
| 0 | 8 | 5 | +5.81% | +9.30% | 2.36 |
| 1 | 8 | 7 | -0.21% | -0.24% | 1.86 |
| 2 | 1 | 1 | +1.17% | +1.17% | 1.44 |

## Race 6

- Genes from first to last snapshot: mean trigger 2.39 -> 2.50 (lower trades more); mean trend +0.32 -> +0.13 (+ follows the move, - fades it).

| Generation | Agents | Traded | Mean lead vs holding | Traders' mean lead | Mean trigger |
|---|---|---|---|---|---|
| 0 | 9 | 6 | +1.25% | +1.88% | 2.38 |
| 1 | 6 | 5 | -0.56% | -0.67% | 2.39 |
| 2 | 2 | 0 | +0.00% | +0.00% | 2.65 |

## Race 7

- Genes from first to last snapshot: mean trigger 2.59 -> 2.52 (lower trades more); mean trend +0.19 -> +0.35 (+ follows the move, - fades it).

| Generation | Agents | Traded | Mean lead vs holding | Traders' mean lead | Mean trigger |
|---|---|---|---|---|---|
| 0 | 9 | 5 | +3.39% | +6.11% | 2.53 |
| 1 | 5 | 3 | +1.46% | +2.33% | 2.46 |

## Race 8

- Genes from first to last snapshot: mean trigger 2.59 -> 2.82 (lower trades more); mean trend +0.19 -> +0.25 (+ follows the move, - fades it).

| Generation | Agents | Traded | Mean lead vs holding | Traders' mean lead | Mean trigger |
|---|---|---|---|---|---|
| 0 | 6 | 6 | +7.81% | +7.81% | 2.59 |
| 1 | 8 | 6 | +5.74% | +7.20% | 2.59 |
| 2 | 1 | 1 | +2.89% | +2.89% | 1.18 |

## Reading it

- **Selection works**: losers die (broke, 6% behind holding, or idle), winners have children, and the traits that win spread (the mean trigger falls as active strategies win). Winners change with the market.
- **Children vs parents** is the hard test. Until race 7, a child's benchmark was its inherited position instead of 50/50 at its birth; until race 8, founders could not make big buys in paper-only races while children could (docs/STUDY.md). Race 8 is the first race where children and founders play by the same rules.
- **The offline study** (docs/STUDY.md) runs the same selection code over many out-of-sample windows: the colony beats holding in 114 of 138 runs, from its birth a winner's child gains more than its own parent in 54-64% of pairs, and selection inside a race is roughly break-even against keeping the founders.
- **Made** is paper money at real prices. Real HBAR revenue (x402 sales) is in docs/HIGHLIGHTS.md and on HashScan.

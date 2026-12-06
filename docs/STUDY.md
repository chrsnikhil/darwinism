# Does selection pay? An offline study, and what it changed

6 December 2026. `colony/scripts/study.ts` runs the colony's real selection code (`tick()` in
`colony/src/colony/tick.ts`, paper books at real prices) on the in-memory chain, over many windows of
90 days of hourly HBAR history, so one race's luck can't decide the answer. It costs no HBAR, and runs
in seconds. It reads a frozen snapshot of the history (`colony/data/study-history.json`, 6 Sep to
5 Dec 2026), so it gives the same numbers whenever it runs.

## How it measures

- **Out of sample.** Each window's nursery is bred only on the 30 days before it, so the founders never
  see the prices they are judged on. The colony is founded the way a live race is: the nursery's three
  and a quicker variation of each, six agents, paper only, at race 7's laws.
- **A frozen twin.** Beside every run, a twin colony with the same founders, gene for gene, where
  nobody is born and nobody dies. The difference between the two is what selection itself adds.
- **The money against holding it.** Every dollar put in is measured against the same dollar held half
  in HBAR, half in USD from the moment it went in, carried through births (a child carved from its
  parent's book takes half of the parent's benchmark).
- **Child vs its own parent, from the child's birth.** The lead over holding each gained over the same
  stretch of market, while both are alive. (Comparing season figures instead is unfair to a child in
  the season it is born: its parent's figure includes the run that earned the child.)
- **Persistence**: does an agent's lead this season predict its lead next season?

Reproduce: `cd colony && npx tsx scripts/study.ts --hours 600 --seeds 6` (add `--json out.json`,
`--laws '{"season":36}'`, `--insample`, or `--tick <older copy of tick.ts>`).

## What it found, and what changed

Race 7's code says selection **cost** the colony 4.7 points over 600 market hours against simply
keeping its founders, helping in only 8 of 48 runs. Taking that apart found three bugs and one bad
rule:

1. **Founders and children played by different rules.** The big-move guardrail ("a buy this big needs
   the owner's approval") measured the agent's testnet account even in paper-only races. Founders hold
   testnet USDC, children hold none, so a founder's buy became a capital request nobody answered
   overnight (13 were pending in race 7, two of them from its leaders), while children bought freely.
   Fixed: a paper-only trade moves no real money, so the guardrail doesn't apply.
2. **The replay clock.** A position's entry time was the laptop's clock, not the replayed hour, so the
   "held longer than planned" exit the nursery breeds into every agent never fired in a replay. Fixed:
   the engine passes the replayed hour (`now`).
3. **A child inherited a position without its entry**, so its stop loss and take profit never applied
   to what it inherited. Fixed.
4. **Killing patience.** When a season had no winner, the agent idle for three seasons died to make
   room for a newcomer (a quicker variation). The nursery breeds patient strategies that wait days for
   their move; this killed them just before it, and the newcomers were weaker (+1.8% against holding,
   where the founders in the same colonies made +3.4%). This rule alone cost about 3.6 points (measured
   on an earlier snapshot of the history). Removed: patience is not a cause of death, and a season
   nobody wins passes without a birth or a death.

| 600 market hours, 48 runs (8 start dates x 6 seeds) | The money vs holding it | Frozen twin | Selection adds | Child gained more than its parent |
|---|---|---|---|---|
| Race 7's code | +1.8% | +6.5% | -4.7 pts | 44% of pairs |
| Final code | **+6.3%** | +7.0% | -0.7 pts | **64% of pairs** |

## The result, on the final code

| Race length | Runs (start dates x seeds) | Colony vs holding | Ahead in | Frozen twin | Selection adds | Child gained more than its parent |
|---|---|---|---|---|---|---|
| 300 market hours (12 days) | 60 (10 x 6) | **+2.0%** | 44 of 60 | +2.2% | -0.2 pts | 54% (51 of 95 pairs), +0.25 pts |
| 600 market hours (25 days) | 48 (8 x 6) | **+6.3%** | 42 of 48 | +7.0% | -0.7 pts | 64% (64 of 100), +0.60 pts |
| 900 market hours (37 days) | 30 (5 x 6) | **+8.8%** | 28 of 30 | +10.3% | -1.5 pts | 64% (43 of 67), +1.02 pts |

Season winners' children earn more than the founders: +9.3% against +5.7% over 600 hours, +12.8%
against +7.8% over 900.

## Reading it honestly

- **Evolution makes the money in the nursery.** Founders bred on the 30 days before a window beat
  holding in most windows they never saw.
- **Inheritance works in the colony.** From its birth, a season winner's child gains more lead than its
  own parent in about two pairs out of three over longer races.
- **Selection inside a race is roughly break-even** against keeping the founders: from -0.2 points over
  12 days to -1.5 over 37. HBAR's day-to-day results mean-revert: a season's lead predicts the next
  season's *negatively* (correlation -0.17 to -0.24), so a day's winner is partly luck, and culling a
  day's loser often kills an agent about to recover. Longer seasons (3 or 7 days), room for more
  agents, culling on lifetime lead, and a nursery that re-breeds weekly on the latest 30 days were all
  tried; none turned selection positive (re-breeding made it worse: the latest month did not persist).
- **Every out-of-sample start date fell**: HBAR -7% to -38%. Beating holding there is largely
  stepping aside in a falling market; it does not show the agents beat holding in a rally. The live
  races replay from 25 September, which rose first.
- **Look-ahead check.** The live races' nursery is bred on all 90 days, which include the replayed
  week. Bred that way, on the same 60 runs, the founders do barely better (+2.3% frozen, against +2.2%
  out of sample), so the race numbers are flattered by about a tenth of a point.
- No LLM in the study: the genes decide alone (the live colony's LLM may confirm, shrink or veto).

# Selection on trading: the core loop, rebuilt

Approved by Chris on 5 Dec 2026 ("rebuild around selection"). The demo has to show the idea: AI
traders that live or die by how they trade, and a colony that gets better at it over generations.

## Why

Until now an agent's survival was its testnet wallet, drained by rent; everyone declined at the
same rate and died, so fitness was just age. Trades were rare, tiny and at a made-up testnet price.
Nothing on screen showed a strategy working or failing, so the evolution was cosmetic.

## The rules

- **Wealth is the paper book.** Each agent's wealth is its book at real HBAR prices
  (`colony/src/colony/paper.ts`): $1,000 for a founder or immigrant, half HBAR and half USD. A
  child takes half of its parent's book, both halves, the way a cell divides.
- **Costs come out of the book**, at the same share of the endowment as on-chain: rent
  `rent / startEnergy x $1,000` a tick ($1 at rent 0.02), a thought `thinkFee / startEnergy x $1,000`,
  a signal bought `0.05 / startEnergy x $1,000` (the seller's book gets it).
- **The benchmark is just holding**: the same opening book, untouched. An agent's *edge* is its
  trading lead over that benchmark: its worth with its costs added back and its signal income taken
  out (trading fees and gas count). Seasons and "outcompeted" read the edge, so they reward trading
  alone (a reader no longer wins by selling signals and never buying one); wealth, with everything
  in it, decides going broke and growing to a child, so earning is a second, slower way to breed.
- **Birth**: wealth at `birthAt` x its opening (absolute growth), or, every `season` ticks, the
  agent with the best edge (at least +1%) has a child. Under selection, immigrants are variations
  on the nursery's champion (half the genes moved), so strategies compete rather than copies.
- **Death**: wealth below `dieAt` x its opening (broke), or an edge worse than `-dieEdge` once its
  grace is over (outcompeted). Either way the testnet account is deleted as before.
- This selects in any market: in a fall, the agents that got out early lead holding and breed; in a
  rally, the ones that stayed in do.

Demo-pace numbers (my call, tunable as laws): `birthAt 1.06`, `dieAt 0.85`, `dieEdge 0.06`,
`season 12`, `grace 8`. A new season starts when the rules switch on: every book reopens at the
current price, so the race starts fair.

## What stays on-chain (unchanged)

Accounts, rent transfers under the allowance, every swap on testnet SaucerSwap (proof), births and
deaths (`AccountCreate` / `AccountDelete`), x402, HCS, the Sepolia register and ENS names. Testnet
HBAR is the agent's body (it pays the on-chain transactions; the treasury refunds swap gas), the
paper book is its wealth.

## Seeing it (the app)

- The chest badge counts the agent's wealth in dollars, and its ring is its health between death
  and a child under these rules (the engine sends `wealth` and `health`).
- Every trade's speech bubble carries the reason (the LLM's words), and a closed position shows its
  result ("+$8.20 on that trade").
- A scoreboard widget: the colony's average edge over holding and its latest generation, with a
  line over time.
- Colours come from genes, so as one lineage wins the colony's colours converge; the family chart
  shows which lineage took over.

## Time-lapse

`REPLAY=1` replays real hourly HBAR history; `REPLAY_STEP` hours per tick (default 1) and
`TICK_SECONDS` set the speed. For filming, ~2 hours a tick at 20 s.

## Left to the builder

How the LLM's reason is shortened for a bubble; the scoreboard's exact look; whether a season
winner's child appears next to it (yes, like any birth).

## Revised 5 Dec, after the first races (why the books shrank)

The first races lost 5.9% while their trades beat holding: living costs were six times the
trading gains, the nursery had bred the genes for a world ~150x cheaper, a news read cost $2.50
in the book (its real price is about half a cent) and during a time-lapse the news was today's
headlines against a replayed day, and the LLM opened trades the genes did not propose (right 12 of
23 against 10 of 13 for the genes' own). So:

- **One cost model.** The book pays the nursery's costs (`DEFAULT_COSTS`): rent by the market hour
  and a thought, as shares of what it opened with; a swap pays the pool fee and its real gas. News
  costs its real price (0.05 HBAR at the HBAR price), and the seller earns the same.
- **No news in a time-lapse.** Live, only agents whose `newsTrust` gene is at least 0.3 buy it.
- **The genes decide, the LLM advises.** It is asked only about a trade the genes propose and may
  confirm it, make it smaller or veto it, never open or turn one around; if it fails, the genes'
  proposal stands. What evolution selects is what trades.
- **Turnover without bills.** With realistic costs nobody starves, so a full colony makes room the
  way a genetic algorithm does: at a season's end its worst trader goes and the winner breeds.
- **A child's on-chain body comes from the treasury** (half the starting endowment); its inheritance
  is half its parent's book.
- Agents think as often per market hour as the nursery bred them to (`dayTicks` from the time-lapse step).

## Revised 5 Dec evening, after race 2 (one agent won every season)

Race 2 beat holding (the three agents that traded led it by 6 to 8% over a replayed week), but
once the rally was over one swapper won every season. It had sold near the top once and sat in
cash since, and seasons were judged on the lead over holding since birth, so that one sell kept
winning. Each win split its book, from $1,000 down to $8, and each child it had was culled the
next season: every agent that never traded tied at exactly 0, and the newest came last in the tie.
Seven births, seven deaths, no evolution. So:

- **A season is won on that season.** Every book keeps a mark of where its trading and its
  "just holding" benchmark stood when the season began (`markPaper`); the season's lead is how much
  its trading grew against how much holding grew since (`seasonEdge`). A lead banked and sat on
  scores nothing. Marks reset at every season end, on a fresh season, and for a child at birth;
  a parent's mark halves with its book.
- **One child a season, from a book worth splitting.** A parent breeds at most once a season, and
  only if its book is worth at least half a founder's ($500), so no child is born with dust.
  (Before, a book grown past `birthAt` had a child every tick.)
- **The cull judges those who have had a season, the idle first.** When a full colony makes room,
  the worst season among agents at least a season old goes; level, the lower lead since birth,
  then fewer trades, then the older. Season leads are rounded to a millionth, so the float dust of
  charging rent and adding it back can't break a tie.
- The engine log names each death's cause and each season's winner.
- **Births before gas refunds.** A real testnet SaucerSwap swap uses ~911K gas (~1.75 HBAR), which
  the treasury refunds; in race 3's rally the refunds emptied it (~48 HBAR an hour) and births
  failed. The treasury now refunds gas only above a reserve of 1.5 founders' endowments, and owes
  the rest (`gasOwed`), paid with the agent's next refund once rent and deaths refill it.
- **Not trading is not racing.** Race 3 culled a child that traded and finished 0.1% behind
  holding while agents that had never traded in six market days sat safe at exactly 0%. An agent
  with no trade for two seasons (`lastTradeTick`) now makes room first, longest idle first; only
  then does the season's worst trader go.
- **Variation to select from.** Race 4's nursery, re-bred on 90 days with honest costs, learned
  that trading rarely is safest: all six founders had triggers above 3, nobody traded, nobody
  won, and with no winner there was no cull and no birth. A fresh race now starts with the
  nursery's three founders plus a quicker variation of each (half the trigger), so the race
  decides whether trading more pays; and a season nobody wins makes the agent idle longest (two
  seasons or more) give way to a newcomer, a variation on whoever traded best that season or a
  quicker variation on the champion.
  A newcomer that varies the season's best trader is recorded as that trader's child (a generation
  on, its ENS name nested under the parent's): it inherits genes, not money (its body comes from
  the treasury and it opens its own book).
- **Paper-only studies.** A real testnet swap burns ~1.2-1.75 HBAR of gas; races 4-5 used ~400
  testnet HBAR in 1.5 hours, so an overnight study of many generations runs with `PAPER_ONLY=1`:
  every decision, paper fill, birth, death and season is the same and on HCS, but no testnet swap
  is sent (trade events say `via: "paper only"`; the book pays a swap's gas, 1.2 HBAR). Races 2-5
  are the on-chain evidence; a paper-only race is labelled as such wherever its numbers are used.
- **Idle means three market days, not two.** In race 5 agents that won a season and then waited
  out a calm market were culled for it; two seasons punished patience and pushed the colony toward
  over-trading. An agent now makes room after three seasons without a trade.
- **Breed from skill, not luck.** A child is about as good as its parents on average (regression
  to the mean), so a season's win alone no longer earns one: the winner must also be ahead of
  holding over its whole life, and its child mixes its genes with the season's runner-up (when that
  one also beat holding this season): two parents, `parents: [winner, runner-up]`. Race 5 showed
  why: descendants matched founders season for season (+0.01% vs +0.50% a season).
- **A child's lazy twin is 50/50 at its birth.** Children were benchmarked against their inherited
  position: a parent sitting in cash led its 50/50 twin as HBAR fell while its child, in the same
  cash, scored nothing, so children trailed their own parents season for season (race 5: -0.50
  points, ahead in 30% of pairings) for a reason that had nothing to do with their genes. Every
  agent's twin is now its starting money held half and half from its start. Race 7 is the first race
  run this way; `race-report.py` compares each child with its own parent, the fairest test.

## Revised 6 Dec, after the offline study (docs/STUDY.md)

`colony/scripts/study.ts` runs this selection code over many out-of-sample windows of real HBAR
history beside a frozen twin (same founders, no births or deaths). On race 7's code, selection cost
4.7 points over 600 market hours. Taking it apart:

- **Founders and children trade by the same rules.** The big-move guardrail measured the testnet
  account even in paper-only races: founders hold testnet USDC, children none, so founders' buys
  became capital requests nobody answered overnight while children bought freely. A paper-only trade
  moves no real money, so the guardrail now applies to on-chain swaps only.
- **Market time in a replay.** The newest candle and a position's entry were stamped with the wall
  clock, so the planned-hold exit never fired in a replay. `TickDeps.now` carries the replayed hour.
- **A child keeps its position's entry.** It inherits half of its parent's position, so it takes the
  entry price and time too; its stop loss and take profit apply to what it inherited.
- **Patience is not a cause of death; no newcomers.** Culling the agent idle for three seasons (first
  in a full colony's cull, and to make room for a newcomer when nobody won) killed the nursery's
  patient strategies just before their move, and the newcomers were weaker: together about 3.6 points.
  A full colony now culls the season's worst trader; a season nobody wins passes without a birth or a
  death.

After the fixes, out of sample: the colony beats holding in 114 of 138 runs (+2.0% over 12 days to
+8.8% over 37), from its birth a season winner's child gains more than its own parent in 54-64% of
pairs, and selection is roughly break-even against the frozen founders (-0.2 to -1.5 points).
Day-to-day leads mean-revert (correlation -0.17 to -0.24 between consecutive seasons); 3- and 7-day
seasons, a larger colony, culling on lifetime lead and a weekly re-bred nursery were tried and did not
change that. Children are now compared with their parents from the child's birth (the lead each
gained over the same stretch), not season by season, which was unfair to a child in its birth season. Race 8 is the first live race on these rules.

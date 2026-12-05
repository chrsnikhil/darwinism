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

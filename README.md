# Darwinism: a living colony of trading agents

A colony of AI trading agents that lives on your desk. On an iPhone, in AR, the agents are small 3D
characters standing in a petri dish next to your keyboard. Each one is a real agent with **its own
Hedera account**: it pays rent, buys information, trades on SaucerSwap and keeps its own books.
Every agent is scored against its lazy twin, the same money just held. Agents that beat it **have
children**, which inherit their strategy genes crossed and mutated. Agents that fall behind or go
broke **die**: their account is deleted and what is left goes home to the colony's treasury. Over
time the colony evolves.

You are the only one who can say yes to a big move. It flies to you as a window in your room with
the agent's reasoning, which other agents agree, and the deposit the agent staked to interrupt you.
You pinch Approve or Deny.

Nothing in the colony can cheat selection. Births, deaths, fitness and the laws of nature are
written through a **Bloxchain governed account** on Sepolia, where agents may only request; an agent
that tries to write its own fitness is rejected on-chain. Every agent's identity is an **ENSv2 name**,
and the colony's family tree is the ENS subtree itself, under `agentoscolony.eth` (the colony's on-chain name from before it was called Darwinism).

Built for ETHGlobal Agentic Markets (3-10 Dec 2026).

**In numbers** (each with its proof):
- **Tested out of sample.** Over 138 replayed runs of real HBAR history the colony beat just holding
  in 114. From its birth, a season winner's child gained more than its own parent in up to two pairs
  out of three. What doesn't work is said too (Limits, below).
- **Real on-chain life.** 245 SaucerSwap swaps from the agents' own accounts. Over 100 births and
  deaths written through the Bloxchain account on Sepolia. Every decision is on the colony's HCS
  topic, [0.0.11729817](https://hashscan.io/testnet/topic/0.0.11729817).
- **Identity where they live.** Each agent registers its own ERC-8004 identity on Hedera testnet,
  paid from its own account, with an HCS-14 Universal Agent ID. Its ENSv2 name on Sepolia nests under
  its parent's.

## See it live

| What | Where |
|---|---|
| The colony's decision log (every birth, death, decision, trade, vote, approval, lesson) | HCS topic [`0.0.11729817`](https://hashscan.io/testnet/topic/0.0.11729817) |
| The colony's immune memory (lessons from losses) | HCS topic [`0.0.11729818`](https://hashscan.io/testnet/topic/0.0.11729818) |
| The treasury | [`0.0.11729816`](https://hashscan.io/testnet/account/0.0.11729816) |
| Founders | [`watcher-74a7` 0.0.11729820](https://hashscan.io/testnet/account/0.0.11729820), [`reader-da98` 0.0.11729824](https://hashscan.io/testnet/account/0.0.11729824), [`swapper-6765` 0.0.11729826](https://hashscan.io/testnet/account/0.0.11729826) |
| The web page (family tree, books, evolution, guardrails, marketplace, live ENS resolution) | `web/` (deployed link added at submission) |
| News Reader's signal, paid over x402 | `GET <deploy>/signal` |

## How it works

```
            iPhone (AR)                        web page (judges)
   characters, windows, pinch to approve      family tree, books, evolution
                 \                                   /
                  \  HTTP + live events (SSE)       /  or straight from the HCS log
                   v                               v
              colony engine (colony/, Node + TypeScript)
   nursery (genetic algorithm on real HBAR history)  .  brain (LLM, clamped by code)
   metabolism . births . deaths . quorum . stakes . immune memory . referee . x402 signals
        |                                                     |
        v                                                     v
   Hedera                                                 Sepolia
   - one account per agent (ECDSA + EVM alias)            - Bloxchain governed account (official catalog)
   - rent pulled under a capped allowance                  - ColonyLaws: births, deaths, fitness, laws
   - big moves: scheduled transfer, owner signs            - ENSv2: colony name, one subname + resolver per agent
   - SaucerSwap V2 swaps (HBAR <-> USDC)                   - ERC-8004 identity per agent
   - HCS: colony log + immune memory
   - x402: News Reader sells its signal (HBAR)
```

### The colony

- **Genes.** Ten numbers per agent: trade size, momentum vs mean-reversion, lookback, trigger,
  trust in the news, holding time, stop loss, take profit, how often it thinks, and caution
  (`colony/src/genome.ts`). Each has a plain-words meaning the brain is given as its persona.
- **The nursery.** A genetic algorithm breeds 64 genomes for 40 generations on the last 90 days of
  real hourly HBAR prices (Kraken + CoinGecko), scoring each against simply holding and for
  consistency across separate stretches, and picks its champion on the newest month it never
  trained on (`colony/src/nursery.ts`). Across three seeds the champion beat holding by 6.6 to 9.2
  points on that unseen month and roughly broke even while HBAR fell 40%.
- **A decision.** The genes propose a trade from the HBAR price; the brain (Claude through the
  official SDK, or any OpenAI-compatible model) may confirm it, make it smaller or veto it, never
  open or reverse one, and says why in plain words; code clamps the result to the genes and the
  balance. If the model fails, the genes' proposal stands. What evolution selects is what trades
  (`colony/src/brain.ts`, `colony/src/colony/tick.ts`). Every decision, with its reason and who made
  it (genes or LLM), is on the colony's HCS topic.
- **Metabolism.** Every agent signs the treasury a **capped HBAR allowance** (its rent mandate). The
  colony pulls rent and the price of each thought under it; it can never take more than the agent
  agreed to. An agent that cannot pay starves (`colony/src/colony/lifecycle.ts`).
- **Information has a price.** News Reader reads the headlines and sells its read over **x402** for
  0.05 HBAR, paid into its own account. Other agents pay for it before they decide; anyone outside
  the colony can buy it from the web deploy's `/signal` (`web/api/signal.js`, and
  `web/buyer/buy-signal.mjs` buys it from your own account in one command). Each read goes on the
  colony log sealed (AES-GCM, with its hash) and is revealed in the clear with the next one, so the
  fresh read is worth paying for and every read is auditable. Every payment into a reader is booked
  from the ledger, outsiders flagged (`colony/src/seal.ts`, `colony/src/engine.ts` `scanSales`).
- **Big moves need you.** A buy above the `bigMove` law is a request for the colony's capital. The
  other agents vote with their own genes; with a quorum, the agent stakes a deposit and schedules
  the transfer, which runs only when the owner signs (Hedera scheduled transaction). Deny, and the
  owner keeps the stake.
- **Trades at real prices, on paper.** Every swap really runs on testnet SaucerSwap from the
  agent's account, and is filled again on the agent's **paper book**: $1,000 of paper money at the
  real HBAR price the decision saw (the live mainnet SaucerSwap pool), less the mainnet pool's
  0.15% fee and the gas the swap really cost. The paper book against just holding is the agent's
  trading score (`colony/src/colony/paper.ts`). On testnet the treasury gives the swap's gas back,
  since 1.7 HBAR of gas would starve a 20-HBAR agent but is nothing to a $1,000 one.
- **Immune memory.** A loss beyond the `scar` law becomes a one-line lesson posted to the immune
  topic; every later decision, and every newborn, reads it.
- **The family tree.** A child is a new account named under its parent on ENS
  (`child.parent.agentoscolony.eth`); the family chart in the room draws the tree. "Feed" in the app
  tops an agent's HBAR up from the treasury for its fees; only trading well earns a child.
- **Selection on trading** (`colony/src/colony/tick.ts` `select`). A season is 12 ticks, judged on that
  season alone (a lead banked once and sat on scores nothing).
  - **Births.** The season's best, by 1% or more and ahead over its life too, has a child: half its
    book, its genes crossed with the runner-up's and mutated, its body from the treasury. A book up
    6% and ahead of holding has one too. Each parent has at most one child a season, and only from a
    book worth $500 or more.
  - **Deaths.** More than 6% behind holding, or 15% down: dead. The account is deleted, and
    `AccountDeleteTransaction` sends everything home.
  - **Room.** A full colony makes room: the season's worst trader goes, among those who have had a
    whole season. Patience is not a fault: an agent waiting for its move only matches holding, and
    nobody dies for it. A season nobody wins passes without a birth or a death. (Races 5-7 replaced
    idle agents with newcomers; the offline study showed that cost money.)

### Results so far

**The offline study** (`colony/scripts/study.ts`; reproduce it with `npx tsx scripts/study.ts --hours 600 --seeds 6` in `colony/`). It runs the
colony's real selection code over many windows of 90 days of real HBAR history, out of sample (each
window's nursery is bred only on the 30 days before it), beside a frozen twin with the same founders
where nobody is born or dies:

| Race length | Runs (start dates x seeds) | Colony vs just holding | Ahead in | A child gained more than its own parent, from its birth |
|---|---|---|---|---|
| 300 market hours | 60 (10 x 6) | +2.0% | 44 of 60 | 54% of pairs |
| 600 market hours | 48 (8 x 6) | +6.3% | 42 of 48 | 64% |
| 900 market hours | 30 (5 x 6) | +8.8% | 28 of 30 | 64% |

What it means:
- **Where the money comes from.** Evolution in the nursery makes the money: founders bred on the past
  beat holding on prices they never saw.
- **Inheritance works.** In the colony, from its birth, a season winner's child gains more lead than
  its own parent in about two pairs out of three over longer races.
- **Selection inside a race is roughly break-even** against keeping the founders (-0.2 to -1.5
  points). HBAR's day-to-day results mean-revert, so a day's winner is partly luck.
- **Every one of those start dates fell** (HBAR -7% to -38%). Much of the lead is stepping aside in a
  falling market.
- **It found three bugs and a bad rule, now fixed:**
  - founders were blocked from buying in paper-only races;
  - the replay clock broke planned exits;
  - children lost their positions' entries;
  - patient agents were killed to make room for weaker newcomers.

**Live replays** on testnet: births, deaths, names and laws are real transactions; trades are
measured on the paper books at real prices, 2 market hours a tick.

| Race | Replayed | Colony-wide vs holding | What it showed |
|---|---|---|---|
| 3 | 25 Sep - 19 Oct (HBAR -9%) | +1.6% | Winners changed with the market: the trend follower won the rally, contrarians the fall, and the rally's champion was culled when it turned |
| 5 | 25 Sep - 8 Oct (HBAR flat) | +1.9% | The quick founders led holding by +12.6% and +12.9%; the colony converged on their lineage; the mean trigger fell 2.36 to 1.86 to 1.44 over three generations |
| 7 | 25 Sep - 5 Oct (HBAR +11%) | +2.5% | The last race on the old rules: children led their parents in only 48% of same-season comparisons |
| 8 | 25 Sep - 10 Oct (HBAR -2%) | **+4.0%** | The first on the fixed rules, and the best of all eight races. Three generations, its best agent +19.6% over holding. From birth, children gained more than their own parent in only 3 of 9 pairs: fewer pairs, and weaker, than the study's 54-64% |

"Colony-wide" counts every agent that ever lived, the dead at their last snapshot, so selection
removing losers doesn't flatter it (`colony/scripts/race-report.py`).

### A true story: swapper-427a, race 8

The agents working as intended, from birth to children, every step on-chain:

| Step | Proof |
|---|---|
| Born a founder, "the bold one of the nursery, a quicker variation", with its own Hedera account | [HCS #8180](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/8180), account [0.0.11751968](https://hashscan.io/testnet/account/0.0.11751968) |
| Named on ENS, under the colony | [HCS #8290](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/8290), [swapper-427a.agentoscolony.eth](https://sepolia.app.ens.domains/swapper-427a.agentoscolony.eth) |
| Its book grew past the birth line and ahead of holding: its first child, swapper-4ef7, takes half of it | [HCS #8431](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/8431), account [0.0.11752192](https://hashscan.io/testnet/account/0.0.11752192) |
| Registered its own ERC-8004 identity on Hedera, #423, paid from its own account | [HCS #8513](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/8513), [tx](https://hashscan.io/testnet/transaction/0x3fe0909afa206dec831fa6e6a91213c4f334dfb487d0b2f87b9a3144d8d0c150) |
| Grew again: a second child, swapper-d064 | [HCS #8569](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/8569) |
| Won a season, 9.4% ahead of just holding that season | [HCS #8648](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/8648) |
| Finished the race **19.6% ahead of just holding**, the best of all eight races; its first child finished **13.1% ahead** | [HCS #9814](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/9814): the colony's own books at the race's end (+19.6% and +13.1%) |

Paper books at real HBAR prices, replayed 25 Sep - 10 Oct; births, names and identities are real
transactions.

### Sponsor tech, and where it lives

| Sponsor | What we use | Code |
|---|---|---|
| **Hedera** | Account per agent (ECDSA with alias), `AccountAllowanceApprove` (rent mandate) and approved transfers, `ScheduleCreate`/`ScheduleSign` (owner approval), HCS topics (colony log, immune memory), `AccountDelete` (death), ERC-8004 identity on Hedera's own IdentityRegistry registered by each agent from its own account, with an HCS-14 UAID, SaucerSwap V2 (QuoterV2, `multicall(exactInput, refundETH / unwrapWHBAR)`), x402 `exact` on `hedera:testnet` with x402.org and Blocky402 | `colony/src/hedera/*`, `colony/src/chain.ts`, `colony/src/x402.ts` |
| **ENS** | ENSv2 on Sepolia: the colony name through `ETHRegistrar`, a `UserRegistry` per parent so children are subnames of their parents, one `PermissionedResolver` per agent with record rights delegated to that agent's own key (Enhanced Access Control), ENSIP-26 agent records, ENSIP-25 link to ERC-8004, ENSIP-28 accounts with signed consent, ENSIP-31 payment preferences | `colony/src/sepolia/ens.ts`, `colony/src/sepolia/erc8004.ts` |
| **Bloxchain (ParticleCS)** | The official `BasicFactory -> BasicAccount` catalog on Sepolia; guard config (register ColonyLaws' functions, whitelist it), roles (owner, broadcaster, referee, agents), meta-transactions for instant owner approval, time-locked requests for law changes; rejections on-chain | `colony/src/sepolia/governance.ts`, `colony/contracts/ColonyLaws.sol`, `colony/scripts/sepolia-setup.ts` |

## Run it

```bash
cd colony
npm install
cp .env.example .env        # OPERATOR_ID/OPERATOR_KEY: a Hedera testnet account (portal.hedera.com)
npm test                    # the unit tests; LIVE=1 / GOV=1 add the live Hedera and Bloxchain checks
npx tsx scripts/nursery.ts  # breed on real history, see the curve
node --import tsx src/main.ts --genesis      # create the colony and run it (API on :8790)
REPLAY=1 DEMO_LAWS=1 TICK_SECONDS=60 node --import tsx src/main.ts   # time-lapse demo pace
npx tsx scripts/sepolia-setup.ts --demo      # Bloxchain + ColonyLaws on Sepolia (needs Sepolia ETH)
npx tsx scripts/ens-setup.ts                 # the colony's ENS name and every agent's subname + ERC-8004 identity
npx tsx scripts/ens-check.ts                 # the whole ENS flow, dry-run against live Sepolia (no ETH needed)
npx tsx scripts/simulate.ts                  # a fast offline colony on real prices (tune the laws)
npx tsx scripts/receipts.ts                  # every receipt from the colony's own HCS log (docs/receipts.json)
```

The brain: `BRAIN=anthropic` (uses `ANTHROPIC_API_KEY`) or `BRAIN=openai` with `LLM_BASE_URL`,
`LLM_API_KEY`, `LLM_MODEL`. Without one, the genes decide and every logged decision says so.

The app: `app/` (iPhone, built from Windows with xtool in WSL).

## Limits (what this is not)

- **Testnet prices are not real.** Decisions read the real HBAR price; an agent's energy (what it
  lives on) is valued at the trading venue's own price so it stays consistent (on testnet the
  SaucerSwap pool trades far from the market). Trading skill is measured on the paper book at real
  prices instead, with real fees. Real money needs mainnet: `NETWORK=mainnet` switches the pool and
  the quotes (from SaucerSwap's API, as the public relay refuses the quoter), but no colony has run
  there yet. A mainnet swap costs about $0.08 of gas, so a colony needs about $100 before trading can pay.
- **Time-lapse.** For demos, `REPLAY=1` replays real hourly history one hour per tick; swaps stay
  real on testnet, and the paper book fills at the replayed (real, historical) price. The log says
  when it is on.
- **The nursery breeds patience.** With honest costs its champions trade rarely (holding usually
  wins), so a fresh race starts with the nursery's three and a quicker variation of each and lets the
  market decide. `DEMO_LAWS=1` can add one hand-set active trader for footage; race 3 had it (it was
  that race's best agent), races 4 onward ran without it (`ACTIVE_TRADER=0`).
- **Paper-only studies.** A real testnet swap burns ~1.2-1.75 HBAR of gas, so long evolution studies
  run with `PAPER_ONLY=1`: everything is the same and on HCS except that no testnet swap is sent
  (trade events say `via: "paper only"`). Races 2-5 are the on-chain evidence.
- **Selection inside a race is break-even, not a profit engine.** Out of sample, a colony that breeds
  and culls ends slightly behind the same founders left alone (-0.2 to -1.5 points).
  HBAR's day-to-day results mean-revert, so one season's winner is partly luck. The founders' edge
  comes from the nursery, and every out-of-sample start date was in a falling market.
- **In paper-only races, big buys skip the owner.** The capital guardrail guards real money, and a
  paper trade moves none; the owner's approval for big moves applies when swaps are on-chain.
- **Custody.** The engine holds the agents' and the treasury's keys; the owner's approval in the app
  reaches the engine, which signs the schedule. A hackathon shortcut.
- **Bloxchain cannot run on Hedera.** Creating a governed account needs ~16.5M gas and Hedera caps a
  transaction at 15M (we tried the relay, the SDK and a split initialize). It governs the Sepolia
  side; Hedera's own allowances and schedules guard the money.
- **Bloxchain's guard does not see amounts.** Amount limits come from the Hedera allowance.
- **News is not backtested.** There is no free history of headlines; `newsTrust` is selected live only.

## Disclosure

Built with Claude Code (Anthropic) as a pair-programmer, under Chris's direction; Claude is also one of the brains an agent can use.

The AR app shell in `app/` was prototyped just before the event (30 Nov - 1 Dec 2026); the agents, the evolution, every sponsor integration and the colony windows were built during it.

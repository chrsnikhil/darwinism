# Agent OS: a living colony of trading agents

A colony of AI trading agents that lives on your desk. On an iPhone, in AR, the agents are small 3D
characters standing in a petri dish next to your keyboard. Each one is a real agent with **its own
Hedera account**: it pays rent, buys information, trades on SaucerSwap and keeps its own books.
Agents that earn more than they burn **have children**, which inherit their strategy genes with
small mutations. Agents that starve **die**: their account is deleted and what is left goes home
to the colony's treasury. Over time the colony evolves.

You are the only one who can say yes to a big move. It flies to you as a window in your room with
the agent's reasoning, which other agents agree, and the deposit the agent staked to interrupt you.
You pinch Approve or Deny.

Nothing in the colony can cheat selection. Births, deaths, fitness and the laws of nature are
written through a **Bloxchain governed account** on Sepolia, where agents may only request; an agent
that tries to write its own fitness is rejected on-chain. Every agent's identity is an **ENSv2 name**,
and the colony's family tree is the ENS subtree itself.

Built for ETHGlobal Agentic Markets (3-10 Dec 2026).

## See it live

| What | Where |
|---|---|
| The colony's decision log (every birth, death, decision, trade, vote, approval, lesson) | HCS topic [`0.0.11729817`](https://hashscan.io/testnet/topic/0.0.11729817) |
| The colony's immune memory (lessons from losses) | HCS topic [`0.0.11729818`](https://hashscan.io/testnet/topic/0.0.11729818) |
| The treasury | [`0.0.11729816`](https://hashscan.io/testnet/account/0.0.11729816) |
| Founders | [`watcher-74a7` 0.0.11729820](https://hashscan.io/testnet/account/0.0.11729820), [`reader-da98` 0.0.11729824](https://hashscan.io/testnet/account/0.0.11729824), [`swapper-6765` 0.0.11729826](https://hashscan.io/testnet/account/0.0.11729826) |
| The web page (family tree, books, evolution, guardrails) | `web/` (deployed link in SUBMISSION.md) |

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
- **A decision.** The genes propose; the brain (Claude through the official SDK, or any
  OpenAI-compatible model) decides with a reason; code clamps the result to the genes and the
  balance. "The model picks, code decides" (`colony/src/brain.ts`, `colony/src/colony/tick.ts`).
- **Metabolism.** Every agent signs the treasury a **capped HBAR allowance** (its rent mandate). The
  colony pulls rent and the price of each thought under it; it can never take more than the agent
  agreed to. An agent that cannot pay starves (`colony/src/colony/lifecycle.ts`).
- **Information has a price.** News Reader reads the headlines and sells its read over **x402** for
  0.05 HBAR. Other agents pay for it from their own accounts before they decide; anyone outside the
  colony can buy it too (`colony/src/x402.ts`).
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
- **The owner can feed.** "Feed" sends an agent enough HBAR from the treasury to pass its birth
  line; at the next tick it has a child (a new account, half its HBAR, mutated genes), named under
  its parent on ENS (`child.parent.agentoscolony.eth`). The family chart in the room draws the tree.
- **Selection.** The referee values every agent at the venue's price, kills the starving
  (`AccountDeleteTransaction` sends everything home), lets the rich reproduce (a new account, half
  the parent's HBAR and USDC, mutated or crossed-over genes), and calls immigrants from the nursery
  when the colony is too small.

### Sponsor tech, and where it lives

| Sponsor | What we use | Code |
|---|---|---|
| **Hedera** | Account per agent (ECDSA with alias), `AccountAllowanceApprove` (rent mandate) and approved transfers, `ScheduleCreate`/`ScheduleSign` (owner approval), HCS topics (colony log, immune memory), `AccountDelete` (death), SaucerSwap V2 (QuoterV2, `multicall(exactInput, refundETH / unwrapWHBAR)`), x402 `exact` on `hedera:testnet` with x402.org and Blocky402 | `colony/src/hedera/*`, `colony/src/chain.ts`, `colony/src/x402.ts` |
| **ENS** | ENSv2 on Sepolia: the colony name through `ETHRegistrar`, a `UserRegistry` per parent so children are subnames of their parents, one `PermissionedResolver` per agent with record rights delegated to that agent's own key (Enhanced Access Control), ENSIP-26 agent records, ENSIP-25 link to ERC-8004, ENSIP-28 accounts with signed consent, ENSIP-31 payment preferences | `colony/src/sepolia/ens.ts`, `colony/src/sepolia/erc8004.ts` |
| **Bloxchain (ParticleCS)** | The official `BasicFactory -> BasicAccount` catalog on Sepolia; guard config (register ColonyLaws' functions, whitelist it), roles (owner, broadcaster, referee, agents), meta-transactions for instant owner approval, time-locked requests for law changes; rejections on-chain | `colony/src/sepolia/governance.ts`, `colony/contracts/ColonyLaws.sol`, `colony/scripts/sepolia-setup.ts` |

## Run it

```bash
cd colony
npm install
cp .env.example .env        # OPERATOR_ID/OPERATOR_KEY: a Hedera testnet account (portal.hedera.com)
npm test                    # 52 unit tests; LIVE=1 / GOV=1 add the live Hedera and Bloxchain checks
npx tsx scripts/nursery.ts  # breed on real history, see the curve
node --import tsx src/main.ts --genesis      # create the colony and run it (API on :8790)
REPLAY=1 DEMO_LAWS=1 TICK_SECONDS=60 node --import tsx src/main.ts   # time-lapse demo pace
npx tsx scripts/sepolia-setup.ts --demo      # Bloxchain + ColonyLaws on Sepolia (needs Sepolia ETH)
npx tsx scripts/ens-setup.ts                 # the colony's ENS name and every agent's subname + ERC-8004 identity
npx tsx scripts/ens-check.ts                 # the whole ENS flow, dry-run against live Sepolia (no ETH needed)
npx tsx scripts/simulate.ts                  # a fast offline colony on real prices (tune the laws)
npx tsx scripts/receipts.ts                  # docs/receipts.md from the colony's own HCS log
```

The brain: `BRAIN=anthropic` (uses `ANTHROPIC_API_KEY`) or `BRAIN=openai` with `LLM_BASE_URL`,
`LLM_API_KEY`, `LLM_MODEL`. Without one, the genes decide and every logged decision says so.

The app: `app/` (iPhone, built from Windows with xtool in WSL; see `app/README.md`).

## Limits (what this is not)

- **Testnet prices are not real.** Decisions read the real HBAR price; an agent's energy (what it
  lives on) is valued at the trading venue's own price so it stays consistent (on testnet the
  SaucerSwap pool trades far from the market). Trading skill is measured on the paper book at real
  prices instead, with real fees. Real money needs mainnet, which is one environment variable away;
  a mainnet swap costs about $0.08 of gas, so a colony needs about $100 before trading can pay.
- **Time-lapse.** For demos, `REPLAY=1` replays real hourly history one hour per tick; swaps stay
  real on testnet, and the paper book fills at the replayed (real, historical) price. The log says
  when it is on.
- **Demo pace keeps one active trader** (acts on a 0.8% move, thinks often) so trades happen within
  minutes; the nursery's champions are patient, because trading costs fees and holding usually wins.
- **Custody.** The engine holds the agents' and the treasury's keys; the owner's approval in the app
  reaches the engine, which signs the schedule. A hackathon shortcut.
- **Bloxchain cannot run on Hedera.** Creating a governed account needs ~16.5M gas and Hedera caps a
  transaction at 15M (we tried the relay, the SDK and a split initialize). It governs the Sepolia
  side; Hedera's own allowances and schedules guard the money.
- **Bloxchain's guard does not see amounts.** Amount limits come from the Hedera allowance.
- **News is not backtested.** There is no free history of headlines; `newsTrust` is selected live only.

## Disclosure

The AR shell in `app/` predates the event and is the first commit, disclosed in `PRE-EVENT.md`.
Everything after it was written during the event. How AI tools were used: `AI.md`.

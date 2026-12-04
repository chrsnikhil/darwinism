# Agent OS: a living colony of trading agents

Design for ETHGlobal Agentic Markets (3-10 Dec 2026). Written 4 Dec 2026 from the design
conversation with Chris (summarised in "Decisions"); the builder is Claude Code working for Chris.

## 1. What it is

A colony of AI trading agents that lives on your desk. On an iPhone, in AR, the agents are small
3D characters standing in a petri dish next to your keyboard. Each one is a real agent with its own
Hedera account: it eats (a daily HBAR allowance from your treasury), pays rent, buys information,
trades on SaucerSwap and keeps its own books. Agents that earn more than they burn have children,
which inherit their strategy genes with small mutations. Agents that starve die: their account is
deleted and what is left goes home to your treasury. Over the week the colony evolves.

You are the only thing that can say yes to a big move. A big move flies to you as a window in your
room with the agent's reasoning, which other agents agree, and the deposit the agent put up to
interrupt you. You pinch Approve or Deny.

Nothing in the colony can cheat selection: fitness, births, deaths and the "laws of nature" are
written through a Bloxchain governed account on Sepolia, where agents may only request, and an
agent trying to write its own fitness is rejected on-chain. Every agent's identity is an ENSv2
name; the colony's family tree is literally the ENS subtree (`scout.watcher.<colony>.eth`).

**Why:** Chris wants an unconventional project that wins sponsor prizes. His wins follow a pattern
(see `user-ethglobal-track-record`): the paying sponsor is the core mechanic, the story is "the
agent can't steal", proof anyone can check, an executor plus an independent check, and giving
back to the sponsor. This design follows it, with Hedera as the deep core.

## 2. Tracks and how we meet them

| Track | Prize | Core of our fit |
|---|---|---|
| Hedera: Smartest DeFi Agent | $7K (4/2/1) | LLM agents decide and swap on SaucerSwap; guardrails (allowances, scheduled approvals, quorum), HCS decision log, competing agents, x402-paid data, ERC-8004 identity |
| Hedera: Most Profitable Agent | $7K (4/2/1) | Every agent has its own account and books; metabolism is the ledger; "adaptive agent that shuts down gracefully" is our death; News Reader sells signals over x402 to outsiders |
| ENS: AI agents with ENSv2 | $5K (2/1.5/1/0.5K) | The evolutionary loop the brief asks for; per-agent resolvers with delegated record rights; ENSIP-25/26/28/31 records; live web page |
| ParticleCS: Bloxchain | $1.75K (1/0.5/0.25K) | Multi-actor governed accounts (you, Ledger recovery, relayer, referee, agents); per-agent accounts; allowed / held / rejected flows |

Partner cap is assumed to be 3 (Mumbai rule): Hedera (both tracks count as one), ENS, Bloxchain.
Uniswap is out.

## 3. Decisions (Chris's, and calls made for him)

Chris decided: Agent OS in AR on iPhone; the evolution twist; Hedera as the all-in core; Bloxchain
strengthened as "referee of natural selection"; the UI flow in section 8.

Calls made by the builder while Chris was away (each can be overruled):
- **Habitat:** a petri dish on the desk, not free roaming. Keeps the colony findable on camera.
- **Evolution changes numbers, the LLM decides.** Genes are numbers; an LLM makes each live trade
  decision, shaped by the genes. LLM-rewritten strategies are a stretch goal.
- **Per-agent Bloxchain accounts:** yes (Sepolia gas is ~0.0004 gwei, a mint costs ~0.00003 ETH).
- **Network:** build and test on Hedera testnet; the engine switches to mainnet with one env var.
  Real money only with Chris's OK. The nursery always uses real (mainnet/Kraken) prices.
- **LLM provider:** pluggable (Anthropic or any OpenAI-compatible API such as Groq). Without a key
  the brain falls back to the gene policy and says so in every decision it logs.
- **Team:** assumed solo.
- **Repo:** `Desktop/agent-os`, local git; pushing it public waits for Chris.

## 4. Architecture

```
iPhone AR app (app/)            web page (web/, Vercel)
   |  HTTP + SSE                   |  reads chains directly + engine API when up
   v                               v
colony engine (colony/, Node 22 + TypeScript, runs on the laptop or any host)
   |-- brain: LLM decisions (provider-agnostic), news scoring
   |-- nursery: genetic algorithm over real HBAR price history
   |-- metabolism, births, deaths, quorum, stakes, immune memory
   |-- referee: computes fitness, the only writer of fitness/births/deaths
   |-- x402 signal service (News Reader's paid endpoint)
   v
Hedera (testnet | mainnet): treasury + one account per agent, HBAR allowances, scheduled
   transactions for approvals, HCS topics (colony log, immune memory), SaucerSwap V2 swaps,
   x402 settlement.
Sepolia: ENSv2 colony name + one subname and PermissionedResolver per agent, ERC-8004 identity,
   Bloxchain colony account + per-agent accounts + ColonyLaws registry contract.
```

## 5. The colony

### Genome (10 genes, all numbers, each with a range)
| Gene | Range | Meaning |
|---|---|---|
| `size` | 0.05-0.5 | fraction of free energy per trade |
| `trend` | -1..1 | -1 mean-revert, +1 follow momentum |
| `lookback` | 1-24 h | window for the momentum signal |
| `trigger` | 0.2-4 % | move needed before acting |
| `newsTrust` | 0-1 | weight of News Reader's signal |
| `hold` | 1-48 h | target holding time |
| `stop` | 1-10 % | stop loss |
| `take` | 1-15 % | take profit |
| `thinkRate` | 4-96 /day | how often it thinks (each thought costs energy) |
| `caution` | 0-1 | how readily it escalates to quorum and to you |

The DNA string is the genes rounded and hashed; it is written to HCS at birth and to the agent's
ENS records. **Phenotype:** the body tint comes from the genome; children of two lineages mix
their parents' colours; the species (Watcher, News Reader, Swapper) is inherited from the founder.

### Metabolism (energy = the agent's own balance, valued in HBAR at real prices)
- **Food:** the treasury grants each agent an HBAR allowance; the agent pulls its daily ration.
- **Rent:** every tick an agent pays rent (law of nature) to the treasury.
- **Thinking:** every LLM decision costs a fixed fee paid to the treasury's compute pool.
- **Data:** agents buy News Reader's signal over x402.
- **Trading:** swaps on SaucerSwap V2 (HBAR <-> USDC).
All of it is real transactions; the agent's HCS ledger mirrors them.

### Birth, death, selection
- **Birth:** energy above `birthAt` (law) -> the referee creates a child: new Hedera account
  (ECDSA alias), half the parent's energy, genes = mutate(parent) or crossover(parent, best other);
  ENS name under the parent; ERC-8004 entry; Bloxchain account. Population cap (law), default 8.
- **Death (apoptosis):** energy below `dieAt`, or a broken rule -> `AccountDeleteTransaction` with
  the treasury as transfer account (all remaining HBAR goes home), tokens swept first; ENS records
  marked dead; the character sinks into the dish.
- **Immigration:** when the population is below the minimum, the nursery's current champion is born.

### Nursery (the fast loop)
A genetic algorithm (population 64, tournament selection, uniform crossover, Gaussian mutation)
over real HBAR/USD hourly history (Kraken + CoinGecko). Fitness = return after fees, rent and
thinking costs, minus a drawdown penalty. Walk-forward: tuned on the older window, scored on the
newest window it never saw. It runs every few hours; its best-of-generation curve is the chart in
the app and on the web page. News is not in the backtest (no history of headlines); `newsTrust` is
selected live only. This is stated in the README.

### A live decision
1. The gene policy reads price context and proposes buy / sell / hold and a size.
2. The brain (LLM) gets the proposal, News Reader's signal, its books, the colony's antibodies and
   a persona built from its genes; it returns JSON `{action, size, confidence, reason, escalate}`.
3. Code clamps the result to the genes and the laws ("the model picks, code decides").
4. Small moves inside the agent's own balance execute immediately (SaucerSwap).
5. Big moves (above `bigMove` law or `caution`): **quorum** - other agents score the same idea with
   their own policy; if enough agree, the agent posts a **stake** to the treasury and the treasury
   creates a **scheduled transfer** of the extra capital, which only runs when you sign.
   Deny -> you keep the stake. Approve and profit -> stake back plus a bonus.
6. Every step is a message on the colony HCS topic.

### Immune memory
When a trade loses more than `scar` (law), the brain writes a one-line antibody ("don't buy into a
listing rumour from one source"); it is posted to the immune topic and included in every later
decision. Newborns read the whole topic.

### Laws of nature (on-chain, Sepolia `ColonyLaws` contract, owned by the Bloxchain colony account)
`rent, thinkFee, birthAt, dieAt, bigMove, maxPop, minPop, mutation, scar`. Changing a law is a held
action (time-lock) that only the owner can approve; an agent may propose, never apply.

## 6. On-chain map

### Hedera
- Treasury account (created for the colony; operator funds it).
- Agent accounts: ECDSA with EVM alias (so they can also sign EIP-712 consent for ENSIP-28).
- `AccountAllowanceApproveTransaction` treasury -> agent (food).
- `ScheduleCreateTransaction` / `ScheduleSignTransaction` for big moves.
- HCS topics: `colony` (births, deaths, decisions, trades, books, fitness, votes, stakes) and
  `immune` (antibodies). JSON messages with `v`, `kind`, `agent`, `at`.
- SaucerSwap V2: QuoterV2 + SwapRouter `multicall(exactInput, refundETH)`; token association first.
- x402 (`@x402/hedera`): News Reader's `/signal` endpoint, paid in USDC; facilitators x402.org and
  Blocky402.

### Sepolia
- ENSv2: the colony name registered through `ETHRegistrar` (paid in MockUSDC); a `UserRegistry`
  subregistry; one `PermissionedResolver` per agent (record rights scoped to that agent).
  Records: `agent-context`, `agent-endpoint[web]`, `agent-endpoint[mcp]` (when live), `dna`,
  `generation`, `parents`, `fitness`, `status`, ENSIP-25 `agent-registration[...]`, ENSIP-28
  `accounts[295]` + consent, ENSIP-31 `payment-preference`.
- ERC-8004 IdentityRegistry `0x8004A818BFB912233c491871b3d84c89A494BD9e`.
- Bloxchain (official createx-v1.1.0 catalog): colony account (owner = colony owner key, recovery =
  Chris's Ledger `0x8f12...A1B1`, broadcaster = relayer) and one account per agent. Roles: REFEREE
  (sign request-and-approve on `ColonyLaws.recordFitness/recordBirth/recordDeath` and the ENS
  calls), AGENT (request-only, time-locked, on `proposeLaw`). Rejected demos: an agent calling
  `recordFitness` (`NoPermission`), an agent touching another agent's resolver
  (`TargetNotWhitelisted`).

## 7. Engine API (for the app and the web page)
`GET /state` (agents, genes, energy, books, lineage, laws, nursery curve), `GET /events` (SSE:
trade, birth, death, antibody, approval, blocked, vote), `POST /approve/:id`, `POST /deny/:id`,
`POST /laws` (propose), `POST /genesis`, `GET /signal` (x402-paid). Approvals are signed by the
treasury key the engine holds (custodial for the hackathon, stated in Limits).

## 8. App flow (iPhone, AR)
1. Boot -> look at the desk -> place the petri dish.
2. Genesis window (first run): colony name, daily food, laws -> one pinch -> eggs hatch (founders).
3. At rest: agents wander the dish with energy bars; wall widgets Vitals and Fitness.
4. In-room events: trade (coin flip + bubble), birth (glow, split, child), death (grey, sink,
   coins home), antibody (shield ripple), blocked (red pill with explorer link).
5. Look at an agent -> card with DNA / Books / Thinking tabs.
6. Approval window: who, what, why, quorum, stake, Bloxchain pre-check; Approve / Deny; held
   actions show a countdown.
7. Home: Colony (Agents, Family tree, Nursery, Laws), Market (who buys our signals), Activity,
   Record, Settings. YouTube and the portal are hidden.

## 9. Web page (judges' live link)
Static site on Vercel. Reads the HCS topics from the mirror node and the ENS records from Sepolia
(so it works even when the engine is off), plus the engine API when reachable: family tree, every
agent's genes and books, the fitness curve, and the allowed / held / rejected log with links to
HashScan and Etherscan.

## 10. Limits (stated in the README)
- The engine holds the treasury key and signs approvals that come from the app.
- Testnet prices are not real; on testnet the books show it. Real fitness needs mainnet.
- Bloxchain cannot run on Hedera (15M gas cap); it governs the Sepolia side only.
- Hedera money limits come from allowances, not from Bloxchain (its guard does not see amounts).
- News is not backtested.

## 11. Out of scope
Uniswap, breeding by hand (stretch), LLM-rewritten strategies (stretch), the MCP endpoint
(stretch), mainnet ENS.

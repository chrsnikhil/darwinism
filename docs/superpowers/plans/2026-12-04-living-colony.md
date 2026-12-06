# Living Colony Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Agent OS's living colony for ETHGlobal Agentic Markets by 10 Dec 2026: an evolving
colony of LLM trading agents on Hedera, governed on Sepolia (Bloxchain + ENSv2), shown in the
iPhone AR app and on a public web page.

**Architecture:** A Node/TypeScript engine (`colony/`) owns the colony: the nursery (a genetic
algorithm over real price history), the live tick (policy -> LLM brain -> quorum -> trade or
approval) and every chain call. The AR app (`app/`) and the web page (`web/`) are views over the
engine API and the chains. Pure logic is unit tested with fakes; chain code has live tests gated
by `LIVE=1`.

**Tech Stack:** Node 22, TypeScript via `tsx`, `node --test`; `@hiero-ledger/sdk` 2.91.0,
`@x402/core` + `@x402/hedera` 2.30.0, `ethers` 6, `viem` 2.58, `@bloxchain/sdk` 2.0.2 +
`@bloxchain/contracts` 2.0.0, `solc` 0.8.28 (npm) for `ColonyLaws.sol`; Swift 6 / RealityKit via
xtool in WSL for the app; plain HTML + ES modules for the web page.

**Spec:** `docs/design.md`

## Global Constraints

- Hedera testnet by default; `NETWORK=mainnet` switches everything. Never spend mainnet funds in tests.
- Secrets only from `colony/.env` (gitignored); keys never printed or logged; generated agent keys live in `colony/data/keys.json` (gitignored).
- Every on-chain event is mirrored to HCS as JSON `{v:1, kind, agent, at, ...}`; `kind` is one of `genesis, birth, death, decision, trade, vote, stake, approval, antibody, fitness, books, blocked, law`.
- "The model picks, code decides": nothing the LLM returns can exceed the agent's genes, its balance, or the laws.
- No emojis anywhere (code, UI, docs). Commits are plain messages with no AI attribution trailers.
- Pre-event code: the AR shell in `app/` (30 Nov - 1 Dec), declared in the README's Disclosure; all later work is new.
- Laws defaults: `rent 0.02 HBAR/tick, thinkFee 0.01, birthAt 1.6x start energy, dieAt 0.4x, bigMove 25 HBAR, maxPop 8, minPop 3, mutation 0.15, scar 3%`; start energy 20 HBAR; tick 120 s in demo mode.

## Review Focus

- An agent holding USDC/SAUCE dies: Hedera refuses `AccountDelete` while it holds tokens, so death must swap or transfer tokens home and dissociate first, then delete. (Test in Task 5.)
- The LLM returns malformed JSON, a size above `genes.size`, or "buy" with no balance: the decision clamps or becomes `hold` with the reason recorded; it never throws out of the tick. (Test in Task 4.)
- The engine restarts mid-life: state reloads from `data/state.json`; no duplicate births; a pending schedule is reconciled from `ScheduleInfoQuery`. (Test in Task 5.)
- The mirror node or Hashio answers 429 / times out: calls retry with backoff and the tick logs and continues. (Test in Task 3.)
- A swap fails on slippage or thin liquidity (`minOut`): the trade is recorded as failed, balances are re-read from chain, and books do not drift. (Test in Task 6.)

---

### Task 1: Engine scaffold, genome and nursery

**Files:**
- Create: `.gitattributes` (`* text=auto eol=lf`), `colony/package.json`, `colony/tsconfig.json`, `colony/.env.example`
- Create: `colony/src/rng.ts`, `colony/src/genome.ts`, `colony/src/policy.ts`, `colony/src/nursery.ts`, `colony/src/market/prices.ts`, `colony/scripts/nursery.ts`
- Test: `colony/test/genome.test.ts`, `colony/test/nursery.test.ts`

**Interfaces:**
- Produces: `type Genes = {size,trend,lookback,trigger,newsTrust,hold,stop,take,thinkRate,caution: number}`; `GENE_SPECS: Record<keyof Genes,{min,max,sigma}>`; `rng(seed:number): () => number`; `randomGenes(r)`, `mutate(g, rate, r)`, `crossover(a, b, r)`, `dnaHash(g): string` (8 hex chars), `tint(g, species): [r,g,b]`
- Produces: `type Candle = {t:number, o,h,l,c:number}`; `fetchHistory(days:number): Promise<Candle[]>` (Kraken 1h OHLC HBARUSD, CoinGecko hourly to extend, deduped by `t`, cached in `data/history.json`)
- Produces: `type Proposal = {action:'buy'|'sell'|'hold', size:number, why:string}`; `propose(g, candles, pos:{hbar,usd}, news:number): Proposal`
- Produces: `evaluate(g, candles, costs:{feePct, rentPerHour, thinkCost}): {fitness, ret, maxDD, trades}`; `evolve(opts:{candles, pop, gens, seed, costs}): {best: Genes, curve: {gen,best,mean,valBest}[]}` with walk-forward (last 25% of candles is validation)

- [ ] **Step 1: Write failing tests** - `genome.test.ts`: `mutate` keeps every gene inside `GENE_SPECS`; same seed gives same genes; `dnaHash` stable and 8 hex chars; `crossover` takes each gene from a parent. `nursery.test.ts`: on a synthetic rising sine series `evolve({gens:15,pop:32,seed:1})` returns `curve[14].best >= curve[0].best`; `evaluate` charges `thinkRate*thinkCost` per day (a genome with thinkRate 96 scores lower than an identical one with 4 on a flat series).
- [ ] **Step 2: Run** `cd colony && npm test` - expect failures (modules missing).
- [ ] **Step 3: Implement** the modules above. Tournament size 3, elitism 2, uniform crossover, Gaussian mutation scaled by `sigma`, drawdown penalty `fitness = ret - 0.5*maxDD`.
- [ ] **Step 4: Run** `npm test` - PASS. Then `npx tsx scripts/nursery.ts --days 90 --gens 40` prints a rising best-of-generation curve and writes `data/nursery.json`.
- [ ] **Step 5: Commit** `colony: genome, gene policy and the nursery GA over real HBAR history`

### Task 2: LLM brain

**Files:**
- Create: `colony/src/llm.ts`, `colony/src/brain.ts`, `colony/src/market/news.ts`
- Test: `colony/test/brain.test.ts`

**Interfaces:**
- Consumes: `Genes`, `Proposal` (Task 1)
- Produces: `type LLM = (system:string, user:string) => Promise<string>`; `makeLLM(cfg): LLM | null` (Anthropic Messages API when `ANTHROPIC_API_KEY`; OpenAI-compatible when `LLM_BASE_URL`+`LLM_API_KEY`; null otherwise)
- Produces: `type Decision = {action, size, confidence, reason, escalate:boolean, by:'llm'|'genes'}`; `decide(llm, ctx:{name, species, genes, proposal, news:{score,why}, books, antibodies:string[], laws}): Promise<Decision>`; `scoreNews(llm, headlines:string[]): Promise<{score:number, why:string}>` (score -1..1); `fetchHeadlines(): Promise<{title,source,at}[]>` (CoinDesk, Cointelegraph, Decrypt RSS; Hedera/HBAR first)

- [ ] **Step 1: Write failing tests** with a fake `LLM`: valid JSON passes through; `size` above `genes.size` is clamped to `genes.size`; garbage text gives `{action:'hold', by:'genes'}` with `reason` starting "brain unavailable"; `llm === null` returns the proposal with `by:'genes'`; the persona text contains each gene's plain-words meaning (e.g. "you follow momentum" for `trend > 0.3`).
- [ ] **Step 2: Run** - fail. **Step 3: Implement.** JSON extracted from the first `{...}` block; 20 s timeout; no retries inside a tick.
- [ ] **Step 4: Run** - pass. **Step 5: Commit** `colony: provider-agnostic LLM brain with clamped decisions and news scoring`

### Task 3: Hedera primitives

**Files:**
- Create: `colony/src/config.ts`, `colony/src/hedera/net.ts`, `hedera/accounts.ts`, `hedera/allowance.ts`, `hedera/schedule.ts`, `hedera/hcs.ts`, `hedera/saucer.ts`, `colony/src/retry.ts`
- Test: `colony/test/retry.test.ts`, `colony/test/hedera.live.test.ts` (skipped unless `LIVE=1`)

**Interfaces:**
- Produces: `cfg` (zod-parsed env: `NETWORK, OPERATOR_ID, OPERATOR_KEY, PORT, TICK_SECONDS, ...`); `retry(fn, {tries:4, baseMs:500})` (retries on 429/5xx/timeouts)
- Produces: `createAgentAccount(hbar:number): Promise<{id, evm, key}>`; `deleteAccount(acct, toId)`; `balances(id): Promise<{hbar, tokens: Record<string,number>}>`
- Produces: `grantFood(treasury, agentId, hbar)`, `pullFood(agent, hbar)`
- Produces: `proposeTransfer(fromTreasury, toId, hbar, memo): Promise<scheduleId>`; `signSchedule(id)`; `scheduleStatus(id): Promise<'pending'|'executed'|'deleted'|'expired'>`
- Produces: `createTopic(memo, submitKey?)`, `publish(topicId, msg:object)`, `readTopic(topicId, sinceSeq?)`
- Produces: `TOKENS[network]` (WHBAR, USDC), `quote(amountIn, path)`, `associate(agent, tokenId)`, `swap(agent, {from:'HBAR'|'USDC', amount, minOut}): Promise<{ok, out, tx, fee, error?}>` (V2 router `multicall(exactInput, refundETH)` for HBAR in; `exactInput` + approve for USDC in); mainnet quotes come from pool `sqrtRatioX96` (api.saucerswap.finance) because the public relay blacklists the quoter

- [ ] **Step 1: Write failing tests** - `retry`: 2 failures with status 429 then success returns the value after 2 waits; a 400 is not retried. Live: create agent, grant 5 HBAR food, pull 2 (ok) and 4 (`AMOUNT_EXCEEDS_ALLOWANCE`), schedule 1 HBAR, sign, status `executed`, topic publish + read back, swap 1 HBAR -> USDC on testnet pool 91, delete the agent with the treasury as transfer account after tokens are sent home.
- [ ] **Step 2-4:** run, implement, run (`LIVE=1 npm test` for live).
- [ ] **Step 5: Commit** `colony: Hedera accounts, allowances, scheduled approvals, HCS and SaucerSwap`

### Task 4: Colony state, metabolism and lifecycle

**Files:**
- Create: `colony/src/colony/state.ts`, `colony/laws.ts`, `colony/metabolism.ts`, `colony/lifecycle.ts`, `colony/src/chain.ts` (the adapter interface + live implementation over Task 3), `colony/test/fake-chain.ts`
- Test: `colony/test/lifecycle.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 3
- Produces: `type Agent = {name, species:'watcher'|'reader'|'swapper', genes, dna, gen, parents:string[], hederaId, evm, born, died?, cause?, ens?}`; `type Colony = {treasuryId, topics:{colony,immune}, agents:Agent[], laws:Laws, startEnergy, nursery?}`; `load(): Colony`, `save(c)` (`data/state.json`, atomic write)
- Produces: `interface Chain` (the subset of Task 3 the colony uses) and `liveChain`, `fakeChain` (in-memory balances, schedules, topic)
- Produces: `energyOf(agent, chain, hbarUsd): Promise<number>` (HBAR + USDC/price); `chargeRent(agent)`, `chargeThink(agent)`
- Produces: `birth(colony, parent, mate?): Promise<Agent>` (name = `<species-word>-<dna4>`, energy split, mutate/crossover, publish `birth`); `death(colony, agent, cause): Promise<void>` (sweep tokens -> dissociate -> delete -> publish `death`); `immigrate(colony)`

- [ ] **Step 1: Write failing tests** on `fakeChain`: birth halves the parent's energy and child genes differ from the parent's in at least one gene; death of an agent holding USDC sends tokens home before deleting (fake records the order) and the treasury balance rises by the remainder; population never exceeds `maxPop`; `load` after `save` round-trips and a second `birth` call for the same parent in the same tick is refused.
- [ ] **Step 2-4:** run, implement, run.
- [ ] **Step 5: Commit** `colony: agents with metabolism, births and deaths`

### Task 5: The live tick (decide, quorum, stake, approval, immune memory)

**Files:**
- Create: `colony/src/colony/quorum.ts`, `colony/approvals.ts`, `colony/immune.ts`, `colony/referee.ts`, `colony/tick.ts`, `colony/src/events.ts`
- Test: `colony/test/tick.test.ts`

**Interfaces:**
- Consumes: Tasks 1-4
- Produces: `vote(idea:Proposal, voters:Agent[], candles): {yes:string[], no:string[]}`; `type Approval = {id, agent, idea, reason, quorum, stake, scheduleId, status:'pending'|'approved'|'denied'|'expired', createdAt}`; `approve(id)`, `deny(id)`
- Produces: `bus` (EventEmitter, one event per HCS message kind) and `emit(kind, payload)` which also publishes to HCS
- Produces: `tick(colony, deps:{chain, llm, prices, news}): Promise<TickReport>` and `fitness(agent, chain, price)`; the referee runs births/deaths after the decisions

- [ ] **Step 1: Write failing tests** with fakes: a small `buy` executes a swap and emits `decision` then `trade`; a move above `bigMove` with 2 of 3 yes votes creates an approval, moves the stake, creates a schedule and emits `approval`; `deny` keeps the stake in the treasury; a failed swap emits `trade` with `ok:false` and re-reads balances; a trade losing more than `scar` produces one `antibody` that appears in the next decision's context; a starving agent dies in the same tick.
- [ ] **Step 2-4:** run, implement, run. Live smoke: `LIVE=1 npx tsx scripts/tick-once.ts` runs one tick on testnet and prints HashScan links.
- [ ] **Step 5: Commit** `colony: live tick with quorum, stakes, scheduled approvals and immune memory`

### Task 6: Engine server, x402 signals and genesis

**Files:**
- Create: `colony/src/server.ts`, `colony/src/x402.ts`, `colony/src/main.ts`, `colony/scripts/genesis.ts`
- Test: `colony/test/server.test.ts`

**Interfaces:**
- Consumes: Task 5 `bus`, `tick`, approvals
- Produces: HTTP on `PORT` (default 8790): `GET /state`, `GET /events` (SSE), `POST /approve/:id`, `POST /deny/:id`, `POST /laws`, `POST /genesis`, `GET /signal` (x402: 0.01 USDC to News Reader's account; free `GET /signal/preview` with the age only), CORS open for the web page
- Produces: `genesis({name, food, laws})`: treasury account, two topics, three founders from the nursery champion's lineage (one per species), food allowances
- Produces: `buySignal(agent)` client used by the tick (agents pay News Reader over x402)

- [ ] **Step 1: Write failing tests** against `server` with a fake engine: `/state` has `agents, laws, nursery, approvals`; an SSE client receives an `approval` event; `POST /approve/x` for an unknown id is 404; `/signal` without payment answers 402 with Hedera `exact` requirements naming News Reader's account.
- [ ] **Step 2-4:** run, implement, run. Live: `LIVE=1` purchase of `/signal` settles through x402.org and shows two token-transfer rows on the mirror.
- [ ] **Step 5: Commit** `colony: engine API, SSE, x402 signal sales and genesis`

### Task 7: Sepolia governance (Bloxchain, ENSv2, ERC-8004)

**Files:**
- Create: `colony/contracts/ColonyLaws.sol`, `colony/src/sepolia/{net,laws,blox,ens,erc8004}.ts`, `colony/scripts/sepolia-setup.ts`
- Test: `colony/test/sepolia.fork.test.ts` (Hardhat in-process fork of Sepolia; skipped unless `FORK=1`)

**Interfaces:**
- Produces: `ColonyLaws` (`laws()`, `recordBirth(name,dna,parent)`, `recordDeath(name,cause)`, `recordFitness(name,int256)`, `proposeLaw(key,value)`, `setLaw(key,value)`; writes restricted to `msg.sender == colonyAccount`)
- Produces: `setupColony()` -> `{colonyAccount, lawsAddr, ensName, registry}`; `onBirth(agent)` (per-agent Bloxchain account, ENS subname + PermissionedResolver + records, ERC-8004 register); `onDeath(agent)`; `writeFitness(agent, f)`; `rejectDemo()` (agent calls `recordFitness` -> `NoPermission`; agent edits another agent's resolver -> `TargetNotWhitelisted`)
- Uses `keccak256(toBytes("OWNER_ROLE"))` style role ids (SDK `ROLES.*` constants are broken in 2.0.2) and checks every batch with `readInnerOutcomes`.

- [ ] **Step 1: Write failing fork tests**: setup creates the colony account and `ColonyLaws`; a referee-signed `recordBirth` succeeds; an agent-signed `recordFitness` reverts `NoPermission`; an agent's resolver write to another agent's resolver reverts `TargetNotWhitelisted`; the ENS subname resolves its `dna` text record through the Universal Resolver.
- [ ] **Step 2-4:** run, implement, run. Live once Sepolia ETH exists: `npx tsx scripts/sepolia-setup.ts`.
- [ ] **Step 5: Commit** `colony: Bloxchain-governed laws, ENSv2 family tree and ERC-8004 on Sepolia`

### Task 8: Web page (the judges' live link)

**Files:**
- Create: `web/index.html`, `web/app.js`, `web/style.css`, `web/vercel.json`
- Test: `web/test/smoke.mjs` (loads the page in Node with a fake API response and checks the tree renders)

**Interfaces:**
- Consumes: engine `GET /state` + SSE when `?engine=` is reachable; otherwise the colony HCS topic from the mirror node and ENS records from Sepolia
- Produces: family tree (alive / dead), agent detail (genes, books, last decisions with HashScan links), fitness curve, allowed / held / rejected log with explorer links; neobrutalist style matching the app

- [ ] **Step 1-4:** smoke test fails, build the page, smoke passes; open locally against the live engine.
- [ ] **Step 5: Commit** `web: live colony page for judges`

### Task 9: AR app on the colony

**Files:**
- Create: `app/AgentBotsAR/Sources/AgentBotsAR/ColonyClient.swift` (HTTP + SSE), `ColonyViews.swift` (Genesis, Approval, AgentCard DNA/Books/Thinking, Colony window tabs, Vitals and Fitness widgets), `Dish.swift` (petri dish entity, event effects)
- Modify: `AgentStore.swift` (colony data replaces previews), `BotStage.swift` (spawn/despawn agents from colony state, tint from genome, events -> effects, approval window), `OSViews.swift` (Home apps: Colony, Market, Activity, Record, Settings; YouTube/portal hidden), `Package.swift` (drop `Media`), `app/run.sh` + `app/tools/wsl/build.sh` (new paths)

- [ ] **Step 1:** `ColonyClient` decodes a recorded `/state` fixture (`app/fixtures/state.json`) - checked by a debug `/panel` render once on the phone; compile check in WSL now.
- [ ] **Step 2:** windows and effects; each window has a `/panel?name=` preview state for `tools/design_review.py`.
- [ ] **Step 3:** build passes (`build.sh` prints `build exit: 0`); on the phone: genesis, a trade bubble, an approval approved by pinch, a birth and a death.
- [ ] **Step 4: Commit** `app: the colony in AR`

### Task 10: Submission docs and runbook

**Files:**
- Create: `README.md`, `SUBMISSION.md` (each track's brief line -> file:line), `FEEDBACK.md` (Bloxchain, Hedera, ENS), `AI.md`, `docs/runbook.md` (what Chris does: keys, Sepolia ETH, phone, record, submit), `docs/bloxchain-issues.md` (the SDK bugs to file)
- [ ] **Step 1:** write; every claim links to a transaction or a file. **Step 2: Commit** `docs: submission, feedback, AI use and runbook`

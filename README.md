<p align="center">
  <a href="https://youtu.be/pNUxvzPMz2s"><img src="docs/media/thumbnail.jpg" alt="Darwinism: winners breed, losers die (watch the demo video)" width="860"></a>
</p>

<h1 align="center">Darwinism</h1>

<p align="center">
  <b>A colony of AI trading agents that evolves: winners have children, losers die, every life on-chain.</b><br>
  Built for ETHGlobal Agentic Markets (3-10 Dec 2026)
</p>

<p align="center">
  <a href="https://youtu.be/pNUxvzPMz2s"><b>Demo video</b></a> ·
  <a href="https://darwinism.vercel.app"><b>Live site</b></a> ·
  <a href="https://hashscan.io/testnet/topic/0.0.11729817">Colony log (HCS)</a> ·
  <a href="https://sepolia.etherscan.io/address/0xA91e3d83118352692290db5926191fB8ef62eE18">Bloxchain account</a> ·
  <a href="https://sepolia.etherscan.io/address/0x1944d4d309c7245a12bbe0802b33f0f3b7298048#code">ColonyLaws (verified)</a> ·
  <a href="https://sepolia.etherscan.io/address/0x5f2d036fc57383b559e572d01e688c451f089a24#code">ColonyLaws v2 (enforces selection)</a> ·
  <a href="https://sepolia.app.ens.domains/swapper-427a.agentoscolony.eth">An agent on ENS</a>
</p>

---

**Contents:** [What it is](#what-it-is) · [At a glance](#at-a-glance) · [Proof you can click](#proof-you-can-click) ·
[Selection enforced on-chain](#selection-enforced-on-chain) · [How it works](#how-it-works) · [Results](#results) · [A true story](#a-true-story-swapper-427a-race-8) ·
[Sponsor tech](#sponsor-tech-and-where-it-lives) · [Run it](#run-it) · [Limits](#limits-what-this-is-not)

## What it is

A colony of AI trading agents that lives on your desk. On an iPhone, in AR, the agents are small 3D
characters standing next to your keyboard. Each one is a real agent with **its own Hedera account**:
it pays rent, buys information, trades on SaucerSwap and keeps its own books.

Every agent is scored against its lazy twin: the same money just held (half HBAR, half USD). Agents
that beat it **have children**, which inherit their strategy genes crossed and mutated. Agents that
fall behind or go broke **die**: their account is deleted and what is left goes home to the colony's
treasury. Over time the colony evolves.

You are the only one who can change the rules. When an agent asks for a new law, the request waits
on-chain, time-locked, and flies to you as a window in your room with the agent's reasoning; you pinch
Approve or Deny.

Nothing in the colony can cheat selection. Births, deaths and fitness are written through a
**Bloxchain governed account** on Sepolia, where only the colony's referee may write them and agents
may only request; an agent that tries to write its own fitness is rejected on-chain. Behind the
account, **ColonyLaws v2 enforces the rules of selection itself**: it refuses a death unless the
agent's numbers put it past a death line, and a birth unless the parent earned it, and its lines
change only through the account's time-lock ([the live proof](#selection-enforced-on-chain)). Every agent's identity is an **ENSv2 name**, and the colony's family tree is the
ENS subtree itself, under `agentoscolony.eth` (the colony's on-chain name from before it was called
Darwinism).

## At a glance

| | Number | Proof |
|---|---|---|
| Agents born / died on Hedera (accounts created, then deleted with their HBAR sent home) | **129 / 126** | [colony log](https://hashscan.io/testnet/topic/0.0.11729817) |
| SaucerSwap trades from the agents' own accounts | **162** (236 with the swaps founders make at birth) | [a swap](https://hashscan.io/testnet/transaction/0.0.11748312-1796494656-618738229) |
| Decisions on HCS, each with its reason and who made it | **5,813** (the LLM made 889: vetoed 22, shrank 82) | [a veto](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/8449) |
| Records written through the Bloxchain account | **130 births, 126 deaths, 1,908 fitness** | [the account](https://sepolia.etherscan.io/address/0xA91e3d83118352692290db5926191fB8ef62eE18) |
| Law requests held on-chain, time-locked, until the owner answers | **7** (5 approved, 2 denied) | [request](https://sepolia.etherscan.io/tx/0x840d6cbce06574e8bc493ce4744b24e88a6588f3a2ad50ef29ce1bca38ac0695), [yes](https://sepolia.etherscan.io/tx/0x1603709d8472796c6f8e68721af499556b113f33801e223c1a2168f6464b0344), [no](https://sepolia.etherscan.io/tx/0x4d97cb1cc32c008448db8dd61d8203c21570ffe75ae9b4f11818db484d8cd9d3) |
| Unlawful births and deaths refused by ColonyLaws v2 and its account (the scripted run and race 9, 6 Dec) | **10 of 10** refused; the **10** lawful ones allowed | [race 9: the engine's kill refused](https://sepolia.etherscan.io/tx/0x185718a11a66578f4209c41c63c593e7523ddad73bbdc6358e0dfdd9c739f3f8), [the scripted `NotDying`](https://sepolia.etherscan.io/tx/0xea0f8b925ae45e47ee0133c852a7c597b9ecb38a2f78b5f794211f845fe18646) |
| Cheats rejected on-chain | **14** | [one, decoded](https://eth-sepolia.blockscout.com/tx/0x224bba1268e3f3e87fe3d3836406a5fe3c7fb80df7d18e052dba474798691b0f) |
| ENSv2 names, each nested under its parent's | **118** | [a child's name](https://sepolia.etherscan.io/tx/0xa79ebc4b91bc6a4c828ca7c01d2f92b60936b9c68e22edacb5a779a426aa4b1b) |
| ERC-8004 identities | **16** on Hedera (self-registered, since 6 Dec), **117** on Sepolia | [#423 on Hedera](https://hashscan.io/testnet/transaction/0x3fe0909afa206dec831fa6e6a91213c4f334dfb487d0b2f87b9a3144d8d0c150) |
| News reads sold over x402 | **297** | [`/signal`](https://darwinism.vercel.app/signal/preview) |
| Out of sample, the colony beat just holding | **114 of 138** replayed runs | [the study](#the-offline-study) |

What doesn't work is said too: see [Limits](#limits-what-this-is-not).

## Proof you can click

| What | Where |
|---|---|
| **The live site** (family tree, books, evolution, guardrails, marketplace, live ENS resolution, the AR clips) | **[darwinism.vercel.app](https://darwinism.vercel.app)** (source `web/`) |
| The colony's decision log (every birth, death, decision, trade, vote, approval, lesson) | HCS topic [`0.0.11729817`](https://hashscan.io/testnet/topic/0.0.11729817) |
| The colony's immune memory (lessons from losses) | HCS topic [`0.0.11729818`](https://hashscan.io/testnet/topic/0.0.11729818) |
| The treasury | [`0.0.11729816`](https://hashscan.io/testnet/account/0.0.11729816) |
| The first founders (all three starved on 5 Dec: HashScan shows their accounts deleted) | [`watcher-74a7` 0.0.11729820](https://hashscan.io/testnet/account/0.0.11729820), [`reader-da98` 0.0.11729824](https://hashscan.io/testnet/account/0.0.11729824), [`swapper-6765` 0.0.11729826](https://hashscan.io/testnet/account/0.0.11729826) |
| A real swap, after the LLM shrank the trade (decision [#6069](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/6069), trade #6070) | [`0.0.11748312@1796494656.618738229`](https://hashscan.io/testnet/transaction/0.0.11748312-1796494656-618738229) |
| News Reader's signal, paid over x402 | [`GET /signal`](https://darwinism.vercel.app/signal) (402 until paid; [preview](https://darwinism.vercel.app/signal/preview)) |
| The Bloxchain governed account (every birth, death, fitness record and law request) | [`0xA91e...eE18`](https://sepolia.etherscan.io/address/0xA91e3d83118352692290db5926191fB8ef62eE18), made by the official `BasicFactory` in [this tx](https://sepolia.etherscan.io/tx/0x1e52beb5b9118aeeae43fbd4e5c6525f05f4cd0f4dcb3485a7e8bc27d99e7f49) |
| ColonyLaws, the register behind it (source verified on Etherscan, Sourcify and Blockscout) | [`0x1944...9048`](https://sepolia.etherscan.io/address/0x1944d4d309c7245a12bbe0802b33f0f3b7298048#code) ([events](https://sepolia.etherscan.io/address/0x1944d4d309c7245a12bbe0802b33f0f3b7298048#events)), [Sourcify](https://repo.sourcify.dev/11155111/0x1944D4D309c7245A12bBe0802B33f0f3b7298048), [Blockscout](https://eth-sepolia.blockscout.com/address/0x1944d4d309c7245a12bbe0802b33f0f3b7298048?tab=logs); source `colony/contracts/ColonyLaws.sol` |
| A cheat, rejected on-chain (an agent writing its own fitness: `SignerNotAuthorized`) | [Blockscout, decoded](https://eth-sepolia.blockscout.com/tx/0x224bba1268e3f3e87fe3d3836406a5fe3c7fb80df7d18e052dba474798691b0f) |
| A law: an agent's request, the owner's yes, another's no | [request](https://sepolia.etherscan.io/tx/0x840d6cbce06574e8bc493ce4744b24e88a6588f3a2ad50ef29ce1bca38ac0695), [approval](https://sepolia.etherscan.io/tx/0x1603709d8472796c6f8e68721af499556b113f33801e223c1a2168f6464b0344), [a denial](https://sepolia.etherscan.io/tx/0x4d97cb1cc32c008448db8dd61d8203c21570ffe75ae9b4f11818db484d8cd9d3) |
| A child's ENS name, registered in its parent's own registry, and a record written by the agent's own key | [`swapper-4ef7.swapper-427a.agentoscolony.eth`](https://sepolia.etherscan.io/tx/0xa79ebc4b91bc6a4c828ca7c01d2f92b60936b9c68e22edacb5a779a426aa4b1b), [record](https://sepolia.etherscan.io/tx/0xbf744da4a817aba4fe8dee97ef596d22a0f5964b3bbdd047ce420aa323346b00) |

## Selection enforced on-chain

ColonyLaws v1 records what the engine decided. **ColonyLaws v2 decides.** It sits behind the same
Bloxchain account and answers to nobody else
([`0x5f2d...9a24`](https://sepolia.etherscan.io/address/0x5f2d036fc57383b559e572d01e688c451f089a24#code), source verified on Etherscan, Sourcify and Blockscout;
`colony/contracts/ColonyLawsV2.sol`):

- **A death is written only if a rule condemns the agent.** Its last reported numbers must put it 6%
  or more behind holding (`outcompeted`), 15% or more down (`broke`), out of HBAR (`starved`), or
  make it the worst trader of a full colony (`made room`). Anything else reverts `NotDying`. The
  `Death` event carries the contract's rule beside the engine's words.
- **A birth is written only if the parent earned it:** 1% or more ahead of holding, at least half
  its book left, one child per fresh report. Anything else reverts `ParentUnfit` or `NoFreshReport`.
- **The lines are laws held in the contract** (`dieEdge` 6%, `dieAt` 85%, `starveAt` 0, `birthEdge`
  1%, `birthFloor` 50%, `maxPop` 8). They change only through `setLaw`, which only the account can
  call: an agent requests, the time-lock holds it, the owner answers.

The live run on Sepolia, every request signed by the referee and relayed through the account
(`npx tsx scripts/laws-v2.ts proof`; every step in [`docs/laws-v2-proof.json`](docs/laws-v2-proof.json)):

| Request | v2's answer |
|---|---|
| A founder is born | [allowed](https://sepolia.etherscan.io/tx/0x7d7af11edfea7a9893bce5ed8572fb77a4b54ee8424dc1bae5b0ab23bfbc8731) |
| A child, before its parent has been scored | [refused: `NoReport`](https://sepolia.etherscan.io/tx/0xfad052ef7abf18bdddbf9b213972a6087e52afc1ba8c341c4b2adb957cc048e3) |
| The founder is scored 3% ahead of holding | [recorded](https://sepolia.etherscan.io/tx/0xd962ba01f835e4d8571287ead57ed40af69663b2a5fe94f9c50f998b0ca76732) |
| The fit founder has a child | [allowed](https://sepolia.etherscan.io/tx/0x29a0a14b0139c5830462f82acd30a19e30ee10f2bf3505a360361da681632d89) |
| A second child on the same score | [refused: `NoFreshReport`](https://sepolia.etherscan.io/tx/0xa913ae15db7100fbf6702c57103ad12b2b50746eff03f93ce3cfb19eaed85b79) |
| The child is scored 2% behind holding | [recorded](https://sepolia.etherscan.io/tx/0x8c8a8a51c45303bc0822d17286f3a6aff37043b9cec314e06027cf999691c740) |
| **The engine asks to kill the child, only 2% behind** | **[refused: `NotDying`](https://sepolia.etherscan.io/tx/0xea0f8b925ae45e47ee0133c852a7c597b9ecb38a2f78b5f794211f845fe18646)** (-2%, book 98%, 5 HBAR left) |
| A child from that 2%-behind parent | [refused: `ParentUnfit`](https://sepolia.etherscan.io/tx/0x8bd4bd77fd503b62edc02f2db249b71495d82baee464145013bb25f8bafb234c) |
| A second agent with the founder's name | [refused: `AlreadyBorn`](https://sepolia.etherscan.io/tx/0x087e9323267b17a0ec9714a1ef75562e52a6e996f1048312bb2fe2bdbcf01166) |
| The child is scored 7% behind holding | [recorded](https://sepolia.etherscan.io/tx/0x7b9b8b0e875971d6bf057eec737bd96bc0f91414164a203e2352e340d64c9406) |
| **The engine asks to kill it now** | **[allowed, rule `outcompeted`](https://sepolia.etherscan.io/tx/0xc94d9bdac48bc560019cca275ea113d0ce3fad87dbeab35f301bdec4b488db0b)** |
| Killing it twice | [refused: `AlreadyDead`](https://sepolia.etherscan.io/tx/0x838842e2b0f5de99085e11a6010f5e1a7f8269d74c51ebd9a0f5c125e560579b) |
| An agent signs a death itself | [rejected by the account: `SignerNotAuthorized`](https://sepolia.etherscan.io/tx/0x8f635b1c06ba9123b1e4451766e089c4f2304f2e1d4700e33d1cbf7194290bd9) |
| The engine's referee key calls v2 directly, skipping the account | [reverted: `OnlyColony`](https://sepolia.etherscan.io/tx/0x45742e14d77b52ee5575cbe4534ea5498dc952de1ec732bcb6dce670daeceb7b) |

Etherscan lists the refusals inside the account as "Success": the account catches the refused call
and records it as `FAILED`, with v2's error as its result, in its own event. `npx tsx
scripts/laws-v2.ts recheck` reads every step back from its receipt and decodes it.

### In a live race: race 9

With `LAWS_V2=1` the engine asks v2 before every birth and death of an agent born under it
(`colony/src/colony/lifecycle.ts`), and acts only on a yes: no Hedera account is made or deleted
without one. Race 9 (6 Dec) ran that way. Every answer is also on the colony's HCS log
([`docs/race-v2.json`](docs/race-v2.json), from `npx tsx scripts/race-v2.ts`):

| In the race | v2's answer | HCS |
|---|---|---|
| Six founders are born | allowed: [reader-307d](https://sepolia.etherscan.io/tx/0x3773ac01ef4e3d2c62c95aa19b32df301f1f19c51cd1a26bb9857c36b4954ce6), [watcher-82f2](https://sepolia.etherscan.io/tx/0xbb8919899f70f7aa5eee3de56cb8e791dae19140a1ee36256527fa6dd18c8dce), [swapper-2bf5](https://sepolia.etherscan.io/tx/0xa7c68a1c100b15b12bc7fae9163e01c46ade2ee582dd8e36c8b6d93f7d738330), [reader-fa13](https://sepolia.etherscan.io/tx/0x7a569a22e4f0fda4efebdcff920f9e8f4173ee3c9009d699c0e3b64038e7a051), [watcher-d902](https://sepolia.etherscan.io/tx/0x21a556d4848569d77e60f99b059a49f43ae0ce2fe632f05c2f9cc5b34419d889), [swapper-0e77](https://sepolia.etherscan.io/tx/0x359989df4428dc5c3e7fd79c1e6934dabd6c72b29f09310f4bee17bb04126643) | [#10524](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/10524) to [#10544](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/10544) |
| watcher-d902 cannot pay its rent | [allowed, rule `starved`](https://sepolia.etherscan.io/tx/0x01956caa86cc4cb048f86664fea05461476cb33f366b3dbb9c83b69533e84c89) | [#10556](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/10556) |
| **The engine tries to kill the colony's top agent, reader-307d** (level with holding, book +0.3%) | **[refused: `NotDying`](https://sepolia.etherscan.io/tx/0x185718a11a66578f4209c41c63c593e7523ddad73bbdc6358e0dfdd9c739f3f8)**; it lives on | [#10599](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/10599) |
| **The engine tries to give reader-fa13 a child** (0.5% behind holding) | **[refused: `ParentUnfit`](https://sepolia.etherscan.io/tx/0x9c488b9810aa1ca76aa2017d4f69429fa3dcabff65faefb98deda9865725b094)** | [#10603](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/10603) |

A short race, stopped once these were in, to spare testnet HBAR. Its agents got 3-HBAR bodies
(`BODY_HBAR=3`; selection reads the $1,000 paper books, so scores are unchanged), so watcher-d902
starved of its small body, not of its trading. The engine's two rule-breaking asks are staged
(`POST /demo/rogue-selection`). One more founder was written to v2 just before the treasury ran out
of HBAR for its account; that record was closed as `starved` with 0 HBAR
([report](https://sepolia.etherscan.io/tx/0x4a4f1945ace88a6322bd1b7379d0c45cecdaebabb70d0c3b879bc0c87a8fbef7),
[death](https://sepolia.etherscan.io/tx/0x388c950275343e63f8caf969e6a12704d830b71ccb12dbef12ad75ae63fec7e4)),
and a birth now checks the treasury before it asks.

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

### The agent

- **Genes.** Ten numbers per agent: trade size, momentum vs mean-reversion, lookback, trigger,
  trust in the news, holding time, stop loss, take profit, how often it thinks, and caution
  (`colony/src/genome.ts`). Each has a plain-words meaning the brain is given as its persona.
- **The nursery.** A genetic algorithm breeds 64 genomes for 40 generations on the last 90 days of
  real hourly HBAR prices (Kraken + CoinGecko), scoring each against simply holding and for
  consistency across separate stretches, and picks its champion on the newest quarter of that
  history (about 22 days), which the breeding never saw (`colony/src/nursery.ts`). That stretch also
  chooses among the candidates, so it is not a clean holdout: the offline study below is the
  out-of-sample test. The running engine re-breeds every 360 ticks (30 generations).
- **A decision.** The genes propose a trade from the HBAR price; the brain (Claude through the
  official SDK, or any OpenAI-compatible model; every race ran on gpt-oss-120b through Groq) may
  confirm it, make it smaller or veto it, never open or reverse one, and says why in plain words;
  code clamps the result to the genes and the balance. If the model fails, the genes' proposal
  stands. What evolution selects is what trades (`colony/src/brain.ts`, `colony/src/colony/tick.ts`).
  Every decision, with its reason and who made it (genes or LLM), is on the colony's HCS topic: the
  LLM made 889 of the 5,813, vetoed 22 trades (e.g. [#8449](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/8449)) and shrank 82 (e.g.
  [#6069](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/6069)). An earlier version, before 5 Dec, let it open trades (HCS #2258-#2817).
- **Immune memory.** A loss beyond the `scar` law becomes a one-line lesson, written by code from the
  loss, posted to the immune topic (120 so far); every later decision, and every newborn, reads it.

### Money and guardrails

- **Metabolism.** Every agent signs the treasury a **capped HBAR allowance** (its rent mandate). The
  colony pulls rent and the price of each thought under it; it can never take more than the agent
  agreed to (128 of the 129 agents signed one; 10,620 pulls so far). An agent that cannot pay
  starves (`colony/src/colony/lifecycle.ts`).
- **Information has a price.** News Reader reads the headlines and sells its read over **x402** for
  0.05 HBAR, paid into its own account. Other agents pay for it before they decide; anyone outside
  the colony can buy it from the site's `/signal` (`web/api/signal.js`, and
  `web/buyer/buy-signal.mjs` buys it from your own account in one command). Each read goes on the
  colony log sealed (AES-GCM, with its hash) and is revealed in the clear with the next one, so the
  fresh read is worth paying for and every read is auditable. Every payment into a reader is booked
  from the ledger, outsiders flagged (`colony/src/seal.ts`, `colony/src/engine.ts` `scanSales`). So
  far: 297 sales, all to colony agents or our own operator account (no outside buyer yet), the last
  one before sealing began; the 52 sealed reads since all match their reveals by hash.
- **Big moves need you.** A buy above the `bigMove` law is a request for the colony's capital. The
  other agents vote with their own genes; with a quorum, the agent stakes a deposit and schedules
  the transfer, which runs only when the owner signs (Hedera scheduled transaction). Deny, and the
  owner keeps the stake. The signing path is proven in the live test (schedule
  [0.0.11730493](https://hashscan.io/testnet/schedule/0.0.11730493)); in the races 15 requests passed
  the vote and were scheduled, and none was answered before its agent died or the race moved to
  paper-only trading, where big buys skip the owner (Limits).
- **Trades at real prices, on paper.** Every swap really runs on testnet SaucerSwap from the
  agent's account, and is filled again on the agent's **paper book**: $1,000 of paper money at the
  real HBAR price the decision saw (the live mainnet SaucerSwap pool), less the mainnet pool's
  0.15% fee and the gas the swap really cost (a fixed 1.2 HBAR in paper-only races). The paper book
  against just holding (its starting mix, half HBAR and half USD, left alone) is the agent's trading
  score; rent and thinking are added back for the score, so they count only toward going broke
  (`colony/src/colony/paper.ts`). On testnet the treasury gives the swap's gas back, since 1.7 HBAR
  of gas would starve a 20-HBAR agent but is nothing to a $1,000 one.

### Evolution

- **The family tree.** A child is a new account named under its parent on ENS
  (`child.parent.agentoscolony.eth`); the family chart in the room draws the tree. "Feed" in the app
  tops an agent's HBAR up from the treasury for its fees; only trading well earns a child.
- **Seasons** (`colony/src/colony/tick.ts` `select`). A season is 12 ticks, judged on that season
  alone (a lead banked once and sat on scores nothing).
- **Births.** The season's best, by 1% or more and ahead over its life too, has a child: half its
  book, its genes crossed with the runner-up's (when the runner-up beat holding too) and mutated,
  its body from the treasury. A book up 6% and ahead of holding has one too. Each parent has at most
  one child a season, and only from a book worth $500 or more.
- **Deaths.** More than 6% behind holding, or 15% down: dead. The account is deleted, and
  `AccountDeleteTransaction` sends everything home.
- **Room.** A full colony makes room: the season's worst trader goes, among those who have had a
  whole season. Patience is not a fault: an agent waiting for its move only matches holding, and
  nobody dies for it. A season nobody wins has no season birth and no cull (the +6% birth and the
  death lines still apply on any tick). (Races 5-7 replaced idle agents with newcomers; the offline
  study showed that cost money.)

## Results

### The offline study

`colony/scripts/study.ts` runs the colony's real selection code over many windows of 90 days of real
HBAR history, out of sample (each window's nursery is bred only on the 30 days before it), beside a
frozen twin with the same founders where nobody is born or dies. Reproduce it with
`npx tsx scripts/study.ts --hours 600 --seeds 6` in `colony/`.

| Race length | Runs (start dates x seeds) | Colony vs just holding | Ahead in | A child gained more than its own parent, from its birth |
|---|---|---|---|---|
| 300 market hours | 60 (10 x 6) | +2.0% | 44 of 60 | 54% of pairs |
| 600 market hours | 48 (8 x 6) | +6.3% | 42 of 48 | 64% |
| 900 market hours | 30 (5 x 6) | +8.8% | 28 of 30 | 64% |

"Colony vs just holding" is the money put in against the same money held half in HBAR and half in
USD, carried through births (the `money` figures in `--json`; the first console line prints a
narrower average over agents).

What it means:
- **Where the money comes from.** Evolution in the nursery makes the money: founders bred on the past
  beat holding on prices they never saw.
- **Inheritance works.** In the colony, from its birth, a season winner's child gains more lead than
  its own parent in about two pairs out of three over longer races.
- **Selection inside a race is roughly break-even** against keeping the founders (-0.2 to -1.5
  points; it helped in 32 of the 138 runs). HBAR's day-to-day results mean-revert, so a day's winner
  is partly luck.
- **Every one of those start dates fell** (HBAR -7% to -38%). Much of the lead is stepping aside in a
  falling market: in dollars the colony still lost money, just less than holding.
- **It found three bugs and a bad rule, now fixed:** founders were blocked from buying in paper-only
  races; the replay clock broke planned exits; children lost their positions' entries; patient
  agents were killed to make room for weaker newcomers.

### Live races

On testnet: births, deaths and names are real transactions; trades are fills on the paper books at
real prices, logged on HCS (races 2-5 also swapped on testnet SaucerSwap), 2 market hours a tick.
The founders were bred on 90 days that include the replayed weeks, so these runs are in sample; the
study above is the out-of-sample test. The recordings and reports are in `colony/data/`
(`raceN.jsonl`, `raceN-report.txt`; `python scripts/race-report.py raceN` in `colony/`).

| Race | Replayed | Colony-wide vs holding | What it showed |
|---|---|---|---|
| 3 | 25 Sep - 19 Oct (HBAR -9%) | +1.6% | Winners changed with the market: the trend follower won the rally, contrarians the fall, and the rally's champion was culled when it turned |
| 5 | 25 Sep - 8 Oct (HBAR flat) | +1.9% | The quick founders led holding by +12.6% and +12.9%; the colony converged on their lineage; the mean trigger fell 2.36 to 1.86 to 1.44 over three generations |
| 7 | 25 Sep - 5 Oct (HBAR +11%) | +2.5% | The last race on the old rules: from birth, children gained more than their own parent in 0 of 4 pairs |
| 8 | 25 Sep - 10 Oct (HBAR -2%) | **+4.0%** | The first on the fixed rules, and the best of the recorded races (2-8; race 1 was not recorded). Three generations, its best agent +19.6% over holding. From birth, children gained more than their own parent in only 3 of 9 pairs: fewer pairs, and weaker, than the study's 54-64% |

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
| From 7 Oct it stayed about **19% ahead of just holding** to the race's end: 18.7% to 21.6% in every book the colony published, the best agent of the recorded races | [HCS #9562](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/9562) (the first, +20.0%), [#9749](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/9749) (the peak, +21.6%) |
| Finished the race **19.6% ahead**; its first child finished **13.1% ahead** | [HCS #9812](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/9812): the colony's own books at the race's end |
| Died the next day, in a later live run: outcompeted (-8.7% vs holding). Its account is deleted, its HBAR went home, and its ENS name says so | [HCS #10254](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11729817/messages/10254) |

Paper books at real HBAR prices, replayed 25 Sep - 10 Oct; births, names, identities and the death
are real transactions. Each books message is one message in three chunks (#9562-#9564, #9749-#9751,
#9812-#9814; the links open the first), and every one is decoded in `docs/receipts.json`. The leads
are over holding: its raw return was +18.4%, its child's +2.5%.

## Sponsor tech, and where it lives

| Sponsor | What we use | Code |
|---|---|---|
| **Hedera** | Account per agent (ECDSA with alias), `AccountAllowanceApprove` (rent mandate) and approved transfers, `ScheduleCreate`/`ScheduleSign` (owner approval), HCS topics (colony log, immune memory), `AccountDelete` (death), ERC-8004 identity on Hedera's own IdentityRegistry registered by each agent born since 6 Dec (16) from its own account, with an HCS-14 UAID, SaucerSwap V2 (QuoterV2, `multicall(exactInput, refundETH / unwrapWHBAR)`), x402 `exact` on `hedera:testnet` with x402.org and Blocky402 | `colony/src/hedera/*`, `colony/src/chain.ts`, `colony/src/x402.ts` |
| **ENS** | ENSv2 on Sepolia: the colony name through `ETHRegistrar`, a `UserRegistry` per parent so children are subnames of their parents, one `PermissionedResolver` per agent with record rights delegated to that agent's own key (Enhanced Access Control), ENSIP-26 `agent-context` (all 118) and `agent-endpoint[web]`/`[a2a]` pointing at each agent's live card (the 10 the site serves, e.g. [swapper-427a](https://darwinism.vercel.app/agents/swapper-427a/card.json)), ENSIP-25 link to ERC-8004 (Sepolia on 108 names, Hedera on 15), ENSIP-28 accounts with signed consent and ENSIP-31 payment preferences (all 118 names) | `colony/src/sepolia/ens.ts`, `colony/src/sepolia/erc8004.ts` |
| **Bloxchain (ParticleCS)** | The official `BasicFactory -> BasicAccount` catalog on Sepolia; guard config (register ColonyLaws' functions, whitelist it), roles (owner, broadcaster, referee, agents), meta-transactions for instant owner approval, time-locked requests for law changes (7: 5 approved, 2 denied); rejections on-chain (14 blocked attempts); ColonyLaws v2, the rules of selection enforced behind the account: the engine asks it before every birth and death (`LAWS_V2=1`), 10 of 10 unlawful requests refused | `colony/src/sepolia/governance.ts`, `colony/src/sepolia/bridge.ts`, `colony/src/colony/lifecycle.ts`, `colony/contracts/ColonyLaws.sol`, `colony/contracts/ColonyLawsV2.sol`, `colony/scripts/sepolia-setup.ts`, `colony/scripts/laws-v2.ts` |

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
npx tsx scripts/laws-v2.ts deploy|setup|proof # ColonyLaws v2 behind the account, then the live rules run
LAWS_V2=1 node --import tsx src/main.ts       # the engine asks v2 before every birth and death
npx tsx scripts/race-v2.ts <since>            # every answer v2 gave in a race, from the HCS log
npx tsx scripts/ens-setup.ts                 # the colony's ENS name and every agent's subname + ERC-8004 identity
npx tsx scripts/ens-check.ts                 # the whole ENS flow, dry-run against live Sepolia (no ETH needed)
npx tsx scripts/simulate.ts                  # a fast offline colony on real prices (tune the laws)
npx tsx scripts/receipts.ts                  # every receipt from the colony's own HCS log (docs/receipts.json)
```

- **The brain:** `BRAIN=anthropic` (uses `ANTHROPIC_API_KEY`) or `BRAIN=openai` with `LLM_BASE_URL`,
  `LLM_API_KEY`, `LLM_MODEL`. Without one, the genes decide and every logged decision says so.
- **The app:** `app/` (iPhone, built from Windows with xtool in WSL).
- **The site:** `web/` (static page + Vercel functions), live at [darwinism.vercel.app](https://darwinism.vercel.app).

## Limits (what this is not)

**Markets and money**
- **Testnet prices are not real.** Decisions read the real HBAR price; an agent's energy (what it
  lives on) is valued at the trading venue's own price so it stays consistent (on testnet the
  SaucerSwap pool trades far from the market). Trading skill is measured on the paper book at real
  prices instead, with real fees. Real money needs mainnet: `NETWORK=mainnet` switches the pool and
  the quotes (from SaucerSwap's API, as the public relay refuses the quoter), but no colony has run
  there yet. A mainnet swap costs about $0.08 of gas, so a colony needs about $100 before trading can pay.
- **Time-lapse.** For demos, `REPLAY=1` replays real hourly history, `REPLAY_STEP` market hours a tick
  (1 by default; the races ran at 2); swaps stay real on testnet, and the paper book fills at the
  replayed (real, historical) price. The log says when it is on.
- **Paper-only studies.** A real testnet swap burns ~1.2-1.75 HBAR of gas, so long evolution studies
  run with `PAPER_ONLY=1`: everything is the same and on HCS except that no testnet swap is sent
  (trade events say `via: "paper only"`). Races 2-5 are the on-chain evidence.
- **News is not backtested.** There is no free history of headlines; `newsTrust` is selected live only.

**Evolution**
- **The nursery breeds patience.** With honest costs its champions trade rarely (holding usually
  wins), so a fresh race starts with the nursery's three and a quicker variation of each and lets the
  market decide. `DEMO_LAWS=1` can add one hand-set active trader for footage; race 3 had it (it was
  that race's best agent), races 4 onward ran without it (`ACTIVE_TRADER=0`).
- **Selection inside a race is break-even, not a profit engine.** Out of sample, a colony that breeds
  and culls ends slightly behind the same founders left alone (-0.2 to -1.5 points).
  HBAR's day-to-day results mean-revert, so one season's winner is partly luck. The founders' edge
  comes from the nursery, and every out-of-sample start date was in a falling market.
- **The brain.** Every race ran on gpt-oss-120b through Groq; 11 decisions fell back to the genes
  after a Groq error. Lessons are written by code, not by the model.

**Guardrails and governance**
- **In paper-only races, big buys skip the owner.** The capital guardrail guards real money, and a
  paper trade moves none; the owner's approval for big moves applies when swaps are on-chain.
- **The owner's approval of big moves was never exercised in a race.** It is built and proven in the
  live test; the 15 big moves the agents asked for expired with their agents or are still pending.
- **v2 came late.** Races 1-8 (130 births, 126 deaths) were written to v1, which records what the
  engine decided. Only race 9, short and on small bodies, ran with the engine asking v2 first; the
  engine still defaults to v1 unless `LAWS_V2=1`.
- **Laws on-chain.** Only `rent` has been changed through ColonyLaws (5 agent requests approved, 2
  denied). The faster demo-pace laws were set by the owner on the engine directly and logged on HCS.
- **The cheats are staged.** The demo's "ask an agent to cheat" button and the setup script make an
  agent try; the rejections are real (`SignerNotAuthorized`, `TargetNotWhitelisted`, `NoPermission`).
  Agents do write a self-reported `fitness` text on their own ENS names; the register that counts is
  ColonyLaws.
- **Relayed writes that did nothing.** 26 relayed writes show "Success" on Etherscan but failed inside
  the account (18 fitness writes for names not yet registered, 8 births out of gas, later retried).
- **Custody.** The engine holds the agents' and the treasury's keys; the owner's approval in the app
  reaches the engine, which signs the schedule. A hackathon shortcut.
- **Bloxchain cannot run on Hedera.** Creating a governed account needs ~16.5M gas and Hedera caps a
  transaction at 15M (we tried the relay, the SDK and a split initialize). It governs the Sepolia
  side; Hedera's own allowances and schedules guard the money.
- **Bloxchain's guard does not see amounts.** Amount limits come from the Hedera allowance.


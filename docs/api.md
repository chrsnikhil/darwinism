# Colony engine API

Base URL: the engine (`colony/src/main.ts`), default `http://<host>:8790`. CORS is open.

## Endpoints

| Method | Path | What |
|---|---|---|
| GET | `/health` | `{ ok: true }` |
| GET | `/state` | the whole colony (below) |
| GET | `/events?last=50` | Server-Sent Events: the last N events, then every new one. Each SSE message has `event: <kind>` and `data: <json>` |
| POST | `/approve/:id` | the owner approves a pending capital request (`id` = the Hedera schedule id). 404 if unknown |
| POST | `/deny/:id` | the owner denies it; the treasury keeps the stake |
| POST | `/laws` | `{ key, value }` propose a law change (held for the owner) |
| GET | `/signal` | News Reader's signal, paid with x402 (`exact` on `hedera:testnet`, 0.05 HBAR, asset `0.0.0`). Unpaid requests get 402 with the requirements |
| GET | `/signal/preview` | free: `{ reader, at, priceHbar }` |
| POST | `/demo/rogue/:agent` | demo: that agent tries to write its own fitness and to aim a law change at an unlisted contract; both are rejected on-chain by the Bloxchain account (two `blocked` events with Etherscan links). Needs the Sepolia side set up |

## `GET /state`

```jsonc
{
  "colony": {
    "name": "agent-os", "network": "testnet",
    "treasury": { "id": "0.0.N", "evm": "0x..." },
    "topics": { "colony": "0.0.N", "immune": "0.0.N" },   // HCS topics (mirror node readable)
    "tick": 12, "startEnergy": 20, "createdAt": "ISO",
    "laws": { "rent": 0.02, "thinkFee": 0.01, "birthAt": 1.6, "dieAt": 0.4, "bigMove": 25, "maxPop": 8, "minPop": 3, "mutation": 0.15, "scar": 3, "mandate": 5, "grace": 3 },
    "sepolia": { "colonyAccount": "0x..", "laws": "0x..", "ensName": "x.eth" }   // when set up
  },
  "price": 0.0469,                         // HBAR/USD live
  "news": { "score": 0.1, "why": "...", "headlines": ["CoinDesk: ..."], "at": "ISO", "by": "reader-ab12" },
  "brain": "genes" | "anthropic:claude-opus-5" | "openai-compat:<model>",
  "agents": [{
    "name": "watcher-6b75", "species": "watcher" | "reader" | "swapper",
    "genes": { "size": 0.3, "trend": 0.8, "lookback": 6, "trigger": 1.2, "newsTrust": 0.4, "hold": 15, "stop": 2.1, "take": 12.4, "thinkRate": 20, "caution": 0.5 },
    "dna": "6b7507ac", "gen": 0, "parents": [],
    "id": "0.0.N", "evm": "0x...",                    // Hedera account (HashScan: /account/<id>)
    "born": "ISO", "bornTick": 0, "died": "ISO?", "cause": "starved?",
    "alive": true,
    "energy": 19.6,                                    // HBAR-equivalent net worth
    "fitness": -0.02,                                  // growth since birth
    "books": { "born": 20, "rentPaid": 0.2, "thoughts": 4, "thinkPaid": 0.04, "trades": 1, "tradeFees": 0.35, "sales": 0, "salesFromOutsiders": 0, "dataPaid": 0.1 },
    "last": { "action": "buy", "reason": "...", "by": "llm" | "genes", "at": "ISO" },
    "entryPrice": 0.047, "mandateLeft": 4.8,
    "ens": "watcher-6b75.agent-os.eth?", "blox": "0x..?", "erc8004": "id?"
  }],
  "approvals": [{ "id": "0.0.N", "agent": "swapper-1a2b", "action": "buy", "hbarValue": 30, "size": 30, "reason": "...", "yes": ["..."], "no": [], "stake": 0.6, "scheduleId": "0.0.N", "status": "pending" | "approved" | "denied" | "expired", "createdAt": "ISO", "decidedAt": "ISO?" }],
  "antibodies": [{ "text": "...", "from": "watcher-6b75", "at": "ISO" }],
  "nursery": { "ranAt": "ISO", "dna": "0ffab232", "unseenFitness": 0.08, "curve": [{ "gen": 0, "best": 0.01, "mean": -0.02, "valBest": 0.03 }] },
  "lastTick": { "tick": 12, "thought": [], "traded": [], "asked": [], "born": [], "died": [] },
  "replay": { "cursor": 120, "at": 1796000000, "from": 1793000000, "to": 1796400000 },   // time-lapse mode only: the market hour being replayed (unix s)
  "venue": 2.12,                           // USDC per HBAR at the trading venue (testnet pool)
  "links": { "hashscan": "https://hashscan.io/testnet", "mirror": "https://testnet.mirrornode.hedera.com" }
}
```

## Events (SSE and the colony HCS topic)

Every event is `{ v: 1, kind, at, agent?, seq? }` plus:

| kind | extra fields |
|---|---|
| `genesis` | `colony, network, treasury, topics, laws, startEnergy` |
| `nursery` | `dna, genes, unseenFitness, gens, curve: [gen, best, mean, valBest][]` |
| `birth` | `account, evm, species, gen, parents, dna, genes (text), endowment {hbar, usdc}, reason` |
| `death` | `account, cause, steps, energy, fitness, gen` |
| `decision` | `action, size, confidence, reason, by, genes (the gene proposal), news` |
| `trade` | `account, from, to, amount, out, ok, tx, fee, error?, price` |
| `vote` | `idea, yes[], no[], passed` |
| `stake` | `stake` |
| `approval` | on request: the full approval; on decision: `id, status, tx?, stakeReturned? / stakeKept?` |
| `antibody` | `text, lossPct` |
| `sale` | `buyer, outsider, hbar, tx` |
| `books` | every 5 ticks: `price, agents: [{agent, account, energy, fitness, rent, thoughts, trades, sales, dna}]` |
| `blocked` | an action rejected on-chain (Bloxchain): `what, error, tx` |
| `law` | a law proposal or change: `key, from, to, by, status` |
| `name` | the agent got its ENS name: `ens, erc8004, resolver, chain` |

Transaction ids look like `0.0.N@seconds.nanos`; on HashScan use `https://hashscan.io/testnet/transaction/<id>`.
Reading the topic without the engine: `GET {mirror}/api/v1/topics/{topic}/messages?order=desc&limit=100`, base64 `message`.

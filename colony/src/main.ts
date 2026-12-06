/**
 * Run the colony: engine + API (+ x402 paywall on /signal) + the tick loop.
 *   npx tsx src/main.ts            run (genesis first if there is no colony yet: --genesis)
 *   npx tsx src/main.ts --genesis  create the colony, then run
 *   npx tsx src/main.ts --once     one tick, then exit
 */
import { cfg } from "./config.ts";
import { Engine, SIGNAL_PRICE_TINYBAR } from "./engine.ts";
import { createServer } from "./server.ts";
import { makePaywall } from "./x402.ts";
import { closeClients } from "./hedera/net.ts";
import { SepoliaSide, wireFamily } from "./sepolia/bridge.ts";
import fs from "node:fs";
import { FamilyTree } from "./sepolia/family.ts";
import { wireHederaIdentity } from "./hedera/identity.ts";

const V2_LAWS_ABI = JSON.parse(fs.readFileSync(new URL("../contracts/ColonyLawsV2.json", import.meta.url), "utf8")).abi;

const flag = (f: string) => process.argv.includes(f);

if (!process.env.OWNER_TOKEN && process.env.ALLOW_OPEN !== "1") {
  console.error("OWNER_TOKEN is not set: owner actions (approve, deny, laws) would be open to anyone. Set it in colony/.env.");
  process.exit(1);
}

const engine = new Engine();
await engine.init();
if (!engine.c) {
  if (!flag("--genesis")) {
    console.log("No colony yet. Run with --genesis to create one.");
    process.exit(1);
  }
  console.log("genesis on", cfg.NETWORK, "...");
  const c = await engine.genesis({ name: process.env.COLONY_NAME ?? "agent-os" });
  console.log(`colony ${c.name}: treasury ${c.treasury.id}, topics ${c.topics.colony} / ${c.topics.immune}, founders ${c.agents.map((a) => `${a.name} ${a.id}`).join(", ")}`);
}

// demo pace: faster laws of nature, so births, deaths and approvals happen within minutes
if (process.env.DEMO_LAWS === "1") {
  // under selection (the default) birth and death read the paper book: +6% has a child, -15% is broke,
  // 6% behind holding is outcompeted, and every 12 ticks the season's best has a child
  const demo = process.env.SELECTION === "0"
    ? { rent: 0.03, thinkFee: 0.01, birthAt: 1.15, dieAt: 0.35, bigMove: 3, grace: 5 }
    : { rent: 0.03, thinkFee: 0.01, birthAt: 1.06, dieAt: 0.85, dieEdge: 0.06, season: 12, bigMove: 3, grace: 8 };
  for (const [k, v] of Object.entries(demo)) if ((engine.c!.laws as any)[k] !== v) await engine.setLaw(k, v, "owner (demo pace)");
}

// the Sepolia side (Bloxchain-governed ColonyLaws), once scripts/sepolia-setup.ts has run
const sepoliaSide = SepoliaSide.load(engine.events, engine.keys, () => engine.c);
if (sepoliaSide) engine.lawmaker = { propose: (a, k, to, why) => sepoliaSide.proposeLaw(a, k, to, why), decide: (id, ok) => sepoliaSide.decideLaw(id, ok) };
// a law changed on Sepolia (an agent proposed it, the owner approved) outranks the demo pace and
// anything the engine last saved: the chain is where laws are made
if (sepoliaSide) {
  const onChain = await sepoliaSide.lawsOnChain(Object.keys(engine.c!.laws)).catch(() => ({} as Record<string, number>));
  for (const [k, v] of Object.entries(onChain)) if ((engine.c!.laws as any)[k] !== v) await engine.setLaw(k, v, "ColonyLaws on Sepolia");
}
// ColonyLaws v2 decides births and deaths (LAWS_V2=1): the engine asks it first, and its lines are the colony's
if (sepoliaSide?.v2) {
  engine.gate = sepoliaSide.gate();
  const read = (k: string) => sepoliaSide.gov.pc.readContract({ address: sepoliaSide.v2!, abi: V2_LAWS_ABI, functionName: "law", args: [("0x" + Buffer.from(k).toString("hex").padEnd(64, "0")) as `0x${string}`] }) as Promise<bigint>;
  for (const [k, scale] of [["dieEdge", 1e6], ["dieAt", 1e6], ["maxPop", 1]] as const) {
    const v = Number(await read(k).catch(() => -1n)) / scale;
    if (v >= 0 && (engine.c!.laws as any)[k] !== v) await engine.setLaw(k, v, "ColonyLaws v2 on Sepolia");
  }
  console.log(`ColonyLaws v2 decides births and deaths: ${sepoliaSide.v2}`);
}
console.log(sepoliaSide ? `sepolia governance: account ${sepoliaSide.gov.account}, laws ${sepoliaSide.gov.laws}` : "sepolia governance: not set up yet (scripts/sepolia-setup.ts)");

// every agent's identity on Hedera itself: ERC-8004, registered by the agent from its own account,
// and an HCS-14 UAID (the Sepolia identity, linked from its ENS name, stays)
if (process.env.HEDERA_IDENTITY !== "0") wireHederaIdentity(engine.events, engine.keys, () => engine.c, cfg.NETWORK);

// the ENS family tree, once scripts/ens-setup.ts has run
const family = cfg.SEPOLIA_KEY ? new FamilyTree() : null;
if (family) {
  wireFamily(engine.events, engine.keys, () => engine.c, family, cfg.PUBLIC_URL);
  engine.ensSummary = () => family.summary();
}
console.log(family?.ready ? `ens: ${family.s.colony!.name}` : "ens: not set up yet (scripts/ens-setup.ts)");

// one line per event; deaths say why, seasons say who won and by how much
const why = (e: any) =>
  typeof e.reason === "string" ? e.reason.slice(0, 90)
  : typeof e.cause === "string" ? e.cause
  : e.kind === "season" ? `${e.status}${e.winner ? `: ${e.winner} won, ${(100 * e.edge).toFixed(1)}% over holding this season` : e.status === "ends" ? ": no winner" : ""}`
  : "";
engine.events.on("event", (e) => console.log(`[${e.kind}]`, e.agent ?? "", why(e)));

if (flag("--once")) {
  const r = await engine.runTick();
  console.log("tick", r);
  closeClients();
  process.exit(0);
}

const paywall = await makePaywall({
  network: cfg.NETWORK, path: "/signal", priceTinybar: SIGNAL_PRICE_TINYBAR,
  payTo: () => engine.readerAccount(), description: "News Reader's latest read of the crypto news for HBAR",
}).catch((e) => { console.warn("x402 paywall unavailable:", (e as Error).message); return undefined; });

const api = Object.assign(engine, {
  rogue: async (agent: string) => {
    if (!sepoliaSide) throw new Error("sepolia governance is not set up yet");
    return sepoliaSide.rogue(agent);
  },
  signalPreview: () => ({ reader: engine.readerAccount(), at: engine.news.at, priceHbar: SIGNAL_PRICE_TINYBAR / 1e8 }),
  signal: async () => ({ score: engine.news.score, why: engine.news.why, headlines: engine.news.headlines, at: engine.news.at, reader: engine.news.by, hbarUsd: engine.price }),
});
createServer(api as any, { paywall, onSale: (s) => engine.onSale(s), ownerToken: process.env.OWNER_TOKEN }).listen(cfg.PORT, () => console.log(`colony API on http://0.0.0.0:${cfg.PORT} (brain: ${engine.llm?.name ?? "genes"})`));
engine.start();
engine.runTick().catch((e) => console.error("first tick failed:", e));

// Ctrl+C: let a running tick finish (up to 30 s) and save, so the books match the chain
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.once(sig, async () => {
    engine.stop();
    for (let i = 0; i < 60 && engine.busy; i++) await new Promise((r) => setTimeout(r, 500));
    engine.save();
    closeClients();
    process.exit(0);
  });
}

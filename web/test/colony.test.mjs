// Run from the repo root: node --test web/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { reconstruct, layoutTree, tint, describeGenes, parseDna, decodeMirror, decodeMirrorMessages, mergeEvents, energySeries, explorer, niceTicks } from "../colony.js";

const DNA = "size=0.119;trend=-0.408;lookback=7.487;trigger=2.202;newsTrust=0.556;hold=30.038;stop=7.527;take=6.248;thinkRate=6.797;caution=0";
const LAWS = { rent: 0.02, thinkFee: 0.01, birthAt: 1.6, dieAt: 0.4, bigMove: 25, maxPop: 8, minPop: 3, mutation: 0.15, scar: 3, mandate: 5, grace: 3 };
const at = (m) => new Date(Date.UTC(2026, 11, 4, 14, m, 0)).toISOString();

/** a colony's first hour, in the engine's event shapes (colony/src/colony/*.ts) */
const EVENTS = [
  { v: 1, kind: "genesis", at: at(0), seq: 1, colony: "agent-os", network: "testnet", treasury: "0.0.100", topics: { colony: "0.0.101", immune: "0.0.102" }, laws: LAWS, startEnergy: 20 },
  { v: 1, kind: "nursery", at: at(1), seq: 2, dna: "b1b74551", genes: DNA, unseenFitness: 0.051, gens: 3, curve: [[0, -0.0206, -0.0834, 0.0379], [1, -0.0162, -0.0405, -0.0244], [2, -0.0016, -0.0178, -0.045]] },
  { v: 1, kind: "birth", at: at(2), seq: 4, agent: "watcher-74a7", account: "0.0.201", evm: "0xaa", species: "watcher", gen: 0, parents: [], dna: "74a74af7", genes: DNA, endowment: { hbar: 20, usdc: 17.3 }, reason: "founder" },
  { v: 1, kind: "birth", at: at(3), seq: 5, agent: "reader-da98", account: "0.0.202", evm: "0xbb", species: "reader", gen: 0, parents: [], dna: "da98723a", genes: DNA, endowment: { hbar: 20, usdc: 17.3 }, reason: "founder" },
  { v: 1, kind: "birth", at: at(4), seq: 6, agent: "swapper-6765", account: "0.0.203", evm: "0xcc", species: "swapper", gen: 0, parents: [], dna: "676551c2", genes: DNA, endowment: { hbar: 20, usdc: 17.3 }, reason: "founder" },
  { v: 1, kind: "decision", at: at(10), seq: 7, agent: "watcher-74a7", action: "buy", size: 0.12, confidence: 0.7, reason: "dip of 2.4% under the 5 h mean", by: "genes", genes: "buy", news: 0.1 },
  { v: 1, kind: "trade", at: at(10), seq: 8, agent: "watcher-74a7", account: "0.0.201", from: "USDC", to: "HBAR", amount: 2, out: 41.2, ok: true, tx: "0.0.201@1796394900.000000001", fee: 0.35, price: 0.0482 },
  { v: 1, kind: "decision", at: at(12), seq: 9, agent: "swapper-6765", action: "buy", size: 0.4, confidence: 0.9, reason: "strong dip, asks for capital", by: "llm", genes: "buy", news: 0.2 },
  { v: 1, kind: "vote", at: at(12), seq: 10, agent: "swapper-6765", idea: "borrow 30.00 HBAR to buy", yes: ["watcher-74a7"], no: ["reader-da98"], passed: true },
  { v: 1, kind: "stake", at: at(12), seq: 11, agent: "swapper-6765", stake: 0.6 },
  { v: 1, kind: "approval", at: at(13), seq: 12, id: "0.0.900", agent: "swapper-6765", account: "0.0.203", action: "buy", hbarValue: 30, size: 30, reason: "strong dip, asks for capital", yes: ["watcher-74a7"], no: ["reader-da98"], stake: 0.6, scheduleId: "0.0.900", status: "pending", createdAt: at(13) },
  { v: 1, kind: "approval", at: at(14), seq: 13, id: "0.0.901", agent: "watcher-74a7", account: "0.0.201", action: "buy", hbarValue: 26, size: 26, reason: "second try", yes: [], no: [], stake: 0.52, scheduleId: "0.0.901", status: "pending", createdAt: at(14) },
  { v: 1, kind: "approval", at: at(20), seq: 14, id: "0.0.900", agent: "swapper-6765", status: "approved", tx: "0.0.100@1796395000.000000002", stakeReturned: 0.6 },
  { v: 1, kind: "approval", at: at(21), seq: 15, id: "0.0.901", agent: "watcher-74a7", status: "denied", stakeKept: 0.52 },
  { v: 1, kind: "books", at: at(25), seq: 16, price: 0.0485, agents: [
    { agent: "watcher-74a7", account: "0.0.201", energy: 21.5, fitness: 0.075, rent: 0.1, thoughts: 1, trades: 1, sales: 0, dna: DNA },
    { agent: "reader-da98", account: "0.0.202", energy: 19.2, fitness: -0.04, rent: 0.1, thoughts: 0, trades: 0, sales: 0, dna: DNA },
    { agent: "swapper-6765", account: "0.0.203", energy: 33.0, fitness: 0.65, rent: 0.1, thoughts: 3, trades: 0, sales: 0, dna: DNA },
  ] },
  { v: 1, kind: "birth", at: at(30), seq: 17, agent: "swapper-1a2b", account: "0.0.204", evm: "0xdd", species: "swapper", gen: 1, parents: ["swapper-6765", "watcher-74a7"], dna: "1a2b3c4d", genes: DNA, endowment: { hbar: 16, usdc: 0.5 }, reason: "swapper-6765 had energy 33.00" },
  { v: 1, kind: "antibody", at: at(32), seq: 18, agent: "watcher-74a7", text: "do not buy a dip on one bad candle", lossPct: 4.2 },
  { v: 1, kind: "death", at: at(35), seq: 19, agent: "reader-da98", account: "0.0.202", cause: "starved", steps: ["usdc home", "deleted"], energy: 7.1, fitness: -0.64, gen: 0 },
  { v: 1, kind: "blocked", at: at(36), seq: 20, agent: "watcher-74a7", what: "recordFitness", error: "NoPermission", tx: "0x" + "ab".repeat(32) },
  { v: 1, kind: "books", at: at(50), seq: 21, price: 0.049, agents: [
    { agent: "watcher-74a7", account: "0.0.201", energy: 22.0, fitness: 0.1, rent: 0.2, thoughts: 1, trades: 1, sales: 0, dna: DNA },
    { agent: "swapper-6765", account: "0.0.203", energy: 17.0, fitness: -0.15, rent: 0.2, thoughts: 3, trades: 0, sales: 0, dna: DNA },
    { agent: "swapper-1a2b", account: "0.0.204", energy: 16.4, fitness: 0, rent: 0.04, thoughts: 0, trades: 0, sales: 0, dna: DNA },
  ] },
];

test("reconstruct: colony, alive and dead agents, parents", () => {
  const s = reconstruct(EVENTS);
  assert.equal(s.colony.name, "agent-os");
  assert.equal(s.colony.network, "testnet");
  assert.deepEqual(s.colony.treasury, { id: "0.0.100" });
  assert.equal(s.colony.topics.colony, "0.0.101");
  assert.equal(s.colony.laws.maxPop, 8);
  assert.equal(s.colony.tick, 10); // two books events, every 5 ticks
  assert.equal(s.agents.length, 4);
  const by = Object.fromEntries(s.agents.map((a) => [a.name, a]));
  assert.deepEqual(s.agents.filter((a) => a.alive).map((a) => a.name).sort(), ["swapper-1a2b", "swapper-6765", "watcher-74a7"]);
  assert.deepEqual(s.agents.filter((a) => !a.alive).map((a) => a.name), ["reader-da98"]);
  assert.equal(by["reader-da98"].cause, "starved");
  assert.equal(by["reader-da98"].died, at(35));
  assert.equal(by["reader-da98"].energy, 7.1);
  assert.deepEqual(by["swapper-1a2b"].parents, ["swapper-6765", "watcher-74a7"]);
  assert.equal(by["swapper-1a2b"].gen, 1);
  assert.deepEqual(by["watcher-74a7"].parents, []);
  assert.equal(by["watcher-74a7"].id, "0.0.201");
  assert.equal(by["watcher-74a7"].genes.trend, -0.408);
});

test("reconstruct: books, last decision, brain", () => {
  const s = reconstruct(EVENTS);
  const by = Object.fromEntries(s.agents.map((a) => [a.name, a]));
  assert.equal(by["watcher-74a7"].energy, 22.0);
  assert.equal(by["watcher-74a7"].fitness, 0.1);
  assert.equal(by["watcher-74a7"].books.trades, 1);
  assert.equal(by["watcher-74a7"].books.tradeFees, 0.35);
  assert.equal(by["watcher-74a7"].books.rentPaid, 0.2);
  assert.equal(by["swapper-6765"].books.thoughts, 3);
  assert.equal(by["swapper-6765"].books.thinkPaid, 0.03);
  assert.equal(by["watcher-74a7"].last.action, "buy");
  assert.equal(by["watcher-74a7"].last.by, "genes");
  assert.equal(by["swapper-6765"].last.by, "llm");
  assert.equal(s.brain, "llm");
  assert.equal(s.price, 0.049);
});

test("reconstruct: approvals pending -> approved / denied with the stake", () => {
  const s = reconstruct(EVENTS);
  assert.equal(s.approvals.length, 2);
  const [a, b] = s.approvals;
  assert.equal(a.id, "0.0.900");
  assert.equal(a.status, "approved");
  assert.equal(a.stakeReturned, 0.6);
  assert.equal(a.tx, "0.0.100@1796395000.000000002");
  assert.equal(a.decidedAt, at(20));
  assert.equal(a.hbarValue, 30);
  assert.deepEqual(a.yes, ["watcher-74a7"]);
  assert.equal(b.status, "denied");
  assert.equal(b.stakeKept, 0.52);
  // only the request: still pending
  const pending = reconstruct(EVENTS.filter((e) => !(e.kind === "approval" && e.status !== "pending")));
  assert.deepEqual(pending.approvals.map((x) => x.status), ["pending", "pending"]);
});

test("reconstruct: nursery curve and antibodies", () => {
  const s = reconstruct(EVENTS);
  assert.equal(s.nursery.dna, "b1b74551");
  assert.equal(s.nursery.unseenFitness, 0.051);
  assert.deepEqual(s.nursery.curve, [
    { gen: 0, best: -0.0206, mean: -0.0834, valBest: 0.0379 },
    { gen: 1, best: -0.0162, mean: -0.0405, valBest: -0.0244 },
    { gen: 2, best: -0.0016, mean: -0.0178, valBest: -0.045 },
  ]);
  assert.deepEqual(s.antibodies, [{ text: "do not buy a dip on one bad candle", from: "watcher-74a7", at: at(32), lossPct: 4.2 }]);
});

test("reconstruct: order-independent and tolerant of junk", () => {
  const shuffled = [...EVENTS].reverse();
  const s = reconstruct([null, 5, { nope: 1 }, { kind: "birth" }, ...shuffled]);
  assert.equal(s.agents.length, 4);
  assert.equal(s.approvals.find((x) => x.id === "0.0.900").status, "approved");
  const empty = reconstruct([]);
  assert.equal(empty.agents.length, 0);
  assert.equal(empty.nursery, null);
});

test("decodeMirrorMessages: base64, chunk reassembly across a UTF-8 character", () => {
  const enc = (s) => Buffer.from(s, "utf8");
  const body = JSON.stringify({ v: 1, kind: "antibody", at: at(1), agent: "watcher-74a7", text: "price — not news" });
  const bytes = enc(body);
  const cut = bytes.indexOf(0xe2) + 1; // split inside the 3-byte em dash
  const tid = { account_id: "0.0.100", nonce: 0, scheduled: false, transaction_valid_start: "1796394896.108542482" };
  const msgs = [
    { sequence_number: 3, consensus_timestamp: "2.0", message: bytes.subarray(cut).toString("base64"), chunk_info: { initial_transaction_id: tid, number: 2, total: 2 } },
    { sequence_number: 1, consensus_timestamp: "1.0", message: enc(JSON.stringify(EVENTS[0])).toString("base64"), chunk_info: { initial_transaction_id: { ...tid, transaction_valid_start: "1.0" }, number: 1, total: 1 } },
    { sequence_number: 2, consensus_timestamp: "1.5", message: bytes.subarray(0, cut).toString("base64"), chunk_info: { initial_transaction_id: tid, number: 1, total: 2 } },
    { sequence_number: 4, consensus_timestamp: "3.0", message: Buffer.from("not json").toString("base64") },
  ];
  const out = decodeMirrorMessages(msgs);
  assert.equal(out.length, 2);
  assert.equal(out[0].kind, "genesis");
  assert.equal(out[1].text, "price — not news");
  assert.equal(out[1].seq, 2);
  // the second chunk has not arrived yet: nothing is emitted for it
  assert.equal(decodeMirrorMessages(msgs.filter((m) => m.sequence_number !== 3)).length, 1);
});

test("mergeEvents: the SSE copy and the HCS copy of an event count once", () => {
  const hcs = EVENTS.slice(0, 6).map(({ seq, ...e }) => ({ ...e, seq, consensusAt: "x" }));
  const sse = EVENTS.slice(3, 9);
  const m = mergeEvents(hcs, sse);
  assert.equal(m.length, 9);
  assert.deepEqual(m.map((e) => e.seq), [1, 2, 4, 5, 6, 7, 8, 9, 10]);
});

test("energySeries: one line per agent from books events", () => {
  const s = energySeries(EVENTS);
  const by = Object.fromEntries(s.map((x) => [x.agent, x.points.map((p) => p.energy)]));
  assert.deepEqual(by["watcher-74a7"], [21.5, 22.0]);
  assert.deepEqual(by["reader-da98"], [19.2]);
  assert.deepEqual(by["swapper-1a2b"], [16.4]);
});

test("layoutTree: 8 agents over 3 generations, no overlaps, parents above children", () => {
  const ag = (name, parents = []) => ({ name, parents, species: "watcher" });
  const agents = [
    ag("A"), ag("B"), ag("C"),
    ag("A1", ["A"]), ag("A2", ["A"]), ag("B1", ["B", "C"]),
    ag("A1a", ["A1"]), ag("A1b", ["A1", "B1"]),
  ];
  const t = layoutTree(agents);
  assert.equal(t.nodes.length, 8);
  const n = Object.fromEntries(t.nodes.map((x) => [x.name, x]));
  for (const f of ["A", "B", "C"]) assert.equal(n[f].depth, 0);
  for (const c of ["A1", "A2", "B1"]) assert.equal(n[c].depth, 1);
  for (const g of ["A1a", "A1b"]) assert.equal(n[g].depth, 2);
  for (const a of agents) for (const p of a.parents) assert.ok(n[p].y + n[p].h < n[a.name].y, `${p} sits above ${a.name}`);
  for (let i = 0; i < t.nodes.length; i++) {
    for (let j = i + 1; j < t.nodes.length; j++) {
      const a = t.nodes[i], b = t.nodes[j];
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(apart, `${a.name} and ${b.name} overlap`);
    }
  }
  for (const x of t.nodes) {
    assert.ok(x.x >= 0 && x.y >= 0 && x.x + x.w <= t.width && x.y + x.h <= t.height, `${x.name} inside the canvas`);
  }
  assert.equal(t.edges.length, 7);
  assert.equal(t.edges.filter((e) => e.kind === "mate").length, 2);
  // a parent sits over the middle of its children
  assert.equal(n.A.x, (n.A1.x + n.A2.x) / 2);
});

test("layoutTree: empty input and missing parents", () => {
  assert.deepEqual(layoutTree([]).nodes, []);
  const t = layoutTree([{ name: "orphan", parents: ["gone"] }, { name: "x", parents: ["x"] }]);
  assert.deepEqual(t.nodes.map((n) => n.depth), [0, 0]);
  assert.equal(t.edges.length, 0);
});

// expected numbers from colony/src/genome.ts (npx tsx, 4 Dec 2026)
test("tint matches the TypeScript genome", () => {
  const live = { size: 0.11935142380689343, trend: -0.40840580272521815, lookback: 4.785181933307111, trigger: 2.202172199916095, newsTrust: 0.5558133206042123, hold: 30.038388620943536, stop: 7.527400336926803, take: 6.247554356531969, thinkRate: 6.796589870005846, caution: 0 };
  const bold = { size: 0.5, trend: 1, lookback: 12, trigger: 1, newsTrust: 0.9, hold: 10, stop: 3, take: 9, thinkRate: 40, caution: 1 };
  const small = { size: 0.05, trend: -1, lookback: 2, trigger: 0.5, newsTrust: 0.1, hold: 40, stop: 9, take: 2, thinkRate: 80, caution: 0.35 };
  const mid = { size: 0.27, trend: 0.1, lookback: 6, trigger: 1.2, newsTrust: 0.4, hold: 15, stop: 2.1, take: 12.4, thinkRate: 20, caution: 0.5 };
  assert.deepEqual(tint(live, "watcher"), [91, 157, 208]);
  assert.deepEqual(tint(bold, "reader"), [189, 166, 15]);
  assert.deepEqual(tint(small, "swapper"), [99, 222, 95]);
  assert.deepEqual(tint(mid, "watcher"), [44, 110, 218]);
  assert.deepEqual(describeGenes(bold), [
    "you follow momentum",
    "you look back 12 hours and act on moves of about 1.0%",
    "you trade about 50% of what you hold at a time",
    "you trust the news a lot",
    "you plan to hold for about 10 hours, cut losses at 3.0% and take profit at 9.0%",
    "you are careful and ask before big moves",
  ]);
});

test("parseDna and explorer links", () => {
  assert.equal(parseDna(DNA).thinkRate, 6.797);
  assert.throws(() => parseDna("size=0.1"));
  const x = explorer("testnet");
  assert.equal(x.account("0.0.5"), "https://hashscan.io/testnet/account/0.0.5");
  assert.equal(x.tx("0.0.5@1.2"), "https://hashscan.io/testnet/transaction/0.0.5-1-2");
  assert.equal(x.topic("0.0.9"), "https://hashscan.io/testnet/topic/0.0.9");
  assert.match(x.tx("0x" + "ab".repeat(32)), /^https:\/\/sepolia\.etherscan\.io\/tx\/0x/);
  assert.equal(explorer("mainnet").account("0.0.5"), "https://hashscan.io/mainnet/account/0.0.5");
  const t = niceTicks(-0.083, 0.051);
  assert.ok(t[0] <= -0.083 && t[t.length - 1] >= 0.051);
});

test("reconstruct: a set law changes the colony, a proposed one does not", () => {
  const s = reconstruct([
    ...EVENTS,
    { v: 1, kind: "law", at: at(60), key: "rent", from: 0.02, to: 0.05, by: "owner (demo pace)", status: "set" },
    { v: 1, kind: "law", at: at(61), key: "maxPop", from: 8, to: 12, by: "app", status: "proposed" },
  ]);
  assert.equal(s.colony.laws.rent, 0.05);
  assert.equal(s.colony.laws.maxPop, 8);
  assert.equal(s.colony.laws.thinkFee, 0.01);
});

test("decodeMirror: page by page, a chunk group split across pages", () => {
  const body = Buffer.from(JSON.stringify(EVENTS[1]), "utf8");
  const tid = { account_id: "0.0.100", nonce: 0, transaction_valid_start: "5.5" };
  const p1 = [{ sequence_number: 2, consensus_timestamp: "2", message: body.subarray(0, 40).toString("base64"), chunk_info: { initial_transaction_id: tid, number: 1, total: 2 } }];
  const p2 = [{ sequence_number: 3, consensus_timestamp: "3", message: body.subarray(40).toString("base64"), chunk_info: { initial_transaction_id: tid, number: 2, total: 2 } }];
  const r1 = decodeMirror(p1);
  assert.equal(r1.events.length, 0);
  assert.equal(r1.pending.length, 1);
  const r2 = decodeMirror([...r1.pending, ...p2]);
  assert.equal(r2.pending.length, 0);
  assert.equal(r2.events.length, 1);
  assert.equal(r2.events[0].kind, "nursery");
  assert.equal(r2.events[0].curve.length, 3);
});

test("name events attach the ENS name and ERC-8004 id", async () => {
  const { reconstruct } = await import("../colony.js");
  const s = reconstruct([
    { v: 1, kind: "birth", at: "t0", agent: "watcher-1", species: "watcher", gen: 0, parents: [], account: "0.0.7", genes: "size=0.2;trend=0.5;lookback=6;trigger=1;newsTrust=0.3;hold=10;stop=2;take=5;thinkRate=20;caution=0.5" },
    { v: 1, kind: "name", at: "t1", agent: "watcher-1", ens: "watcher-1.agentoscolony.eth", erc8004: "11607" },
  ]);
  const a = s.agents.find((x) => x.name === "watcher-1");
  assert.equal(a.ens, "watcher-1.agentoscolony.eth");
  assert.equal(a.erc8004, "11607");
});

test("identity events attach the Hedera ERC-8004 id and the HCS-14 UAID", async () => {
  const { reconstruct } = await import("../colony.js");
  const s = reconstruct([
    { v: 1, kind: "birth", at: "t0", agent: "reader-1", species: "reader", gen: 0, parents: [], account: "0.0.7", genes: "size=0.2;trend=0.5;lookback=6;trigger=1;newsTrust=0.3;hold=10;stop=2;take=5;thinkRate=20;caution=0.5" },
    { v: 1, kind: "identity", at: "t1", agent: "reader-1", agentId: "420", uaid: "uaid:aid:abc;uid=420;registry=erc-8004;proto=a2a;nativeId=hedera:testnet:0.0.7", tx: "0x409b" },
  ]);
  const a = s.agents.find((x) => x.name === "reader-1");
  assert.equal(a.hederaId, "420");
  assert.match(a.uaid, /^uaid:aid:abc;uid=420/);
  assert.equal(a.identityTx, "0x409b");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeChain } from "./fake-chain.ts";
import { Events } from "../src/events.ts";
import { birth } from "../src/colony/lifecycle.ts";
import { newColony, alive } from "../src/colony/state.ts";
import { tick, approve, deny, type TickDeps } from "../src/colony/tick.ts";
import { randomGenes, type Genes } from "../src/genome.ts";
import { rng } from "../src/rng.ts";
import type { LLM } from "../src/llm.ts";
import type { Candle } from "../src/market/prices.ts";

const rising: Candle[] = Array.from({ length: 30 }, (_, i) => {
  const p = 0.04 * (1 + 0.004 * i);
  return { t: 1_700_000_000 + i * 3600, o: p, h: p, l: p, c: p };
});
const eager = (over: Partial<Genes> = {}): Genes => ({ ...randomGenes(rng(1)), thinkRate: 96, trend: 1, trigger: 0.2, newsTrust: 0, size: 0.3, caution: 0, ...over });
const llm = (out: object): LLM => ({ name: "fake", json: async () => out as any });

async function setup(o: { laws?: object; genes?: Genes[]; usdc?: number } = {}) {
  const chain = fakeChain({ usdcPerHbar: 0.05 });
  const events = new Events(chain, "0.0.900");
  const c = newColony({ name: "t", network: "fake", treasury: { id: "0.0.1", evm: "0x1" }, topics: { colony: "0.0.900", immune: "0.0.901" }, startEnergy: 20, laws: { grace: 0, ...o.laws } });
  const d: TickDeps = { chain, events, rng: rng(2), llm: null, candles: rising, price: 0.05, news: { score: 0, why: "quiet" }, dayTicks: 30 };
  for (const g of o.genes ?? [eager()]) {
    const a = (await birth(c, d, { genes: g, species: "watcher" }))!;
    a.genes = g; // pin the genes (birth mutates)
    if (o.usdc) chain.usdc.set(a.id, o.usdc);
  }
  chain.messages.length = 0;
  return { chain, events, c, d };
}

test("a small buy executes a swap and is logged as a decision then a trade", async () => {
  const { chain, c, d } = await setup({ usdc: 0.2 });
  await tick(c, d);
  const kinds = chain.messages.map((m) => m.msg.kind);
  assert.ok(kinds.indexOf("decision") >= 0 && kinds.indexOf("decision") < kinds.indexOf("trade"), kinds.join(","));
  const t = chain.messages.find((m) => m.msg.kind === "trade")!.msg;
  assert.equal(t.from, "USDC");
  assert.equal(t.ok, true);
  assert.ok(alive(c)[0].entryPrice);
});

test("a big buy with a quorum stakes a deposit and waits for the owner", async () => {
  const g = eager();
  const { chain, c, d } = await setup({ genes: [g, g, g], usdc: 2, laws: { bigMove: 5 } });
  d.llm = llm({ action: "buy", size: 0.3, confidence: 0.9, reason: "strong trend", escalate: true });
  await tick(c, d);
  const ap = c.approvals.find((x) => x.status === "pending");
  assert.ok(ap, "an approval is pending");
  assert.ok(chain.messages.some((m) => m.msg.kind === "stake"));
  assert.ok(chain.messages.some((m) => m.msg.kind === "vote" && m.msg.passed));
  const agent = c.agents.find((x) => x.name === ap!.agent)!;
  const before = chain.hbar.get(agent.id)!;
  await approve(c, d, ap!.id);
  assert.equal(ap!.status, "approved");
  assert.ok(chain.hbar.get(agent.id)! > before + ap!.hbarValue - 1e-6, "capital and stake arrived");
});

test("a capital request lapses when its agent dies, so the owner is never asked to fund the dead", async () => {
  const g = eager();
  const { chain, c, d } = await setup({ genes: [g, g, g], usdc: 2, laws: { bigMove: 5 } });
  d.llm = llm({ action: "buy", size: 0.3, confidence: 0.9, reason: "strong trend", escalate: true });
  await tick(c, d);
  const ap = c.approvals.find((x) => x.status === "pending")!;
  assert.ok(ap, "an approval is pending");
  c.agents.find((x) => x.name === ap.agent)!.died = "starved";
  d.llm = llm({ action: "hold", size: 0, confidence: 0.5, reason: "wait" });
  await tick(c, d);
  assert.equal(ap.status, "expired");
  const e = chain.messages.find((m) => m.msg.kind === "approval" && m.msg.status === "expired")?.msg;
  assert.equal(e?.why, "its agent died");
});

test("denying keeps the stake in the treasury", async () => {
  const g = eager();
  const { chain, c, d } = await setup({ genes: [g, g], usdc: 2, laws: { bigMove: 5 } });
  d.llm = llm({ action: "buy", size: 0.3, confidence: 0.9, reason: "x", escalate: true });
  await tick(c, d);
  const ap = c.approvals.find((x) => x.status === "pending")!;
  const t0 = chain.hbar.get("0.0.1")!;
  await deny(c, d, ap.id);
  assert.equal(ap.status, "denied");
  assert.equal(chain.hbar.get("0.0.1"), t0);
  await assert.rejects(approve(c, d, ap.id), /no such pending approval/);
});

test("a failed swap is recorded and the books do not drift", async () => {
  const { chain, c, d } = await setup({ usdc: 0.2 });
  chain.setFailSwaps(true);
  await tick(c, d);
  const t = chain.messages.find((m) => m.msg.kind === "trade")!.msg;
  assert.equal(t.ok, false);
  assert.equal(alive(c)[0].books.trades, 0);
  assert.equal(alive(c)[0].entryPrice, undefined);
});

test("a painful loss writes one antibody that the next decision reads", async () => {
  const { chain, c, d } = await setup({ genes: [eager({ trend: -1 })] });
  const a = alive(c)[0];
  a.entryPrice = 0.06; // bought at 0.06, price is now 0.05: a 16% loss
  const seen: string[] = [];
  d.llm = { name: "spy", json: async (o: any) => { seen.push(o.user); return { action: "sell", size: 0.3, confidence: 0.8, reason: "cut the loss", escalate: false, lesson: "do not chase pumps" } as any; } };
  await tick(c, d);
  assert.equal(c.antibodies.length, 1);
  assert.ok(chain.messages.some((m) => m.topic === "0.0.901"));
  const n1 = seen.length;
  await tick(c, d);
  assert.ok(seen.slice(n1).some((u) => u.includes(c.antibodies[0].text)), "the next decision is told the lesson");
});

test("a starving agent dies in the same tick and its money goes home", async () => {
  const { chain, c, d } = await setup();
  const a = alive(c)[0];
  chain.hbar.set(a.id, 3); // far below dieAt * startEnergy
  chain.usdc.set(a.id, 0);
  const t0 = chain.hbar.get("0.0.1")!;
  const r = await tick(c, d);
  assert.deepEqual(r.died, [a.name]);
  assert.ok(chain.isDeleted(a.id));
  assert.ok(chain.hbar.get("0.0.1")! > t0);
});

test("a rich agent has a child and the colony refills from the nursery", async () => {
  const { chain, c, d } = await setup({ laws: { minPop: 2, maxPop: 4 } });
  c.nursery = { ranAt: "", champion: eager(), dna: "abcd1234", unseenFitness: 0.05, curve: [] };
  const a = alive(c)[0];
  chain.hbar.set(a.id, 40); // 2x the start energy
  a.energy = undefined;
  const r = await tick(c, d);
  assert.ok(r.born.length >= 1, JSON.stringify(r));
  assert.ok(alive(c).length >= 2);
});

test("an approval whose transfer fails books no loan and returns the stake", async () => {
  const g = eager();
  const { chain, c, d } = await setup({ genes: [g, g], usdc: 2, laws: { bigMove: 5 } });
  d.llm = llm({ action: "buy", size: 0.3, confidence: 0.9, reason: "x", escalate: true });
  await tick(c, d);
  const ap = c.approvals.find((x) => x.status === "pending")!;
  const agent = c.agents.find((x) => x.name === ap.agent)!;
  chain.hbar.set("0.0.1", ap.stake + 0.01); // the treasury can return the stake but not lend the capital
  await approve(c, d, ap.id);
  assert.equal(ap.status, "failed");
  assert.equal((agent as any).borrowed ?? 0, 0);
});

test("one agent failing does not stop the others or the referee", async () => {
  const g = eager();
  const { chain, c, d } = await setup({ genes: [g, g], usdc: 0.2 });
  const [a, b] = alive(c);
  const real = chain.balances.bind(chain);
  chain.balances = async (id: string) => { if (id === a.id) throw new Error("mirror lag"); return real(id); };
  const r = await tick(c, d);
  assert.ok(r.thought.includes(b.name));
  assert.ok(b.energy !== undefined, "the referee still valued the others");
});

test("an agent with no HBAR for fees eats through the colony bank instead of deadlocking", async () => {
  const { chain, c, d } = await setup({ usdc: 5 });
  const a = alive(c)[0];
  chain.hbar.set(a.id, 0.002); // all its HBAR went on rent and fees; it only holds USDC
  await tick(c, d);
  assert.ok(chain.log.includes(`bank ${a.id}`), "it sold USDC to the treasury");
  assert.ok(chain.hbar.get(a.id)! > 1, "it can pay fees again");
  assert.ok(!a.died);
});

test("paper only: a trade fills the paper book and is logged, with no swap on-chain", async () => {
  const { chain, c, d } = await setup({ usdc: 0.2 });
  (d as any).paperOnly = true;
  d.selection = true;
  c.selection = { since: c.tick }; // a race already under way (switching on reopens every book)
  let swaps = 0;
  const swap = chain.swap.bind(chain);
  chain.swap = async (...args: Parameters<typeof swap>) => { swaps++; return swap(...args); };
  await tick(c, d);
  const t = chain.messages.find((m) => m.msg.kind === "trade")?.msg;
  assert.ok(t, "a trade event");
  assert.equal(swaps, 0, "nothing swapped on-chain");
  assert.equal(t.via, "paper only");
  const trader = c.agents.find((x) => x.name === t.agent)!;
  assert.equal(trader.paper!.trades, 1);
  assert.ok(trader.paper!.hbar > trader.paper!.holdHbar, "it bought HBAR on paper");
});

test("a treasury down to its birth reserve owes gas back instead of paying it, and pays once it can", async () => {
  const { chain, c, d } = await setup({ usdc: 0.2 });
  d.refundGas = true;
  const a = alive(c)[0];
  const reserve = c.startEnergy * 1.5;
  chain.hbar.set(c.treasury.id, reserve); // nothing above the reserve
  const sends: [string, string, number, string?][] = [];
  const send = chain.send.bind(chain);
  chain.send = async (from, to, v, memo) => { sends.push([from, to, v, memo]); return send(from, to, v, memo); };
  await tick(c, d);
  assert.equal(sends.filter((x) => x[3]?.startsWith("gas back")).length, 0, "no refund below the reserve");
  assert.equal((a as any).gasOwed, 0.01, "the gas is owed");
  chain.hbar.set(c.treasury.id, reserve + 10); // rent and deaths refill it
  a.genes.trigger = 0; // and it trades again
  await tick(c, d);
  const back = sends.filter((x) => x[3]?.startsWith("gas back"));
  assert.equal(back.length, 1);
  assert.ok(Math.abs(back[0][2] - 0.02) < 1e-9, `this trade's gas and what was owed: ${back[0][2]}`);
  assert.equal((a as any).gasOwed ?? 0, 0);
});

test("a trade is also filled on the agent's paper book at the real price, and testnet gas comes back", async () => {
  const { chain, c, d } = await setup({ usdc: 0.2 });
  d.refundGas = true;
  const a = alive(c)[0];
  const sends: [string, string, number, string?][] = [];
  const send = chain.send.bind(chain);
  chain.send = async (from, to, v, memo) => { sends.push([from, to, v, memo]); return send(from, to, v, memo); };
  await tick(c, d);
  const t = chain.messages.find((m) => m.msg.kind === "trade")!.msg;
  assert.equal(t.ok, true);
  // the paper book opened at the decision's price and bought HBAR with its paper dollars
  assert.ok(a.paper, "a paper book");
  assert.equal(a.paper!.startPrice, 0.05);
  assert.equal(a.paper!.trades, 1);
  assert.ok(a.paper!.hbar > a.paper!.holdHbar, "it bought HBAR on paper");
  assert.equal(t.paper.trades, 1);
  assert.equal(t.paper.gas, 0.01);
  // the treasury paid the swap's gas back
  assert.deepEqual(sends.filter((x) => x[3]?.startsWith("gas back")), [["0.0.1", a.id, 0.01, `gas back ${a.name}`]]);
});

test("at demo pace the colony keeps one active trader", async () => {
  const { c, d } = await setup({ genes: [eager({ trigger: 3 }), eager({ trigger: 3 }), eager({ trigger: 3 })] });
  c.nursery = { ranAt: "t", champion: eager({ trigger: 2.5, size: 0.1, thinkRate: 6 }), dna: "abcd", unseenFitness: 0, curve: [] };
  d.activeTrader = true;
  await tick(c, d);
  const traders = alive(c).filter((a) => a.genes.trigger <= 1);
  assert.equal(traders.length, 1);
  assert.equal(traders[0].genes.trigger, 0.8);
  assert.ok(traders[0].genes.size >= 0.3 && traders[0].genes.thinkRate >= 10);
  await tick(c, d);
  assert.equal(alive(c).filter((a) => a.genes.trigger <= 1).length, 1, "only one");
});

// ---- selection on trading (docs/superpowers/specs/2026-12-05-selection-loop-design.md)

async function selecting(n = 3) {
  const quiet = (over: Partial<Genes> = {}) => eager({ thinkRate: 4, trigger: 4, ...over });
  const s = await setup({ genes: Array.from({ length: n }, () => quiet()), laws: { birthAt: 1.06, dieAt: 0.85, dieEdge: 0.06, season: 12, grace: 0, minPop: 0 } });
  s.d.selection = true;
  s.d.rng = () => 0.99; // nobody thinks: only the referee acts
  return s;
}

test("selection switches on with every book reopened at the same price, and a season begins", async () => {
  const { chain, c, d } = await selecting();
  await tick(c, d);
  assert.ok(c.selection);
  for (const a of alive(c)) assert.equal(a.paper!.startPrice, 0.05);
  assert.ok(chain.messages.some((m) => m.msg.kind === "season" && m.msg.status === "begins"));
  for (const a of alive(c)) assert.ok(a.health! > 0.4 && a.health! <= 0.5, `level with holding: ${a.health}`);
});

test("an agent far behind holding dies outcompeted; one that went broke dies broke", async () => {
  const { chain, c, d } = await selecting();
  await tick(c, d);
  const [loser, broke] = alive(c);
  loser.paper!.usd -= 100; // 10% of its book gone: well behind holding
  broke.paper!.usd = 0;
  broke.paper!.hbar = 0;
  await tick(c, d);
  const deaths = chain.messages.filter((m) => m.msg.kind === "death").map((m) => [m.msg.agent, m.msg.cause]);
  assert.ok(deaths.some(([n, why]) => n === loser.name && /outcompeted/.test(why)), JSON.stringify(deaths));
  assert.ok(deaths.some(([n, why]) => n === broke.name && /went broke/.test(why)), JSON.stringify(deaths));
});

test("growing with the market alone is not enough for a child", async () => {
  const { c, d } = await selecting(2);
  await tick(c, d);
  d.price = 0.07; // HBAR +40%: every book grows, nobody leads holding
  await tick(c, d);
  assert.equal(alive(c).length, 2, "no births from the market alone");
});

test("a book grown past the birth line, ahead of holding, has a child that takes half of it", async () => {
  const { c, d } = await selecting(2);
  await tick(c, d);
  const parent = alive(c)[0];
  parent.paper!.usd += 100; // +10%, all of it a lead over holding
  const before = parent.paper!.hbar * 0.05 + parent.paper!.usd;
  await tick(c, d);
  const child = alive(c).find((a) => a.parents[0] === parent.name);
  assert.ok(child, "a child");
  const after = parent.paper!.hbar * 0.05 + parent.paper!.usd;
  const childWorth = child!.paper!.hbar * 0.05 + child!.paper!.usd;
  assert.ok(Math.abs(after - childWorth) < 0.01 && Math.abs(after + childWorth - before) < 2, `${before} -> ${after} + ${childWorth}`);
  assert.equal(child!.gen, parent.gen + 1);
});

test("at the end of a season the agent furthest ahead of holding has a child", async () => {
  const { chain, c, d } = await selecting(3);
  await tick(c, d);
  const winner = alive(c)[1];
  winner.paper!.usd += 30; // +3% over holding (rent takes some), short of the +6% birth line
  for (let i = 0; i < 12; i++) await tick(c, d);
  const end = chain.messages.find((m) => m.msg.kind === "season" && m.msg.status === "ends")!.msg;
  assert.equal(end.winner, winner.name);
  assert.ok(alive(c).some((a) => a.parents[0] === winner.name), "the winner's child");
});

test("a full colony makes room: the season's worst trader goes and the winner has a child", async () => {
  const { chain, c, d } = await selecting(3);
  c.laws.maxPop = 3;
  await tick(c, d);
  const [best, , worst] = alive(c);
  best.paper!.usd += 30;  // +3% over holding
  worst.paper!.usd -= 20; // -2%: behind, but not yet outcompeted
  for (let i = 0; i < 12; i++) await tick(c, d);
  const deaths = chain.messages.filter((m) => m.msg.kind === "death").map((m) => [m.msg.agent, m.msg.cause]);
  assert.ok(deaths.some(([n, why]) => n === worst.name && /last of the season/.test(why)), JSON.stringify(deaths));
  assert.ok(alive(c).some((a) => a.parents[0] === best.name), "the winner's child");
  assert.equal(alive(c).length, 3);
});

test("a season is won on that season's trading: an old lead held since does not win again", async () => {
  const { chain, c, d } = await selecting(3);
  await tick(c, d);
  const early = alive(c)[0];
  early.paper!.usd += 30; // +3%, once, in the first season
  for (let i = 0; i < 24; i++) await tick(c, d); // two seasons; nobody trades again
  const ends = chain.messages.filter((m) => m.msg.kind === "season" && m.msg.status === "ends").map((m) => m.msg);
  assert.equal(ends.length, 2);
  assert.equal(ends[0].winner, early.name);
  assert.equal(ends[1].winner, undefined, `a stale lead won again: ${JSON.stringify(ends[1])}`);
  assert.equal(alive(c).filter((a) => a.parents[0] === early.name).length, 1, "one child, for the one good season");
});

test("a season's winner that is behind holding over its life (a lucky season) has no child", async () => {
  const { chain, c, d } = await selecting(3);
  await tick(c, d);
  const lucky = alive(c)[0];
  lucky.paper!.usd -= 40; // -4% in season 1: behind holding, not yet outcompeted
  for (let i = 0; i < 12; i++) await tick(c, d);
  lucky.paper!.usd += 25; // +2.5% in season 2: wins it, still behind over its life
  for (let i = 0; i < 12; i++) await tick(c, d);
  const ends = chain.messages.filter((m) => m.msg.kind === "season" && m.msg.status === "ends").map((m) => m.msg);
  assert.equal(ends.at(-1).winner, lucky.name);
  assert.equal(alive(c).filter((a) => a.parents[0] === lucky.name).length, 0, "no child for a lucky season");
});

test("a proven winner's child has two parents: the winner and the season's runner-up", async () => {
  const { c, d } = await selecting(3);
  await tick(c, d);
  const [winner, runner] = alive(c);
  winner.paper!.usd += 30; // +3%
  runner.paper!.usd += 15; // +1.5%
  for (let i = 0; i < 12; i++) await tick(c, d);
  const child = alive(c).find((a) => a.parents[0] === winner.name)!;
  assert.ok(child, "the winner's child");
  assert.deepEqual(child.parents, [winner.name, runner.name]);
});

test("a parent has at most one child a season, however far its book has grown", async () => {
  const { c, d } = await selecting(2);
  await tick(c, d);
  const parent = alive(c)[0];
  parent.paper!.usd += 300; // +30%: far past the birth line
  for (let i = 0; i < 5; i++) await tick(c, d);
  assert.equal(alive(c).filter((a) => a.parents[0] === parent.name).length, 1);
});

test("a winner whose book is too small to split stays childless rather than seeding dust", async () => {
  const { chain, c, d } = await selecting(3);
  await tick(c, d);
  const poor = alive(c)[0];
  for (const k of ["hbar", "usd", "startUsd", "holdHbar", "holdUsd"] as const) poor.paper![k] /= 4; // a $250 book
  (poor as any).seasonMark = undefined;
  await tick(c, d);
  poor.paper!.usd += 10; // +4% over holding this season
  for (let i = 0; i < 12; i++) await tick(c, d);
  const end = chain.messages.find((m) => m.msg.kind === "season" && m.msg.status === "ends")!.msg;
  assert.equal(end.winner, poor.name);
  assert.equal(alive(c).filter((a) => a.parents[0] === poor.name).length, 0);
});

test("patience is not a fault: a full colony culls the season's worst trader, not an agent that never traded", async () => {
  const { chain, c, d } = await selecting(3);
  c.laws.maxPop = 3;
  await tick(c, d);
  const [best, idler, trier] = alive(c);
  for (let i = 0; i < 24; i++) await tick(c, d); // seasons 1-2: nobody leads, no winner
  best.paper!.usd += 30; // season 3: best leads
  trier.paper!.usd -= 1; // trier traded, and is a little behind holding
  (trier as any).lastTradeTick = c.tick;
  for (let i = 0; i < 12; i++) await tick(c, d);
  const deaths = chain.messages.filter((m) => m.msg.kind === "death").map((m) => [m.msg.agent, m.msg.cause]);
  assert.deepEqual(deaths.map((x) => x[0]), [trier.name], JSON.stringify(deaths));
  assert.match(deaths[0][1], /last of the season/);
  assert.ok(!idler.died, "the patient agent lives");
});

test("a season nobody wins passes without a birth or a death", async () => {
  const { chain, c, d } = await selecting(3);
  c.laws.maxPop = 8;
  await tick(c, d);
  for (let i = 0; i < 48; i++) await tick(c, d); // four seasons of nobody trading
  assert.equal(chain.messages.filter((m) => m.msg.kind === "season" && m.msg.status === "ends").length, 4);
  assert.equal(chain.messages.filter((m) => m.msg.kind === "death" || m.msg.kind === "birth").length, 0);
  assert.equal(alive(c).length, 3);
});

test("a full colony's cull spares the child born last season", async () => {
  const { chain, c, d } = await selecting(4);
  c.laws.maxPop = 4;
  await tick(c, d);
  const [best, ...veterans] = alive(c); // three founders who never trade
  best.paper!.usd += 30;
  for (let i = 0; i < 12; i++) await tick(c, d); // season 1: a veteran goes, best has a child
  const child = alive(c).find((a) => a.parents[0] === best.name)!;
  assert.ok(child, "the winner's child");
  best.paper!.usd += 30; // best wins season 2 as well
  for (let i = 0; i < 12; i++) await tick(c, d);
  const deaths = chain.messages.filter((m) => m.msg.kind === "death").map((m) => m.msg.agent);
  assert.equal(deaths.length, 2, JSON.stringify(deaths));
  assert.ok(deaths.every((n) => veterans.some((v) => v.name === n)), `veterans go, a season in: ${JSON.stringify(deaths)}`);
  assert.ok(!deaths.includes(child.name), `the newborn was culled: ${JSON.stringify(deaths)}`);
});

test("paper only: a big buy fills on paper; the capital guardrail guards real money only", async () => {
  const { chain, c, d } = await setup({ usdc: 2, laws: { bigMove: 0.1 } });
  (d as any).paperOnly = true;
  d.selection = true;
  c.selection = { since: c.tick };
  d.llm = llm({ action: "buy", size: 0.5, confidence: 0.9, reason: "strong trend", escalate: false });
  await tick(c, d);
  assert.equal(c.approvals.length, 0, "no capital request for a paper trade");
  const t = chain.messages.find((m) => m.msg.kind === "trade")?.msg;
  assert.ok(t && t.via === "paper only", "it bought on paper");
});

test("a child takes its parent's entry with half of its position", async () => {
  const { c, d } = await selecting(2);
  await tick(c, d);
  const parent = alive(c)[0];
  parent.entryPrice = 0.045;
  parent.entryAt = 1_700_000_123;
  parent.paper!.usd += 100;
  await tick(c, d);
  const child = alive(c).find((a) => a.parents[0] === parent.name)!;
  assert.ok(child, "a child");
  assert.equal(child.entryPrice, 0.045);
  assert.equal(child.entryAt, 1_700_000_123);
});

test("in a time-lapse an entry is stamped with the market's hour, not the wall clock", async () => {
  const { c, d } = await setup({ usdc: 0.2 });
  d.now = rising.at(-1)!.t + 3600;
  await tick(c, d);
  assert.equal(alive(c)[0].entryAt, d.now);
});

test("under selection a child's on-chain body comes from the treasury; the parent's wallet is untouched", async () => {
  const { chain, c, d } = await selecting(2);
  await tick(c, d);
  const parent = alive(c)[0];
  const parentHbar = chain.hbar.get(parent.id)!;
  parent.paper!.usd += 100;
  await tick(c, d);
  const child = alive(c).find((a) => a.parents[0] === parent.name)!;
  assert.ok(child);
  assert.ok(Math.abs(chain.hbar.get(child.id)! - c.startEnergy / 2) < 1e-6, `child body ${chain.hbar.get(child.id)}`);
  assert.ok(Math.abs(chain.hbar.get(parent.id)! - parentHbar) < 0.1, "the parent's wallet keeps its HBAR (rent aside)");
});

test("in a time-lapse nobody buys the news; live, only agents whose genes trust it do", async () => {
  const bought: string[] = [];
  const s = await setup({ genes: [eager({ newsTrust: 0.9 }), eager({ newsTrust: 0.1 })] });
  s.d.buySignal = async (a) => { bought.push(a.name); return { paid: true, price: 0.05 }; };
  s.d.newsLive = false;
  await tick(s.c, s.d);
  assert.equal(bought.length, 0);
  s.d.newsLive = true;
  await tick(s.c, s.d);
  const [trusting, sceptic] = alive(s.c);
  assert.ok(bought.includes(trusting.name) && !bought.includes(sceptic.name), JSON.stringify(bought));
});

test("the book pays the nursery's costs: rent by the market hour, a thought at its price", async () => {
  const { c, d } = await selecting(1);
  d.hoursPerTick = 2;
  await tick(c, d);
  const a = alive(c)[0];
  const before = a.paper!.usd;
  await tick(c, d); // nobody thinks (rng 0.99): rent only
  const { DEFAULT_COSTS } = await import("../src/nursery.ts");
  assert.ok(Math.abs(before - a.paper!.usd - a.paper!.startUsd * DEFAULT_COSTS.rentPerHour * 2) < 1e-9);
});

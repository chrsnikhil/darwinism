import { propose, type Position } from "../policy.ts";
import { decide, learnLesson } from "../brain.ts";
import { dnaString, type Species } from "../genome.ts";
import type { LLM } from "../llm.ts";
import type { Candle } from "../market/prices.ts";
import { alive, type Agent, type Approval, type Colony } from "./state.ts";
import { birth, death, energyOf, metabolize, type LifeDeps } from "./lifecycle.ts";

export type News = { score: number; why: string };

export type TickDeps = LifeDeps & {
  llm: LLM | null;
  /** recent real hourly HBAR/USD candles */
  candles: Candle[];
  /** live HBAR/USD (the real market: decisions and display) */
  price: number;
  /** USDC per HBAR at the trading venue (books and sizes). On testnet the pool's own price, which is not the market's */
  venue?: number;
  news: News;
  /** ticks that make one "colony day" for thinkRate (demo time runs faster than real time) */
  dayTicks?: number;
  /** pay News Reader for its signal over x402; returns whether the payment settled */
  buySignal?: (buyer: Agent) => Promise<{ paid: boolean; from?: string; tx?: string; price?: number }>;
};

export type TickReport = { tick: number; thought: string[]; traded: string[]; asked: string[]; born: string[]; died: string[] };

/** HBAR kept back so an agent can always pay rent and fees */
const RESERVE = 2;

/** one round of colony life */
export async function tick(c: Colony, d: TickDeps): Promise<TickReport> {
  c.tick++;
  const r: TickReport = { tick: c.tick, thought: [], traded: [], asked: [], born: [], died: [] };
  const candles = [...d.candles, { t: Math.floor(Date.now() / 1000), o: d.price, h: d.price, l: d.price, c: d.price }];
  const starving = new Set<string>();

  for (const a of alive(c)) {
    await forage(c, d, a);
    const thinks = d.rng() < Math.min(1, a.genes.thinkRate / (d.dayTicks ?? 30));
    if (!(await metabolize(c, d, a, thinks ? 1 : 0))) {
      starving.add(a.id);
      continue;
    }
    if (!thinks) continue;
    r.thought.push(a.name);

    let news = d.news;
    if (d.buySignal && a.species !== "reader") {
      const s = await d.buySignal(a).catch(() => ({ paid: false }));
      if (!s.paid) news = { score: 0, why: "did not buy the news this time" };
    }

    const b = await d.chain.balances(a.id);
    const pos: Position = { hbar: b.hbar, usd: b.usdc, entryPrice: a.entryPrice, entryAt: a.entryAt };
    const proposal = propose(a.genes, candles, pos, news.score);
    const dec = await decide(d.llm, {
      name: a.name, species: a.species, genes: a.genes, proposal, news, position: pos, price: d.price,
      antibodies: c.antibodies.slice(-5).map((x) => x.text),
      books: a.energy !== undefined ? { energy: a.energy, start: a.books.born, earned: a.books.sales, spent: a.books.rentPaid + a.books.thinkPaid } : undefined,
    });
    a.last = { action: dec.action, reason: dec.reason, by: dec.by, at: new Date().toISOString() };
    await d.events.record("decision", { agent: a.name, action: dec.action, size: +dec.size.toFixed(3), confidence: +dec.confidence.toFixed(2), reason: dec.reason, by: dec.by, genes: proposal.action, news: news.score });
    if (dec.action === "hold") continue;

    if (dec.action === "buy") {
      const usdc = b.usdc * dec.size;
      const hbarValue = usdc / (d.venue ?? d.price);
      const big = dec.escalate || hbarValue > c.laws.bigMove * (1 - 0.5 * a.genes.caution);
      if (big) {
        if (await askForCapital(c, d, a, dec.reason, hbarValue, candles, news)) r.asked.push(a.name);
        continue;
      }
      const res = await d.chain.swap(a.id, "USDC", usdc);
      await recordTrade(c, d, a, "USDC", usdc, res);
      if (res.ok) {
        const got = res.out;
        a.entryPrice = a.entryPrice && b.hbar > RESERVE ? (a.entryPrice * (b.hbar - RESERVE) + d.price * got) / (b.hbar - RESERVE + got) : d.price;
        a.entryAt ??= Math.floor(Date.now() / 1000);
        r.traded.push(a.name);
      }
    } else {
      // selling (de-risking) is never blocked; it keeps a reserve for rent
      const hbar = Math.min(b.hbar - RESERVE, b.hbar * dec.size);
      if (hbar <= 0.1) continue;
      const res = await d.chain.swap(a.id, "HBAR", hbar);
      await recordTrade(c, d, a, "HBAR", hbar, res);
      if (res.ok) {
        r.traded.push(a.name);
        if (a.entryPrice) {
          const pnl = (d.price / a.entryPrice - 1) * 100;
          if (pnl < -c.laws.scar) await scar(c, d, a, dec.reason, -pnl, news);
        }
        if ((b.hbar - hbar) <= RESERVE * 1.5) { a.entryPrice = undefined; a.entryAt = undefined; }
      }
    }
  }

  await referee(c, d, starving, r);
  return r;
}

/**
 * Rent is paid in HBAR. An agent that has moved into USDC and is running low on HBAR converts a
 * little back first, like an animal eating from its fat reserves.
 */
async function forage(c: Colony, d: TickDeps, a: Agent) {
  const b = await d.chain.balances(a.id).catch(() => null);
  if (!b || b.hbar >= 1 || b.usdc <= 0) return;
  const venue = d.venue ?? d.price;
  const usdc = Math.min(b.usdc, (RESERVE * 2) * venue);
  if (usdc * (1 / venue) < 0.2) return;
  const res = await d.chain.swap(a.id, "USDC", usdc);
  await recordTrade(c, d, a, "USDC", usdc, res);
}

async function recordTrade(c: Colony, d: TickDeps, a: Agent, from: "HBAR" | "USDC", amount: number, res: { ok: boolean; out: number; tx?: string; fee?: number; error?: string }) {
  a.books.trades += res.ok ? 1 : 0;
  a.books.tradeFees += res.fee ?? 0;
  await d.events.record("trade", { agent: a.name, account: a.id, from, to: from === "HBAR" ? "USDC" : "HBAR", amount: +amount.toFixed(6), out: +res.out.toFixed(6), ok: res.ok, tx: res.tx, fee: res.fee, error: res.error, price: d.price });
}

/** a painful loss becomes a lesson every agent reads from now on */
async function scar(c: Colony, d: TickDeps, a: Agent, reason: string, lossPct: number, news: News) {
  const text = await learnLesson(d.llm, { agent: a.name, reason, lossPct, news: news.why });
  c.antibodies.push({ text, from: a.name, at: new Date().toISOString() });
  await d.events.record("antibody", { agent: a.name, text, lossPct: +lossPct.toFixed(2) });
  try {
    await d.chain.publish(c.topics.immune, { v: 1, kind: "antibody", agent: a.name, text, at: new Date().toISOString() });
  } catch { /* the colony topic already has it */ }
}

/**
 * A big buy is a request for the colony's capital. Other agents vote with their own genes; with a
 * quorum the agent stakes a deposit and schedules the transfer, which runs only when the owner
 * signs. Deny: the owner keeps the stake.
 */
async function askForCapital(c: Colony, d: TickDeps, a: Agent, reason: string, hbarValue: number, candles: Candle[], news: News): Promise<boolean> {
  if (c.approvals.some((x) => x.agent === a.name && x.status === "pending")) return false;
  const voters = alive(c).filter((x) => x.id !== a.id);
  const yes: string[] = [], no: string[] = [];
  for (const v of voters) (propose(v.genes, candles, { hbar: 1, usd: 1 }, news.score * v.genes.newsTrust).action === "buy" ? yes : no).push(v.name);
  const quorum = voters.length === 0 || yes.length * 2 >= voters.length;
  await d.events.record("vote", { agent: a.name, idea: `borrow ${hbarValue.toFixed(2)} HBAR to buy`, yes, no, passed: quorum });
  if (!quorum) return false;

  const capital = +Math.min(hbarValue, c.laws.bigMove * 2).toFixed(4);
  const stake = +Math.max(0.1, capital * 0.02).toFixed(4);
  await d.chain.send(a.id, c.treasury.id, stake, `stake ${a.name}`);
  await d.events.record("stake", { agent: a.name, stake });
  const scheduleId = await d.chain.proposeCapital(a.id, capital, `agent-os ${a.name}: ${reason}`.slice(0, 90));
  const ap: Approval = {
    id: scheduleId, agent: a.name, action: "buy", hbarValue: capital, size: capital, reason,
    yes, no, stake, scheduleId, status: "pending", createdAt: new Date().toISOString(),
  };
  c.approvals.push(ap);
  await d.events.record("approval", { ...ap, agent: a.name, account: a.id });
  return true;
}

/** the owner says yes: the scheduled transfer runs, the stake comes back */
export async function approve(c: Colony, d: LifeDeps, id: string): Promise<Approval> {
  const ap = c.approvals.find((x) => x.id === id && x.status === "pending");
  if (!ap) throw new Error("no such pending approval");
  const a = c.agents.find((x) => x.name === ap.agent)!;
  const tx = await d.chain.approveSchedule(ap.scheduleId!);
  ap.status = "approved";
  ap.decidedAt = new Date().toISOString();
  (a as any).borrowed = ((a as any).borrowed ?? 0) + ap.hbarValue;
  if (!a.died) await d.chain.send(c.treasury.id, a.id, ap.stake, `stake back ${a.name}`);
  await d.events.record("approval", { id, agent: ap.agent, status: "approved", tx, stakeReturned: ap.stake });
  return ap;
}

/** the owner says no: the transfer never runs and the stake stays with the treasury */
export async function deny(c: Colony, d: LifeDeps, id: string): Promise<Approval> {
  const ap = c.approvals.find((x) => x.id === id && x.status === "pending");
  if (!ap) throw new Error("no such pending approval");
  ap.status = "denied";
  ap.decidedAt = new Date().toISOString();
  await d.events.record("approval", { id, agent: ap.agent, status: "denied", stakeKept: ap.stake });
  return ap;
}

/**
 * The referee: values every agent, kills the starving, lets the rich reproduce, and calls in
 * immigrants from the nursery when the colony is too small. Fitness is growth since birth.
 */
export async function referee(c: Colony, d: TickDeps, starving: Set<string>, r: TickReport) {
  for (const a of alive(c)) {
    try {
      const e = await energyOf(d.chain, a, d.venue ?? d.price);
      const net = e.energy - ((a as any).borrowed ?? 0);
      if (a.energy === undefined) a.books.born = net;
      a.energy = +net.toFixed(6);
      a.fitness = +(a.books.born > 0 ? net / a.books.born - 1 : 0).toFixed(6);
    } catch { /* the mirror can lag; value it next tick */ }
  }
  for (const a of alive(c)) {
    const young = c.tick - a.bornTick < c.laws.grace;
    if (!young && (starving.has(a.id) || (a.energy ?? Infinity) < c.laws.dieAt * c.startEnergy)) {
      await death(c, d, a, starving.has(a.id) ? "could not pay rent" : "starved");
      r.died.push(a.name);
    }
  }
  const living = alive(c).sort((x, y) => (y.fitness ?? 0) - (x.fitness ?? 0));
  for (const a of living) {
    if (alive(c).length >= c.laws.maxPop) break;
    if ((a.energy ?? 0) >= c.laws.birthAt * c.startEnergy && c.tick - a.bornTick >= c.laws.grace) {
      const mate = d.rng() < 0.5 ? living.find((x) => x.id !== a.id) : undefined;
      const child = await birth(c, d, { parent: a, mate, reason: `${a.name} had energy ${a.energy?.toFixed(2)}` });
      if (child) r.born.push(child.name);
    }
  }
  while (alive(c).length < c.laws.minPop && c.nursery) {
    const counts: Record<Species, number> = { watcher: 0, reader: 0, swapper: 0 };
    for (const a of alive(c)) counts[a.species]++;
    const species = (Object.keys(counts) as Species[]).sort((x, y) => counts[x] - counts[y])[0];
    const child = await birth(c, d, { genes: c.nursery.champion, species, reason: `immigrant from the nursery (${c.nursery.dna})` });
    if (!child) break;
    r.born.push(child.name);
  }
  if (c.tick % 5 === 0) {
    await d.events.record("books", {
      price: d.price,
      agents: alive(c).map((a) => ({ agent: a.name, account: a.id, energy: a.energy, fitness: a.fitness, rent: +a.books.rentPaid.toFixed(4), thoughts: a.books.thoughts, trades: a.books.trades, sales: a.books.sales, dna: dnaString(a.genes) })),
    });
  }
}

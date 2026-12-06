import { propose, type Position } from "../policy.ts";
import { decide, learnLesson } from "../brain.ts";
import { dnaString, mutate, type Species } from "../genome.ts";
import type { LLM } from "../llm.ts";
import type { Candle } from "../market/prices.ts";
import { alive, type Agent, type Approval, type Colony } from "./state.ts";
import { birth, death, energyOf, fitnessOf, metabolize, type Fitness, type LifeDeps } from "./lifecycle.ts";
import { chargePaper, fillPaper, markPaper, openPaper, paperScore, PAPER_USD, seasonEdge, splitPaper, vitality } from "./paper.ts";
import { DEFAULT_COSTS } from "../nursery.ts";

/** an agent pays for the news only if its genes trust it at least this much */
export const NEWS_TO_BUY = 0.3;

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
  /** testnet: the treasury gives an agent its swap gas back (the paper book charges the real cost) */
  refundGas?: boolean;
  /** decide and fill on the paper book only, no testnet swap: for long evolution studies, which
   * would otherwise burn ~1.75 testnet HBAR of gas per trade (selection reads the paper book anyway) */
  paperOnly?: boolean;
  /** demo pace: the colony keeps one active trader (it acts on a 0.8% move) */
  activeTrader?: boolean;
  /** selection on trading: wealth is the paper book at real prices (`select`, below) */
  selection?: boolean;
  /** market hours a tick covers (a time-lapse step, or the real seconds between ticks) */
  hoursPerTick?: number;
  /** the market's time now, in seconds: the replayed hour in a time-lapse (wall-clock time otherwise),
   * so an agent's planned hold is counted in market hours, as the nursery bred it */
  now?: number;
  /** false in a time-lapse: today's headlines say nothing about a replayed day, so nobody buys them */
  newsLive?: boolean;
  /** pay News Reader for its signal over x402; returns whether the payment settled */
  buySignal?: (buyer: Agent) => Promise<{ paid: boolean; from?: string; tx?: string; price?: number }>;
};

export type TickReport = { tick: number; thought: string[]; traded: string[]; asked: string[]; born: string[]; died: string[] };

/** HBAR kept back so an agent can always pay rent and fees (a swap can cost over 1 HBAR on testnet) */
const RESERVE = 3;

/** one round of colony life */
export async function tick(c: Colony, d: TickDeps): Promise<TickReport> {
  c.tick++;
  const r: TickReport = { tick: c.tick, thought: [], traded: [], asked: [], born: [], died: [] };
  const now = d.now ?? Math.floor(Date.now() / 1000);
  const candles = [...d.candles, { t: now, o: d.price, h: d.price, l: d.price, c: d.price }];
  const starving = new Set<string>();

  await expireApprovals(c, d);
  for (const a of alive(c)) {
    try {
      await live(c, d, a, candles, starving, r);
    } catch (e) {
      // one agent's failure (a lagging mirror, a busy node) never stops the colony's tick
      console.warn(`tick ${c.tick}: ${a.name} skipped:`, (e as Error).message.slice(0, 160));
    }
  }

  await referee(c, d, starving, r);
  return r;
}

/** one agent's turn: forage, pay rent, maybe think, maybe trade */
async function live(c: Colony, d: TickDeps, a: Agent, candles: Candle[], starving: Set<string>, r: TickReport) {
  {
    if (d.price > 0) a.paper ??= openPaper(d.price);
    await forage(c, d, a);
    const thinks = d.rng() < Math.min(1, a.genes.thinkRate / (d.dayTicks ?? 30));
    if (!(await metabolize(c, d, a, thinks ? 1 : 0))) {
      starving.add(a.id);
      return;
    }
    // the book pays what the nursery bred it to pay (one cost model): rent by the market hour and
    // the price of a thought, as shares of what it opened with
    if (d.selection && a.paper && d.price > 0) {
      chargePaper(a.paper, a.paper.startUsd * (DEFAULT_COSTS.rentPerHour * (d.hoursPerTick ?? 1) + (thinks ? DEFAULT_COSTS.thinkCost : 0)), d.price);
    }
    if (!thinks) return;
    r.thought.push(a.name);

    let news = d.news;
    if (d.newsLive === false) {
      news = { score: 0, why: "no news in a time-lapse: today's headlines say nothing about a replayed day" };
    } else if (d.buySignal && a.species !== "reader") {
      if (a.genes.newsTrust < NEWS_TO_BUY) {
        news = { score: 0, why: "its genes do not trust the news, so it did not pay for it" };
      } else {
        const s: { paid: boolean; price?: number } = await d.buySignal(a).catch(() => ({ paid: false }));
        if (!s.paid) news = { score: 0, why: "did not buy the news this time" };
        // the book pays what the news really costs: its HBAR at the real price
        else if (d.selection && a.paper && d.price > 0) chargePaper(a.paper, (s.price ?? 0.05) * d.price, d.price);
      }
    }

    const chainB = await d.chain.balances(a.id);
    // paper only: the agent trades its paper book, so that is the position its genes see
    const paperOnly = !!d.paperOnly && !!a.paper && d.price > 0;
    const b = paperOnly ? { hbar: a.paper!.hbar, usdc: a.paper!.usd } : chainB;
    const pos: Position = { hbar: b.hbar, usd: b.usdc, entryPrice: a.entryPrice, entryAt: a.entryAt };
    const proposal = propose(a.genes, candles, pos, news.score);
    const dec = await decide(d.llm, {
      name: a.name, species: a.species, genes: a.genes, proposal, news, position: pos, price: d.price,
      antibodies: c.antibodies.slice(-5).map((x) => x.text),
      books: a.energy !== undefined ? { energy: a.energy, start: a.books.born, earned: a.books.sales, spent: a.books.rentPaid + a.books.thinkPaid } : undefined,
    });
    a.last = { action: dec.action, reason: dec.reason, by: dec.by, at: new Date().toISOString() };
    await d.events.record("decision", { agent: a.name, action: dec.action, size: +dec.size.toFixed(3), confidence: +dec.confidence.toFixed(2), reason: dec.reason, by: dec.by, genes: proposal.action, news: news.score });
    if (dec.action === "hold") return;

    if (dec.action === "buy") {
      const usdc = b.usdc * dec.size;
      // the big-move guardrail is measured on the on-chain account either way
      const hbarValue = (chainB.usdc * dec.size) / (d.venue ?? d.price);
      // it guards real money: a paper-only trade moves none, and measured on the on-chain account it
      // would stop founders (who hold testnet USDC) buying while children (who hold none) could
      const big = !paperOnly && (dec.escalate || hbarValue > c.laws.bigMove * (1 - 0.5 * a.genes.caution));
      if (big) {
        if (await askForCapital(c, d, a, dec.reason, hbarValue, candles, news)) r.asked.push(a.name);
        return;
      }
      const res = paperOnly ? onPaper(d, a, "USDC", dec.size) : await d.chain.swap(a.id, "USDC", usdc);
      await recordTrade(c, d, a, "USDC", usdc, res, res.ok ? (paperOnly ? (res as any).paper : paperFill(d, a, "USDC", dec.size, res.fee)) : undefined);
      if (res.ok) {
        await gasBack(c, d, a, res.fee);
        const got = res.out;
        a.entryPrice = a.entryPrice && b.hbar > RESERVE ? (a.entryPrice * (b.hbar - RESERVE) + d.price * got) / (b.hbar - RESERVE + got) : d.price;
        a.entryAt ??= candles.at(-1)!.t;
        r.traded.push(a.name);
      }
    } else {
      // selling (de-risking) is never blocked; it keeps a reserve for rent
      const hbar = paperOnly ? b.hbar * dec.size : Math.min(b.hbar - RESERVE, b.hbar * dec.size);
      if (hbar <= 0.1) return;
      const res = paperOnly ? onPaper(d, a, "HBAR", hbar / b.hbar) : await d.chain.swap(a.id, "HBAR", hbar);
      await recordTrade(c, d, a, "HBAR", hbar, res, res.ok ? (paperOnly ? (res as any).paper : paperFill(d, a, "HBAR", hbar / b.hbar, res.fee)) : undefined);
      if (res.ok) {
        await gasBack(c, d, a, res.fee);
        r.traded.push(a.name);
        if (a.entryPrice) {
          const pnl = (d.price / a.entryPrice - 1) * 100;
          if (pnl < -c.laws.scar) await scar(c, d, a, dec.reason, -pnl, news);
        }
        if ((b.hbar - hbar) <= RESERVE * 1.5) { a.entryPrice = undefined; a.entryAt = undefined; }
      }
    }
  }
}

/** requests the owner never answered run out with their schedule (24 h); the stake goes back. A
 * request from an agent that has died lapses with it (its stake stays with the treasury, where its
 * estate went), so the owner is never asked to fund the dead */
async function expireApprovals(c: Colony, d: TickDeps) {
  for (const ap of c.approvals.filter((x) => x.status === "pending")) {
    const dead = !!c.agents.find((x) => x.name === ap.agent)?.died;
    if (!dead && Date.now() - Date.parse(ap.createdAt) < 24 * 3600_000) continue;
    ap.status = "expired";
    ap.decidedAt = new Date().toISOString();
    await refundStake(c, d, ap);
    await d.events.record("approval", { id: ap.id, agent: ap.agent, status: "expired", why: dead ? "its agent died" : "unanswered for 24 hours", stakeReturned: dead ? 0 : ap.stake });
  }
}

async function refundStake(c: Colony, d: LifeDeps, ap: Approval) {
  const a = c.agents.find((x) => x.name === ap.agent);
  if (a && !a.died && ap.stake > 0) await d.chain.send(c.treasury.id, a.id, ap.stake, `stake back ${a.name}`).catch(() => {});
}

/**
 * Rent is paid in HBAR. An agent that has moved into USDC and is running low on HBAR converts a
 * little back first, like an animal eating from its fat reserves.
 */
async function forage(c: Colony, d: TickDeps, a: Agent) {
  const b = await d.chain.balances(a.id).catch(() => null);
  if (!b || b.hbar >= RESERVE || b.usdc <= 0) return;
  const venue = d.venue ?? d.price;
  const hbar = +Math.min(RESERVE * 2 - b.hbar, b.usdc / venue).toFixed(6);
  if (hbar < 0.2) return;
  const usdc = +(hbar * venue).toFixed(6);
  // the colony bank (treasury pays the fee) at the venue's price: works even with no HBAR for fees
  const res = await d.chain.bankSwap(a.id, usdc, hbar);
  await recordTrade(c, d, a, "USDC", usdc, { ...res, via: "colony bank" } as any);
}

async function recordTrade(c: Colony, d: TickDeps, a: Agent, from: "HBAR" | "USDC", amount: number, res: { ok: boolean; out: number; tx?: string; fee?: number; error?: string }, paper?: object) {
  a.books.trades += res.ok ? 1 : 0;
  if (res.ok) a.lastTradeTick = c.tick;
  a.books.tradeFees += res.fee ?? 0;
  await d.events.record("trade", { agent: a.name, account: a.id, from, to: from === "HBAR" ? "USDC" : "HBAR", amount: +amount.toFixed(6), out: +res.out.toFixed(6), ok: res.ok, tx: res.tx, fee: res.fee, error: res.error, price: d.price, via: (res as any).via ?? "SaucerSwap", paper });
}

/** the same trade on the agent's paper book, at the real price its decision saw (colony/paper.ts) */
function paperFill(d: TickDeps, a: Agent, from: "HBAR" | "USDC", fraction: number, gasHbar = 0) {
  if (!a.paper || !(d.price > 0)) return undefined;
  const f = fillPaper(a.paper, from, fraction, d.price, gasHbar);
  return { in: +f.spent.toFixed(4), out: +f.got.toFixed(4), gas: +f.gas.toFixed(4), ...paperScore(a.paper, d.price) };
}

/** a paper-only trade: the fill on the book, priced with a real swap's gas (~1.2 HBAR); no refund owed */
function onPaper(d: TickDeps, a: Agent, from: "HBAR" | "USDC", fraction: number) {
  const paper = paperFill(d, a, from, fraction, PAPER_GAS_HBAR);
  return { ok: !!paper, out: paper?.out ?? 0, fee: 0, via: "paper only", paper } as any;
}

/** a SaucerSwap swap's gas on Hedera, in HBAR (the median of the colony's real testnet swaps) */
const PAPER_GAS_HBAR = 1.2;

/** testnet: the treasury gives the swap's gas back, so a 20-HBAR testnet agent doesn't starve on gas a $1,000 one would not notice */
async function gasBack(c: Colony, d: TickDeps, a: Agent, fee?: number) {
  if (!d.refundGas || !fee || fee <= 0) return;
  // a real testnet swap costs ~1.75 HBAR of gas: in a busy market the refunds would empty the
  // treasury and leave no body for a child. Births come first: the treasury pays gas back only above
  // a reserve, and owes the rest, paid with the agent's next refund once rent and deaths refill it
  const owed = ((a as any).gasOwed ?? 0) + fee;
  const room = await d.chain.balances(c.treasury.id).then((b) => b.hbar - c.startEnergy * GAS_RESERVE).catch(() => 0);
  const pay = Math.min(owed, Math.max(0, room));
  (a as any).gasOwed = +(owed - pay).toFixed(8);
  if (pay <= 0) return;
  await d.chain.send(c.treasury.id, a.id, +pay.toFixed(8), `gas back ${a.name}`).catch(() => { (a as any).gasOwed = owed; });
}

/** founders' endowments the treasury keeps for newborns' bodies before it pays any gas back */
const GAS_RESERVE = 1.5;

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
  let stake = +Math.max(0.1, capital * 0.02).toFixed(4);
  // the schedule first: if it cannot be created, no stake is taken
  let scheduleId: string;
  try {
    scheduleId = await d.chain.proposeCapital(a.id, capital, `agent-os ${a.name}: ${reason}`.slice(0, 90));
  } catch (e) {
    console.warn(`${a.name}: could not schedule the capital request:`, (e as Error).message.slice(0, 120));
    return false;
  }
  try {
    await d.chain.send(a.id, c.treasury.id, stake, `stake ${a.name}`);
    await d.events.record("stake", { agent: a.name, stake });
  } catch {
    stake = 0;
  }
  const ap: Approval = {
    id: scheduleId, agent: a.name, action: "buy", hbarValue: capital, size: capital, reason,
    yes, no, stake, scheduleId, status: "pending", createdAt: new Date().toISOString(),
  };
  c.approvals.push(ap);
  await d.events.record("approval", { ...ap, agent: a.name, account: a.id });
  return true;
}

/**
 * The owner says yes: the scheduled transfer runs, the stake comes back. The loan is booked only
 * if the transfer itself succeeded; an expired schedule is marked expired.
 */
export async function approve(c: Colony, d: LifeDeps, id: string): Promise<Approval> {
  const ap = c.approvals.find((x) => x.id === id && x.status === "pending");
  if (!ap) throw new Error("no such pending approval");
  const a = c.agents.find((x) => x.name === ap.agent)!;
  const st = await d.chain.scheduleStatus(ap.scheduleId!).catch(() => "pending" as const);
  if (st === "expired" || st === "deleted") {
    ap.status = "expired";
    ap.decidedAt = new Date().toISOString();
    await refundStake(c, d, ap);
    await d.events.record("approval", { id, agent: ap.agent, status: "expired", stakeReturned: ap.stake });
    throw new Error("no such pending approval (it expired)");
  }
  const res = await d.chain.approveSchedule(ap.scheduleId!);
  ap.decidedAt = new Date().toISOString();
  await refundStake(c, d, ap);
  if (!res.ok) {
    ap.status = "failed";
    await d.events.record("approval", { id, agent: ap.agent, status: "failed", tx: res.tx, error: res.status, stakeReturned: ap.stake });
    return ap;
  }
  ap.status = "approved";
  (a as any).borrowed = ((a as any).borrowed ?? 0) + ap.hbarValue;
  await d.events.record("approval", { id, agent: ap.agent, status: "approved", tx: res.tx, stakeReturned: ap.stake });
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
  if (d.selection && d.price > 0) {
    await select(c, d, starving, r);
  } else {
    for (const a of alive(c)) {
      const young = c.tick - a.bornTick < c.laws.grace;
      if (!young && (starving.has(a.id) || (a.energy ?? Infinity) < c.laws.dieAt * c.startEnergy)) {
        if (await death(c, d, a, starving.has(a.id) ? "could not pay rent" : "starved")) r.died.push(a.name);
      }
    }
  }
  const living = alive(c).sort((x, y) => (y.fitness ?? 0) - (x.fitness ?? 0));
  for (const a of living) {
    if (d.selection) break; // under selection, births come from wealth and seasons (select)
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
    // under selection the nursery sends variations on its champion (half the genes moved), so the
    // colony compares strategies rather than copies of one; birth() mutates once more as usual
    const genes = d.selection ? mutate(c.nursery.champion, 0.5, d.rng) : c.nursery.champion;
    const child = await birth(c, d, { genes, species, reason: `immigrant from the nursery (${c.nursery.dna})` }).catch(bornFailed);
    if (!child) break;
    if (d.selection && d.price > 0) child.paper = openPaper(d.price);
    r.born.push(child.name);
  }
  // demo pace: one agent that trades often (it acts on a 0.8% move and thinks often), so trades
  // happen within minutes; the rest keep the nursery's patient genes
  if (d.activeTrader && c.nursery && alive(c).length < c.laws.maxPop && !alive(c).some((a) => a.genes.trigger <= 1)) {
    const g = c.nursery.champion;
    const genes = { ...g, trigger: 0.8, size: Math.max(g.size, 0.3), thinkRate: Math.max(g.thinkRate, 10) };
    const child = await birth(c, d, { genes, species: "swapper", reason: "an active trader from the nursery (demo pace)" }).catch(bornFailed);
    if (child && d.selection && d.price > 0) child.paper = openPaper(d.price);
    if (child) r.born.push(child.name);
  }
  if (c.tick % 5 === 0) {
    await d.events.record("books", {
      price: d.price,
      agents: alive(c).map((a) => ({ agent: a.name, account: a.id, energy: a.energy, fitness: a.fitness, wealth: a.wealth, edge: a.edge, rent: +a.books.rentPaid.toFixed(4), thoughts: a.books.thoughts, trades: a.books.trades, sales: a.books.sales, dna: dnaString(a.genes), paper: a.paper && d.price > 0 ? paperScore(a.paper, d.price) : undefined })),
    });
  }
}

/** HBAR (at the on-chain scale, against the starting endowment) in the paper book's dollars */
export function toUsd(c: Colony, hbar: number) {
  return (hbar / c.startEnergy) * PAPER_USD;
}

/**
 * Selection on trading. Wealth is the
 * paper book at the real price. Broke (below `dieAt` of its opening) or outcompeted (more than
 * `dieEdge` behind just holding, after its grace): it dies. Grown to `birthAt` ahead of holding, or
 * the season's best trader: it has a child, which takes half of its book.
 *
 * A season is judged on that season's trading alone (`seasonEdge`), so a lead banked once and sat on
 * does not keep winning; a parent has at most one child a season, and only from a book big enough
 * to split; and when a full colony has to make room, the cull takes the season's worst trader among
 * those who have had a whole season to prove themselves (patience is not a fault).
 */
async function select(c: Colony, d: TickDeps, starving: Set<string>, r: TickReport) {
  // the rules switch on: every book reopens at today's price, so the race starts fair
  if (!c.selection) {
    for (const a of alive(c)) {
      a.paper = openPaper(d.price);
      a.seasonMark = markPaper(a.paper, d.price);
    }
    c.selection = { since: c.tick };
    await d.events.record("season", { status: "begins", tick: c.tick, price: d.price, agents: alive(c).map((a) => a.name), why: "every book reopens at the same price" });
  }
  for (const a of alive(c)) {
    a.paper ??= openPaper(d.price);
    a.seasonMark ??= markPaper(a.paper, d.price);
    const v = vitality(a.paper, d.price, c.laws);
    a.wealth = +v.wealth.toFixed(2);
    a.edge = +v.edge.toFixed(6);
    a.seasonEdge = +seasonEdge(a.paper, a.seasonMark, d.price).toFixed(6);
    a.health = +v.health.toFixed(4);
    a.fitness = +(v.growth - 1).toFixed(6);
  }
  for (const a of alive(c)) {
    const v = vitality(a.paper!, d.price, c.laws);
    const young = c.tick - a.bornTick < c.laws.grace;
    const cause = starving.has(a.id) ? "could not pay rent"
      : young ? null
      : v.growth < c.laws.dieAt ? `went broke (${pct(v.growth - 1)})`
      : v.edge < -c.laws.dieEdge ? `outcompeted (${pct(v.edge)} vs holding)`
      : null;
    // an agent that cannot pay its rent has nothing left to live on: that is what v2's starve line reads
    if (cause && await death(c, d, a, cause, starving.has(a.id) ? { report: { energy: 0 } } : {})) r.died.push(a.name);
  }
  const season = Math.max(1, c.laws.season);
  const breed = async (a: Agent, reason: string, mate?: Agent, report?: Partial<Fitness>) => {
    if (alive(c).length >= c.laws.maxPop || c.tick - a.bornTick < c.laws.grace || !a.paper) return;
    if (c.tick - ((a as any).lastBirthTick ?? -Infinity) < season) return; // one child a season
    if (paperScore(a.paper, d.price).usd < MIN_SPLIT * PAPER_USD) return; // too small to split into two livings
    const child = await birth(c, d, { parent: a, mate, reason, bodyFromTreasury: true, report }).catch(bornFailed);
    if (!child) return;
    child.paper = splitPaper(a.paper, d.price);
    child.seasonMark = markPaper(child.paper, d.price);
    // the child holds half of its parent's position, so it takes the position's entry too: without
    // it, its stop loss, take profit and planned hold never apply to what it inherited
    child.entryPrice = a.entryPrice;
    child.entryAt = a.entryAt;
    // the parent's book halved, benchmark and all: halve where its season began too
    if (a.seasonMark) a.seasonMark = { traded: a.seasonMark.traded / 2, hold: a.seasonMark.hold / 2 };
    r.born.push(child.name);
  };
  // growing is not enough (in a rally every book grows): a child needs a lead over holding too
  for (const a of alive(c).filter((x) => x.paper && vitality(x.paper, d.price, c.laws).growth >= c.laws.birthAt && (x.edge ?? 0) >= SEASON_WIN)) {
    await breed(a, `${a.name} grew its book to $${a.wealth?.toFixed(0)}`);
  }
  // the season: the agent furthest ahead of holding this season has a child
  if (c.laws.season > 0 && c.tick - (c.selection.seasonEnded ?? c.selection.since) >= c.laws.season) {
    c.selection.seasonEnded = c.tick;
    // rounded, so float dust from charging rent and adding it back cannot break a tie
    const scored = alive(c).filter((a) => a.paper).map((a) => ({ a, s: +seasonEdge(a.paper!, a.seasonMark ?? markPaper(a.paper!, d.price), d.price).toFixed(6) }));
    const ranked = [...scored].sort((x, y) => y.s - x.s);
    const best = ranked[0];
    const won = best && best.s >= SEASON_WIN;
    await d.events.record("season", {
      status: "ends", tick: c.tick, winner: won ? best.a.name : undefined, edge: best?.s,
      ranking: ranked.map(({ a, s }) => ({ agent: a.name, season: +s.toFixed(6), edge: a.edge, wealth: a.wealth, trades: a.paper?.trades })),
    });
    if (won) {
      // a full colony makes room the way evolution does, among those who have had a whole season
      // to show what they can do: the season's worst trader goes; level, the lower lead since birth,
      // then fewer trades, then the older. Patience is not a fault: an agent waiting for its move
      // only matches its lazy twin, and the study (scripts/study.ts) showed that culling the idle
      // first killed the nursery's patient strategies just before the moves they were bred for
      if (alive(c).length >= c.laws.maxPop) {
        const worst = scored
          .filter(({ a }) => a !== best.a && c.tick - a.bornTick >= Math.max(c.laws.grace, season))
          .sort((x, y) => x.s - y.s || (x.a.edge ?? 0) - (y.a.edge ?? 0) || (x.a.paper?.trades ?? 0) - (y.a.paper?.trades ?? 0) || x.a.bornTick - y.a.bornTick)[0];
        const why = `outcompeted: last of the season (${pct(worst?.s ?? 0)} this season, ${worst?.a.paper?.trades ?? 0} trades)`;
        // v2 reads "the worst" from the reported numbers, so this season's leads are reported for all
        const peers = scored.filter(({ a }) => a !== worst?.a && a.v2).map(({ a, s }) => ({ name: a.name, n: fitnessOf(a, { edge: s }) }));
        if (worst && await death(c, d, worst.a, why, { report: { edge: worst.s }, peers })) r.died.push(worst.a.name);
      }
      // a child is only as good as its parents on average, so breed from skill, not luck: the winner
      // must be ahead of holding over its whole life too, and its genes mix with the season's
      // runner-up when that one also beat holding this season
      if ((best.a.edge ?? 0) > 0) {
        const runner = ranked.find((x) => x.a !== best.a && x.s > 0)?.a;
        await breed(best.a, `${best.a.name} won the season, ${pct(best.s)} over holding this season${runner ? `; crossed with ${runner.name}, the runner-up` : ""}`, runner, { edge: best.s });
      }
    }
    // a season nobody won passes without a birth or a death. (Newcomers used to join, a variation on
    // the season's best trader, making room by culling an agent idle three seasons: across 24
    // replayed windows they cost the colony about 3.7 points against holding, by killing patient
    // strategies before their move and adding weaker quick ones. scripts/study.ts)
    // a new season: every book's starting point is where it stands now
    for (const a of alive(c)) if (a.paper) a.seasonMark = markPaper(a.paper, d.price);
  }
}

/** a parent's book must be worth at least this share of a founder's to split into two livings */
const MIN_SPLIT = 0.5;

/** the lead over just holding a season's best needs to have a child */
const SEASON_WIN = 0.01;

const pct = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;

/** a birth that could not happen this tick (an empty treasury, a busy node): logged, tried again later */
function bornFailed(e: unknown) {
  console.warn("a birth failed:", (e as Error).message?.slice(0, 160));
  return null;
}

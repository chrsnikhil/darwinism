/**
 * Does selection pay? An offline study of the colony's real selection loop (`tick()`, paper books
 * at real prices, the in-memory chain), replayed over many windows of the cached 90 days of hourly
 * HBAR history, so one race's luck can't decide the answer. Costs no HBAR.
 *
 * Each run founds a colony the way a fresh race does (the nursery's three, plus a quicker variation
 * of each) and runs it beside a twin with the same founders and no births or deaths. The difference
 * between them is what selection itself adds, over the strategies the race started with.
 *
 * The nursery is bred only on the 30 days before each window (out of sample): the founders never see
 * the prices they are judged on. `--insample` breeds it on all 90 days instead, as the live races'
 * nursery is, to measure how much that flatters them.
 *
 *   npx tsx scripts/study.ts [--hours 300] [--seeds 3] [--every 120] [--insample] [--json out.json]
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fakeChain } from "../test/fake-chain.ts";
import { Events } from "../src/events.ts";
import { newColony, alive, type Agent, type Colony } from "../src/colony/state.ts";
import { birth, death } from "../src/colony/lifecycle.ts";
import { openPaper, markPaper } from "../src/colony/paper.ts";
import { tick as tickNow, type TickDeps } from "../src/colony/tick.ts";
import { evolve, diverseFounders } from "../src/nursery.ts";
import { mutate, type Genes } from "../src/genome.ts";
import { rng } from "../src/rng.ts";
import type { Species } from "../src/genome.ts";
import type { Candle } from "../src/market/prices.ts";
import { ROOT } from "../src/config.ts";

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const HOURS = Number(arg("hours", "300")), SEEDS = Number(arg("seeds", "3")), EVERY = Number(arg("every", "120"));
const STEP = 2; // market hours a tick, as the races replay
const INSAMPLE = process.argv.includes("--insample");
// --rebreed 84: every 84 ticks the nursery re-breeds on the latest 30 days and its champion joins the
// selection colony (the worst over its life makes room when full); --rebreed-frozen does it to the twin too
const REBREED = Number(arg("rebreed", "0"));
const REBREED_FROZEN = process.argv.includes("--rebreed-frozen");
// --tick path/to/tick.ts: run an older copy of the selection code (to measure what a change did)
const tick: typeof tickNow = process.argv.includes("--tick") ? (await import(pathToFileURL(path.resolve(arg("tick", ""))).href)).tick : tickNow;
const QUIET = { warn: console.warn };
console.warn = () => {}; // births failing on a full colony etc. are expected noise here

// race 7's laws (the live colony's, rent as voted down on Sepolia)
const BASE = { rent: 0.009, thinkFee: 0.01, birthAt: 1.06, dieAt: 0.85, dieEdge: 0.06, season: 12, bigMove: 3, maxPop: 8, minPop: 3, mutation: 0.15, scar: 3, mandate: 5, grace: 8 };
// --laws '{"dieEdge":0.1}': try other laws on the selection colony (the twin keeps the base ones)
const LAWS = { ...BASE, ...JSON.parse(arg("laws", "{}")) };
// the twin: the same agents, nobody born, nobody dies
const FROZEN = { ...BASE, birthAt: 1e9, dieAt: -1, dieEdge: 1e9, season: 0, minPop: 0 };

// a frozen snapshot of the 90 days (data/study-history.json, copied from the engine's hourly cache),
// so the study gives the same numbers whenever it runs; --history picks another file
const historyFile = arg("history", path.join(ROOT, "data", "study-history.json"));
const candles: Candle[] = JSON.parse(fs.readFileSync(historyFile, "utf8")).candles;
QUIET.warn(`history: ${path.basename(historyFile)}, ${new Date(candles[0].t * 1000).toISOString().slice(0, 13)} to ${new Date(candles.at(-1)!.t * 1000).toISOString().slice(0, 13)} UTC`);

type Book = { traded: number; hold: number; usd: number; line: number };
/** each book's share of the money's original "just holding" benchmark, carried through births: a
 * child carved from its parent's book takes half of the parent's share, so the colony's benchmark is
 * what the money put in would be worth just held (a child's own fresh 50/50 twin, fair for judging
 * the child, would erase the lead its parent banked on that half) */
type Line = { hh: number; hu: number };
type Run = {
  start: string; hbar: number; seed: number;
  colony: number; frozen: number; gain: number; made: number; frozenMade: number;
  money: number; frozenMoney: number; moneyGain: number;
  births: number; deaths: number; maxGen: number;
  childVsParent: number[]; childVsFounders: number[];
  persist: [number, number][]; repeats: number; winners: number;
  fromBirth: number[];
  byKind: Record<string, { n: number; traded: number; line: number }>;
};

const lines = new WeakMap<Agent, Line>();
function trackLines(c: Colony) {
  for (const a of alive(c)) {
    if (lines.has(a) || !a.paper) continue;
    const parent = c.agents.find((x) => x.name === a.parents[0]);
    const pl = parent && lines.get(parent);
    if (a.paper.startUsd < 999 && pl) {
      pl.hh /= 2; pl.hu /= 2;
      lines.set(a, { hh: pl.hh, hu: pl.hu });
    } else lines.set(a, { hh: a.paper.holdHbar, hu: a.paper.holdUsd });
  }
}

function book(a: Agent, price: number): Book | null {
  const p = a.paper;
  if (!p) return null;
  const usd = p.hbar * price + p.usd;
  const l = lines.get(a)!;
  return { traded: usd + (p.costUsd ?? 0) - (p.incomeUsd ?? 0), hold: p.holdHbar * price + p.holdUsd, usd, line: l ? l.hh * price + l.hu : 0 };
}

async function colony(laws: typeof LAWS, founders: Genes[], seed: number, win: Candle[], copyFrom?: Colony) {
  const chain = fakeChain({ usdcPerHbar: win[48].c, treasuryHbar: 100_000 });
  const events = new Events(chain, "0.0.900");
  const c = newColony({ name: "study", network: "fake", treasury: { id: "0.0.1", evm: "0x1" }, topics: { colony: "0.0.900", immune: "0.0.901" }, startEnergy: 20, laws });
  const d: TickDeps = {
    chain, events, rng: rng(seed), llm: null, candles: win.slice(0, 48), price: win[47].c, venue: win[47].c,
    news: { score: 0, why: "" }, dayTicks: Math.round(24 / STEP), hoursPerTick: STEP, newsLive: false,
    paperOnly: true, selection: true, refundGas: false,
  };
  const kinds: Species[] = ["reader", "watcher", "swapper"];
  for (let i = 0; i < founders.length; i++) {
    const a = await birth(c, d, { genes: founders[i], species: kinds[i % 3], reason: "founder" });
    // the twin's founders are the selection colony's, gene for gene (birth mutates)
    if (a && copyFrom) a.genes = { ...copyFrom.agents[i].genes };
  }
  const seasons: { ranking: { agent: string; season: number }[] }[] = [];
  const kind = new Map<string, string>();
  events.on("event", (e: any) => {
    if (e.kind === "season" && e.status === "ends") seasons.push({ ranking: e.ranking ?? [] });
    if (e.kind === "birth") {
      const r = String(e.reason ?? "");
      kind.set(e.agent, /^founder/.test(r) ? "founder" : /won the season/.test(r) ? "season child" : /grew its book/.test(r) ? "growth child" : /newcomer/.test(r) ? "newcomer" : /immigrant/.test(r) ? "immigrant" : "other");
    }
  });
  return { c, d, chain, seasons, kind };
}

async function run(startIdx: number, seed: number): Promise<Run> {
  const win = candles.slice(startIdx - 48, startIdx + HOURS);
  const nurseryData = INSAMPLE ? candles : candles.slice(Math.max(0, startIdx - 720), startIdx);
  const n = evolve({ candles: nurseryData, gens: 30, pop: 64, seed });
  const base = diverseFounders(n.best, n.top);
  const r0 = rng(seed + 1000);
  const founders = [...base, ...base.map((g) => ({ ...mutate(g, 0.3, r0), trigger: Math.max(0.6, g.trigger * 0.5) }))].slice(0, 6);

  const sel = await colony(LAWS, founders, seed, win);
  sel.c.nursery = { ranAt: "", champion: n.best, dna: "study", unseenFitness: n.bestVal, curve: [] } as any;
  const frz = await colony(FROZEN as any, founders, seed, win, sel.c);

  const last = new Map<Colony, Map<string, Book>>([[sel.c, new Map()], [frz.c, new Map()]]);
  // each agent's opening book when first seen: $1,000 for founders and newcomers, carved from a parent's for a child
  const opened = new Map<Colony, Map<string, number>>([[sel.c, new Map()], [frz.c, new Map()]]);
  // child vs its own parent from the child's birth: the lead each gained over the same ticks, compounded
  const shared = new Map<string, number>();
  let prevLead = new Map<string, number>();
  for (let i = 48; i < win.length; i += STEP) {
    for (const x of [sel, frz]) {
      x.d.candles = win.slice(i - 48, i);
      x.d.price = x.d.venue = win[i - 1].c;
      x.d.now = win[i - 1].t;
      x.chain.setRate(x.d.price);
      await tick(x.c, x.d);
      if (REBREED && (x === sel || REBREED_FROZEN) && x.c.tick > 1 && (i - 48) % (REBREED * STEP) === 0) {
        const cur = startIdx - 48 + i; // candles[cur - 1] is now: breed on the 30 days before it
        const fresh = evolve({ candles: candles.slice(Math.max(0, cur - 720), cur), gens: 30, pop: 64, seed: seed * 1000 + i });
        if (alive(x.c).length >= x.c.laws.maxPop) {
          const out = alive(x.c).filter((a) => x.c.tick - a.bornTick >= 12).sort((p, q) => (p.edge ?? 0) - (q.edge ?? 0))[0];
          if (out) await death(x.c, x.d, out, "made room for the nursery's new champion");
        }
        const kid = await birth(x.c, x.d, { genes: fresh.best, species: "watcher", reason: "immigrant: the nursery's new champion, bred on the latest 30 days" });
        if (kid) { kid.genes = fresh.best; kid.paper = openPaper(x.d.price); kid.seasonMark = markPaper(kid.paper, x.d.price); }
      }
      trackLines(x.c);
      if (x === sel) {
        const lead = new Map(alive(x.c).filter((a) => a.paper).map((a) => { const b = book(a, x.d.price)!; return [a.name, Math.log(b.traded / b.hold)] as [string, number]; }));
        for (const a of alive(x.c)) {
          const p = a.parents[0];
          if (p && lead.has(a.name) && prevLead.has(a.name) && lead.has(p) && prevLead.has(p))
            shared.set(`${a.name}<${p}`, (shared.get(`${a.name}<${p}`) ?? 0) + (lead.get(a.name)! - prevLead.get(a.name)!) - (lead.get(p)! - prevLead.get(p)!));
        }
        prevLead = lead;
      }
      for (const a of alive(x.c)) {
        const b = book(a, x.d.price);
        if (!b) continue;
        last.get(x.c)!.set(a.name, b);
        if (!opened.get(x.c)!.has(a.name)) opened.get(x.c)!.set(a.name, a.paper!.startUsd);
      }
    }
  }
  const sum = (m: Map<string, Book>) => {
    let t = 0, h = 0, u = 0, l = 0;
    for (const b of m.values()) { t += b.traded; h += b.hold; u += b.usd; l += b.line; }
    return { lead: h ? t / h - 1 : 0, usd: u, money: l ? t / l - 1 : 0 };
  };
  const s = sum(last.get(sel.c)!), f = sum(last.get(frz.c)!);
  // money put in: each founder's $1,000, and each newcomer's fresh book (a child's is carved from its parent's)
  const putIn = (c: Colony) => [...opened.get(c)!.values()].filter((v) => v >= 999).length * 1000;
  const parentOf = new Map(sel.c.agents.map((a) => [a.name, a.parents[0]]));
  const founderNames = new Set(sel.c.agents.filter((a) => !a.parents.length).map((a) => a.name));
  const childVsParent: number[] = [], childVsFounders: number[] = [];
  // does a season's result predict the next one? pairs (this season, next season) for the same agent
  const persist: [number, number][] = [];
  let repeats = 0, winners = 0;
  for (let k = 0; k + 1 < sel.seasons.length; k++) {
    const now = sel.seasons[k].ranking, next = new Map(sel.seasons[k + 1].ranking.map((x) => [x.agent, x.season]));
    for (const x of now) if (next.has(x.agent)) persist.push([x.season, next.get(x.agent)!]);
    const w = now[0];
    if (w && next.has(w.agent)) {
      winners++;
      const sorted = [...next.values()].sort((a, b) => b - a);
      if (next.get(w.agent)! >= sorted[Math.floor((sorted.length - 1) / 2)]) repeats++;
    }
  }
  for (const { ranking } of sel.seasons) {
    const by = new Map(ranking.map((x) => [x.agent, x.season]));
    const fs_ = ranking.filter((x) => founderNames.has(x.agent)).map((x) => x.season);
    const fMean = fs_.length ? fs_.reduce((a, b) => a + b, 0) / fs_.length : undefined;
    for (const x of ranking) {
      const p = parentOf.get(x.agent);
      if (p && by.has(p)) childVsParent.push(x.season - by.get(p)!);
      if (p && fMean !== undefined) childVsFounders.push(x.season - fMean);
    }
  }
  return {
    start: new Date(win[48].t * 1000).toISOString().slice(0, 10), hbar: win.at(-1)!.c / win[48].c - 1, seed,
    colony: s.lead, frozen: f.lead, gain: s.lead - f.lead, money: s.money, frozenMoney: f.money, moneyGain: s.money - f.money, made: s.usd - putIn(sel.c), frozenMade: f.usd - putIn(frz.c),
    births: sel.c.agents.length - founders.length, deaths: sel.c.agents.filter((a) => a.died).length,
    maxGen: Math.max(...sel.c.agents.map((a) => a.gen)), childVsParent, childVsFounders, persist, repeats, winners,
    fromBirth: [...shared.values()].map((v) => Math.exp(v) - 1),
    byKind: (() => {
      const o: Record<string, { n: number; traded: number; line: number }> = {};
      for (const [name, b] of last.get(sel.c)!) {
        const k = sel.kind.get(name) ?? "other";
        o[k] ??= { n: 0, traded: 0, line: 0 };
        o[k].n++; o[k].traded += b.traded; o[k].line += b.line;
      }
      return o;
    })(),
  };
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (x: number) => `${x >= 0 ? "+" : ""}${(100 * x).toFixed(2)}%`;
const runs: Run[] = [];
// out of sample: 30 days of nursery history before the first window (--first 720 keeps an in-sample run on the same windows)
const first = Number(arg("first", INSAMPLE ? "48" : "720"));
for (let s = Math.max(first, 48); s + HOURS <= candles.length; s += EVERY) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const r = await run(s, seed);
    runs.push(r);
    QUIET.warn(`${r.start} seed ${seed}: HBAR ${pct(r.hbar)}, colony ${pct(r.colony)}, frozen twin ${pct(r.frozen)}, selection adds ${pct(r.gain)}; born ${r.births}, died ${r.deaths}, gen ${r.maxGen}; child vs parent ${pct(mean(r.childVsParent))} (${r.childVsParent.length})`);
  }
}
const cvp = runs.flatMap((r) => r.childVsParent);
const summary = {
  windows: runs.length, hours: HOURS, nursery: INSAMPLE ? "in sample (all 90 days)" : "out of sample (30 days before each window)",
  colony: mean(runs.map((r) => r.colony)), frozen: mean(runs.map((r) => r.frozen)), gain: mean(runs.map((r) => r.gain)),
  gainPositive: runs.filter((r) => r.gain > 0).length, colonyPositive: runs.filter((r) => r.colony > 0).length,
  childVsParent: mean(cvp), childAhead: cvp.filter((x) => x > 0).length, pairings: cvp.length,
  fromBirth: mean(runs.flatMap((r) => r.fromBirth)), fromBirthAhead: runs.flatMap((r) => r.fromBirth).filter((x) => x > 0).length, fromBirthPairs: runs.flatMap((r) => r.fromBirth).length,
  made: mean(runs.map((r) => r.made)), frozenMade: mean(runs.map((r) => r.frozenMade)),
  money: mean(runs.map((r) => r.money)), frozenMoney: mean(runs.map((r) => r.frozenMoney)), moneyGain: mean(runs.map((r) => r.moneyGain)),
  moneyPositive: runs.filter((r) => r.moneyGain > 0).length,
};
QUIET.warn(`\n${summary.windows} runs of ${HOURS} market hours, nursery ${summary.nursery}:`);
QUIET.warn(`  colony vs holding ${pct(summary.colony)} (ahead in ${summary.colonyPositive}/${summary.windows}); the frozen twin ${pct(summary.frozen)}; selection adds ${pct(summary.gain)} (positive in ${summary.gainPositive}/${summary.windows})`);
QUIET.warn(`  the money vs holding it (benchmark carried through births): ${pct(summary.money)}; frozen ${pct(summary.frozenMoney)}; selection adds ${pct(summary.moneyGain)} (positive in ${summary.moneyPositive}/${summary.windows})`);
QUIET.warn(`  made (paper): $${summary.made.toFixed(0)} a run with selection, $${summary.frozenMade.toFixed(0)} frozen`);
QUIET.warn(`  child vs its own parent, same seasons: ${pct(summary.childVsParent)} a season, ahead in ${summary.childAhead}/${summary.pairings}`);
const pairs = runs.flatMap((r) => r.persist);
const corr = (() => {
  const mx = mean(pairs.map((p) => p[0])), my = mean(pairs.map((p) => p[1]));
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pairs) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
})();
const rep = runs.reduce((a, r) => a + r.repeats, 0), wins = runs.reduce((a, r) => a + r.winners, 0);
const fb = runs.flatMap((r) => r.fromBirth);
QUIET.warn(`  child vs its own parent from the child's birth (shared life): ${pct(mean(fb))}, the child gained more in ${fb.filter((x) => x > 0).length}/${fb.length}`);
QUIET.warn(`  persistence: this season's lead vs the next, correlation ${corr.toFixed(2)} over ${pairs.length} pairs; a season's best finished the next in the top half ${rep}/${wins} times`);
const kinds: Record<string, { n: number; traded: number; line: number }> = {};
for (const r of runs) for (const [k, v] of Object.entries(r.byKind)) { kinds[k] ??= { n: 0, traded: 0, line: 0 }; kinds[k].n += v.n; kinds[k].traded += v.traded; kinds[k].line += v.line; }
QUIET.warn(`  by how they came: ${Object.entries(kinds).map(([k, v]) => `${k} ${v.n} (${pct(v.traded / v.line - 1)}, $${((v.traded - v.line) / runs.length).toFixed(0)} a run)`).join("; ")}`);
const out = arg("json", "");
if (out) fs.writeFileSync(out, JSON.stringify({ summary: { ...summary, laws: LAWS, persistence: corr, winnerRepeats: [rep, wins] }, runs: runs.map(({ persist, ...r }) => r) }, null, 2));

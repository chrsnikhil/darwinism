import { randomGenes, mutate, crossover, type Genes } from "./genome.ts";
import { propose, type Position } from "./policy.ts";
import { rng, type Rng } from "./rng.ts";
import type { Candle } from "./market/prices.ts";

/**
 * Costs as fractions of the starting equity: a swap's fee and slippage (`feePct` of the notional),
 * rent per hour, and the price of one thought. They make thinking a trade-off the genes evolve.
 */
export type Costs = { feePct: number; rentPerHour: number; thinkCost: number };
export const DEFAULT_COSTS: Costs = { feePct: 0.003, rentPerHour: 0.00002, thinkCost: 0.00002 };

/** `fitness` = return above simply holding the starting mix, minus a quarter of the worst drawdown */
export type Score = { fitness: number; ret: number; hold: number; maxDD: number; trades: number };

const START = 100;

/** Trade the gene policy over hourly candles (news is not backtested) and score it. */
export function evaluate(g: Genes, candles: Candle[], costs: Costs = DEFAULT_COSTS): Score {
  if (candles.length < 2) return { fitness: 0, ret: 0, hold: 0, maxDD: 0, trades: 0 };
  const pos: Position = { hbar: START / 2 / candles[0].c, usd: START / 2 };
  const step = Math.max(1, Math.round(24 / g.thinkRate));
  const burnPerHour = START * (costs.rentPerHour + costs.thinkCost * (g.thinkRate / 24));
  let peak = START, maxDD = 0, trades = 0, equity = START;

  for (let i = 1; i < candles.length; i++) {
    const price = candles[i].c;
    // metabolism: pay from USD first, then sell HBAR to cover the rest
    const fromUsd = Math.min(pos.usd, burnPerHour);
    pos.usd -= fromUsd;
    pos.hbar = Math.max(0, pos.hbar - (burnPerHour - fromUsd) / price);

    if (i % step === 0) {
      const p = propose(g, candles.slice(Math.max(0, i - 25), i + 1), pos, 0);
      if (p.action === "buy") {
        const usd = pos.usd * p.size;
        const got = (usd * (1 - costs.feePct)) / price;
        pos.entryPrice = pos.hbar > 0 && pos.entryPrice ? (pos.entryPrice * pos.hbar + price * got) / (pos.hbar + got) : price;
        if (pos.hbar * price < 0.01 * equity || pos.entryAt === undefined) pos.entryAt = candles[i].t;
        pos.usd -= usd;
        pos.hbar += got;
        trades++;
      } else if (p.action === "sell") {
        const q = pos.hbar * p.size;
        pos.hbar -= q;
        pos.usd += q * price * (1 - costs.feePct);
        if (pos.hbar * price < 0.01 * equity) { pos.entryPrice = undefined; pos.entryAt = undefined; }
        trades++;
      }
    }

    equity = pos.hbar * price + pos.usd;
    if (equity <= 0.5) return { fitness: -1, ret: -1, hold: 0, maxDD: 1, trades };
    peak = Math.max(peak, equity);
    maxDD = Math.max(maxDD, (peak - equity) / peak);
  }
  const ret = equity / START - 1;
  const hold = (candles[candles.length - 1].c / candles[0].c - 1) / 2;
  return { fitness: ret - hold - 0.25 * maxDD, ret, hold, maxDD, trades };
}

export type GenStat = { gen: number; best: number; mean: number; valBest: number };

export type EvolveOpts = {
  candles: Candle[];
  pop?: number;
  gens?: number;
  seed?: number;
  costs?: Costs;
  mutation?: number;
  /** genomes to start from (the live colony's), the rest are random */
  seeds?: Genes[];
  onGen?: (s: GenStat) => void;
};

/**
 * Consistency across separate stretches of history: the mean of each stretch's fitness minus half
 * their spread, so one lucky exit before a crash cannot carry a genome.
 */
export function steadyFitness(g: Genes, candles: Candle[], costs: Costs, parts = 4): number {
  const n = Math.floor(candles.length / parts);
  const fs = Array.from({ length: parts }, (_, i) => evaluate(g, candles.slice(i * n, (i + 1) * n + 1), costs).fitness);
  const mean = fs.reduce((s, f) => s + f, 0) / parts;
  const sd = Math.sqrt(fs.reduce((s, f) => s + (f - mean) ** 2, 0) / parts);
  return mean - 0.5 * sd;
}

/**
 * A genetic algorithm with walk-forward selection: genomes are bred on the older 75% of the
 * history (scored for consistency across four stretches of it), and the champion is the
 * generation-best that scores highest on the newest 25%, which it never trained on.
 */
export function evolve(o: EvolveOpts): { best: Genes; bestVal: number; curve: GenStat[]; top: Genes[] } {
  const pop = o.pop ?? 64, gens = o.gens ?? 40, costs = o.costs ?? DEFAULT_COSTS, rate = o.mutation ?? 0.15;
  const r = rng(o.seed ?? 1);
  const split = Math.floor(o.candles.length * 0.75);
  const train = o.candles.slice(0, split);
  const val = o.candles.slice(Math.max(0, split - 25));
  const score = (g: Genes) => (train.length >= 200 ? steadyFitness(g, train, costs) : evaluate(g, train, costs).fitness);

  let population: Genes[] = [...(o.seeds ?? [])].slice(0, pop);
  while (population.length < pop) population.push(randomGenes(r));

  const curve: GenStat[] = [];
  let champion = { g: population[0], val: -Infinity };
  let lastScored: { g: Genes; f: number }[] = [];
  for (let gen = 0; gen < gens; gen++) {
    const scored = population.map((g) => ({ g, f: score(g) })).sort((a, b) => b.f - a.f);
    lastScored = scored;
    const valBest = evaluate(scored[0].g, val, costs).fitness;
    const stat = { gen, best: scored[0].f, mean: scored.reduce((s, x) => s + x.f, 0) / scored.length, valBest };
    curve.push(stat);
    o.onGen?.(stat);
    if (valBest > champion.val) champion = { g: scored[0].g, val: valBest };

    const next = scored.slice(0, 2).map((x) => x.g);
    while (next.length < pop) next.push(mutate(crossover(pick(scored, r), pick(scored, r), r), rate, r));
    population = next;
  }
  return { best: champion.g, bestVal: champion.val, curve, top: lastScored.slice(0, Math.max(3, Math.floor(pop / 4))).map((x) => x.g) };
}

/**
 * Three founders who do not think alike: the champion, the best genome that leans the other way on
 * momentum, and the boldest trader (lowest trigger) among the top quarter. Diversity is what
 * selection works on.
 */
export function diverseFounders(best: Genes, top: Genes[]): Genes[] {
  const contrarian = top.find((g) => Math.sign(g.trend) !== Math.sign(best.trend)) ?? { ...best, trend: -best.trend };
  const bold = [...top].sort((a, b) => a.trigger - b.trigger)[0] ?? { ...best, trigger: Math.max(0.2, best.trigger / 2) };
  return [best, contrarian, bold];
}

/** tournament of three */
function pick(scored: { g: Genes; f: number }[], r: Rng): Genes {
  let best = scored[Math.floor(r() * scored.length)];
  for (let i = 0; i < 2; i++) {
    const c = scored[Math.floor(r() * scored.length)];
    if (c.f > best.f) best = c;
  }
  return best.g;
}

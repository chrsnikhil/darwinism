import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, evolve, diverseFounders, DEFAULT_COSTS } from "../src/nursery.ts";
import { propose } from "../src/policy.ts";
import { randomGenes } from "../src/genome.ts";
import { rng } from "../src/rng.ts";
import type { Candle } from "../src/market/prices.ts";

function series(n: number, f: (t: number) => number): Candle[] {
  return Array.from({ length: n }, (_, t) => {
    const c = f(t);
    return { t: 1_700_000_000 + t * 3600, o: c, h: c * 1.002, l: c * 0.998, c };
  });
}
const wave = series(24 * 40, (t) => 0.05 * (1 + 0.0004 * t) * (1 + 0.06 * Math.sin(t / 9)));
const flat = series(24 * 20, () => 0.05);

test("the nursery's best fitness never falls across generations", () => {
  const { curve, best } = evolve({ candles: wave, pop: 32, gens: 15, seed: 1, costs: DEFAULT_COSTS });
  assert.equal(curve.length, 15);
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i].best >= curve[i - 1].best - 1e-12);
  assert.ok(curve[14].best >= curve[0].best);
  assert.ok(Number.isFinite(curve[14].valBest));
  assert.ok(best && typeof best.size === "number");
});

test("thinking more often costs energy", () => {
  const g = randomGenes(rng(4));
  const slow = evaluate({ ...g, thinkRate: 4 }, flat, DEFAULT_COSTS);
  const busy = evaluate({ ...g, thinkRate: 96 }, flat, DEFAULT_COSTS);
  assert.ok(busy.fitness < slow.fitness, `${busy.fitness} < ${slow.fitness}`);
});

test("the gene policy only proposes trades it can pay for", () => {
  const g = { ...randomGenes(rng(8)), trend: 1, trigger: 0.2, newsTrust: 0 };
  const up = series(48, (t) => 0.05 * (1 + 0.01 * t));
  const noUsd = propose(g, up, { hbar: 100, usd: 0 }, 0);
  assert.notEqual(noUsd.action, "buy");
  const withUsd = propose(g, up, { hbar: 0, usd: 10 }, 0);
  assert.equal(withUsd.action, "buy");
  assert.ok(withUsd.size > 0 && withUsd.size <= g.size + 1e-9);
});

test("founders do not all think alike", () => {
  const { best, top } = evolve({ candles: wave, pop: 32, gens: 8, seed: 3, costs: DEFAULT_COSTS });
  const [a, b, c] = diverseFounders(best, top);
  assert.notEqual(Math.sign(a.trend), Math.sign(b.trend));
  assert.ok(c.trigger <= a.trigger);
});

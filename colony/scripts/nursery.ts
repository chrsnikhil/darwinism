/**
 * Run the nursery on real HBAR history and save the curve and champion to data/nursery.json.
 *   npx tsx scripts/nursery.ts [--days 90] [--gens 40] [--pop 64] [--seed 1]
 */
import fs from "node:fs";
import path from "node:path";
import { fetchHistory } from "../src/market/prices.ts";
import { evolve, evaluate, DEFAULT_COSTS } from "../src/nursery.ts";
import { dnaHash, dnaString, describeGenes } from "../src/genome.ts";

const arg = (name: string, def: number) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : def;
};
const days = arg("days", 90), gens = arg("gens", 40), pop = arg("pop", 64), seed = arg("seed", 1);

const candles = await fetchHistory(days);
const first = candles[0], last = candles[candles.length - 1];
console.log(`${candles.length} hourly candles, ${new Date(first.t * 1000).toISOString().slice(0, 10)} to ${new Date(last.t * 1000).toISOString().slice(0, 10)}, HBAR $${first.c.toFixed(4)} -> $${last.c.toFixed(4)}`);

const t0 = Date.now();
const { best, bestVal, curve } = evolve({
  candles, gens, pop, seed,
  onGen: (s) => { if (s.gen % 5 === 0 || s.gen === gens - 1) console.log(`gen ${String(s.gen).padStart(3)}  best ${s.best.toFixed(4)}  mean ${s.mean.toFixed(4)}  unseen ${s.valBest.toFixed(4)}`); },
});
const full = evaluate(best, candles, DEFAULT_COSTS);
const hold = (last.c / first.c - 1) / 2; // the 50/50 starting mix, held
console.log(`champion ${dnaHash(best)} in ${((Date.now() - t0) / 1000).toFixed(1)} s: unseen-window fitness ${bestVal.toFixed(4)}, whole-history return ${(full.ret * 100).toFixed(2)}% (holding the starting mix: ${(hold * 100).toFixed(2)}%), ${full.trades} trades`);
for (const line of describeGenes(best)) console.log("  -", line);

const out = path.resolve(import.meta.dirname, "../data/nursery.json");
fs.writeFileSync(out, JSON.stringify({
  ranAt: new Date().toISOString(), days, gens, pop, seed,
  from: first.t, to: last.t, champion: { dna: dnaHash(best), genes: best, text: dnaString(best), unseenFitness: bestVal, wholeReturn: full.ret, trades: full.trades },
  holdReturn: hold, curve,
}, null, 2));
console.log("saved", out);

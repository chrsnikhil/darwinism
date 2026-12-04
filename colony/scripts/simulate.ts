/**
 * A fast offline run of the colony on the in-memory chain, replaying real hourly HBAR history one
 * hour per tick, to tune the laws for a lively demo (births, deaths, trades, capital requests)
 * before spending testnet HBAR.
 *   npx tsx scripts/simulate.ts [--ticks 300] [--seed 1] [--laws '{"rent":0.05}']
 */
import { fakeChain } from "../test/fake-chain.ts";
import { Events } from "../src/events.ts";
import { newColony, alive } from "../src/colony/state.ts";
import { birth } from "../src/colony/lifecycle.ts";
import { tick, approve, deny, type TickDeps } from "../src/colony/tick.ts";
import { fetchHistory } from "../src/market/prices.ts";
import { evolve, diverseFounders } from "../src/nursery.ts";
import { rng } from "../src/rng.ts";
import type { Species } from "../src/genome.ts";

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const ticks = Number(arg("ticks", "300")), seed = Number(arg("seed", "1"));
const laws = { rent: 0.03, thinkFee: 0.01, birthAt: 1.15, dieAt: 0.35, bigMove: 3, grace: 5, ...JSON.parse(arg("laws", "{}")) };

const history = await fetchHistory(90);
const nurseryRun = evolve({ candles: history.slice(0, -720), gens: 30, pop: 64, seed });
const replay = history.slice(-720);
const chain = fakeChain({ usdcPerHbar: replay[0].c, treasuryHbar: 100_000 });
const events = new Events(chain, "0.0.900");
const c = newColony({ name: "sim", network: "fake", treasury: { id: "0.0.1", evm: "0x1" }, topics: { colony: "0.0.900", immune: "0.0.901" }, startEnergy: 20, laws });
c.nursery = { ranAt: "", champion: nurseryRun.best, dna: "sim", unseenFitness: nurseryRun.bestVal, curve: [] };
const r = rng(seed);
const d: TickDeps = { chain, events, rng: r, llm: null, candles: [], price: replay[48].c, venue: replay[48].c, news: { score: 0, why: "" }, dayTicks: 30 };
const founders = diverseFounders(nurseryRun.best, nurseryRun.top);
for (const [i, s] of (["watcher", "reader", "swapper"] as Species[]).entries()) await birth(c, d, { genes: founders[i], species: s });

const count: Record<string, number> = {};
events.on("event", (e) => { count[e.kind] = (count[e.kind] ?? 0) + 1; });
let pop: number[] = [];
for (let t = 0; t < ticks; t++) {
  const i = 48 + (t % (replay.length - 48));
  d.candles = replay.slice(i - 48, i);
  d.price = d.venue = replay[i - 1].c;
  chain.setRate(d.price);
  // News Reader's income: two colony buyers a tick at 0.05 HBAR (x402 is not simulated)
  const reader = alive(c).find((a) => a.species === "reader");
  if (reader) { for (const a of alive(c)) if (a.species !== "reader" && r() < 0.5) await chain.send(a.id, reader.id, 0.05).catch(() => {}); }
  await tick(c, d);
  // the owner answers capital requests: approves when the vote was unanimous, denies otherwise
  for (const ap of c.approvals.filter((x) => x.status === "pending")) await (ap.no.length === 0 ? approve(c, d, ap.id) : deny(c, d, ap.id));
  pop.push(alive(c).length);
}
const gens = Math.max(...c.agents.map((a) => a.gen));
console.log(`laws ${JSON.stringify(laws)}`);
console.log(`${ticks} ticks: births ${count.birth ?? 0} (incl. 3 founders), deaths ${count.death ?? 0}, trades ${count.trade ?? 0}, capital requests ${c.approvals.length}, lessons ${count.antibody ?? 0}, max generation ${gens}`);
console.log(`population over time: ${pop.filter((_, i) => i % Math.ceil(ticks / 20) === 0).join(" ")}`);
for (const a of c.agents) console.log(`  ${a.name.padEnd(16)} gen ${a.gen} ${a.died ? `died tick ${a.bornTick}+ (${a.cause})` : "alive"} energy ${a.energy?.toFixed(2)} trades ${a.books.trades}`);

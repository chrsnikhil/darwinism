import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fakeChain } from "./fake-chain.ts";
import { Events } from "../src/events.ts";
import { birth, death, metabolize } from "../src/colony/lifecycle.ts";
import { newColony, alive, Store } from "../src/colony/state.ts";
import { GENE_KEYS, randomGenes } from "../src/genome.ts";
import { rng } from "../src/rng.ts";

function setup(laws = {}) {
  const chain = fakeChain();
  const events = new Events(chain, "0.0.900");
  const c = newColony({ name: "test", network: "fake", treasury: { id: "0.0.1", evm: "0x1" }, topics: { colony: "0.0.900", immune: "0.0.901" }, startEnergy: 20, laws });
  return { chain, events, c, d: { chain, events, rng: rng(1) } };
}

test("a child takes half its parent's energy and differs in at least one gene", async () => {
  const { chain, c, d } = setup();
  const parent = (await birth(c, d, { genes: randomGenes(rng(2)), species: "watcher" }))!;
  c.tick = 5;
  const before = { hbar: chain.hbar.get(parent.id)!, usdc: chain.usdc.get(parent.id)! };
  const child = (await birth(c, d, { parent }))!;
  assert.ok(Math.abs(chain.hbar.get(parent.id)! - before.hbar / 2) < 1e-5);
  assert.ok(Math.abs(chain.hbar.get(child.id)! - before.hbar / 2) < 1e-5);
  assert.ok(Math.abs(chain.usdc.get(child.id)! - before.usdc / 2) < 1e-5);
  assert.ok(GENE_KEYS.some((k) => child.genes[k] !== parent.genes[k]));
  assert.equal(child.gen, 1);
  assert.deepEqual(child.parents, [parent.name]);
  assert.equal(child.species, "watcher");
});

test("one child per parent per tick", async () => {
  const { c, d } = setup();
  const parent = (await birth(c, d, { genes: randomGenes(rng(3)), species: "reader" }))!;
  c.tick = 2;
  assert.ok(await birth(c, d, { parent }));
  assert.equal(await birth(c, d, { parent }), null);
});

test("the population never exceeds the law", async () => {
  const { c, d } = setup({ maxPop: 3 });
  for (let i = 0; i < 6; i++) await birth(c, d, { genes: randomGenes(rng(10 + i)), species: "swapper" });
  assert.equal(alive(c).length, 3);
});

test("death sends tokens home before deleting, and the treasury gets the rest", async () => {
  const { chain, c, d } = setup();
  const a = (await birth(c, d, { genes: randomGenes(rng(4)), species: "watcher" }))!;
  await chain.swap(a.id, "HBAR", 5);
  const before = chain.hbar.get("0.0.1")!;
  const hbarLeft = chain.hbar.get(a.id)!;
  await death(c, d, a, "starved");
  const iUsdc = chain.log.findIndex((l) => l.startsWith(`usdc ${a.id}`));
  const iKill = chain.log.findIndex((l) => l === `kill ${a.id}`);
  assert.ok(iUsdc >= 0 && iUsdc < iKill);
  assert.ok(Math.abs(chain.hbar.get("0.0.1")! - (before + hbarLeft)) < 1e-9);
  assert.ok(chain.isDeleted(a.id));
  assert.equal(a.cause, "starved");
});

test("rent is collected under the mandate, which is re-signed when it runs out", async () => {
  const { chain, c, d } = setup({ mandate: 0.05, rent: 0.02, thinkFee: 0.01 });
  const a = (await birth(c, d, { genes: randomGenes(rng(5)), species: "watcher" }))!;
  const h0 = chain.hbar.get(a.id)!;
  for (let i = 0; i < 5; i++) assert.equal(await metabolize(c, d, a, 1), true);
  assert.ok(Math.abs(chain.hbar.get(a.id)! - (h0 - 5 * 0.03)) < 1e-9);
  assert.equal(a.books.thoughts, 5);
});

test("an agent that cannot pay starves", async () => {
  const { chain, c, d } = setup();
  const a = (await birth(c, d, { genes: randomGenes(rng(6)), species: "watcher" }))!;
  chain.hbar.set(a.id, 0.001);
  assert.equal(await metabolize(c, d, a, 2), false);
});

test("state survives a restart", async () => {
  const { c, d } = setup();
  await birth(c, d, { genes: randomGenes(rng(7)), species: "watcher" });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "colony-"));
  const s = new Store(dir);
  s.save(c);
  assert.deepEqual(new Store(dir).load(), JSON.parse(JSON.stringify(c)));
});

test("births and deaths are published to the colony topic", async () => {
  const { chain, c, d } = setup();
  const a = (await birth(c, d, { genes: randomGenes(rng(8)), species: "watcher" }))!;
  await death(c, d, a, "test");
  assert.deepEqual(chain.messages.map((m) => m.msg.kind), ["birth", "death"]);
  assert.equal(chain.messages[0].topic, "0.0.900");
});

test("rent survives a mandate that drifted from the books", async () => {
  const { chain, c, d } = setup({ mandate: 5 });
  const a = (await birth(c, d, { genes: randomGenes(rng(12)), species: "watcher" }))!;
  await chain.signMandate(a.id, 0); // on-chain allowance gone, books still say 5
  assert.equal(await metabolize(c, d, a, 1), true);
});

test("an agent whose account cannot be deleted yet is not marked dead", async () => {
  const { chain, c, d } = setup();
  const a = (await birth(c, d, { genes: randomGenes(rng(13)), species: "watcher" }))!;
  chain.kill = async () => { throw new Error("BUSY"); };
  assert.equal(await death(c, d, a, "starved"), false);
  assert.equal(a.died, undefined);
  assert.equal(alive(c).length, 1);
});

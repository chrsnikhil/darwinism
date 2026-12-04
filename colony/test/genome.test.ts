import { test } from "node:test";
import assert from "node:assert/strict";
import { GENE_SPECS, randomGenes, mutate, crossover, dnaHash, tint, type Genes } from "../src/genome.ts";
import { rng } from "../src/rng.ts";

const keys = Object.keys(GENE_SPECS) as (keyof Genes)[];

test("mutate keeps every gene inside its range", () => {
  const r = rng(7);
  let g = randomGenes(r);
  for (let i = 0; i < 500; i++) {
    g = mutate(g, 1, r);
    for (const k of keys) {
      assert.ok(g[k] >= GENE_SPECS[k].min && g[k] <= GENE_SPECS[k].max, `${k}=${g[k]}`);
    }
  }
});

test("mutate always changes at least one gene", () => {
  const r = rng(3);
  const g = randomGenes(r);
  for (let i = 0; i < 50; i++) {
    const m = mutate(g, 0, r);
    assert.ok(keys.some((k) => m[k] !== g[k]));
  }
});

test("the same seed gives the same genes", () => {
  assert.deepEqual(randomGenes(rng(42)), randomGenes(rng(42)));
});

test("dnaHash is stable and 8 hex characters", () => {
  const g = randomGenes(rng(1));
  assert.match(dnaHash(g), /^[0-9a-f]{8}$/);
  assert.equal(dnaHash(g), dnaHash({ ...g }));
  assert.notEqual(dnaHash(g), dnaHash(randomGenes(rng(2))));
});

test("crossover takes every gene from one of the parents", () => {
  const r = rng(5);
  const a = randomGenes(r), b = randomGenes(r);
  const c = crossover(a, b, r);
  for (const k of keys) assert.ok(c[k] === a[k] || c[k] === b[k]);
});

test("tint gives an RGB colour per species", () => {
  const g = randomGenes(rng(9));
  for (const s of ["watcher", "reader", "swapper"] as const) {
    const c = tint(g, s);
    assert.equal(c.length, 3);
    for (const v of c) assert.ok(Number.isInteger(v) && v >= 0 && v <= 255);
  }
});

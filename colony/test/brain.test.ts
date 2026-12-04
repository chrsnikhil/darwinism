import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, persona, type BrainContext } from "../src/brain.ts";
import type { LLM } from "../src/llm.ts";
import { randomGenes } from "../src/genome.ts";
import { rng } from "../src/rng.ts";

const genes = { ...randomGenes(rng(11)), size: 0.2, trend: 0.8 };
const ctx = (over: Partial<BrainContext> = {}): BrainContext => ({
  name: "watcher-1a2b",
  species: "watcher",
  genes,
  proposal: { action: "buy", size: 0.2, why: "6h move 2.1%" },
  news: { score: 0.4, why: "ETF headline" },
  position: { hbar: 50, usd: 5 },
  price: 0.048,
  antibodies: ["do not buy a listing rumour from one source"],
  ...over,
});
const fake = (out: unknown | Error): LLM => ({
  name: "fake",
  json: async () => {
    if (out instanceof Error) throw out;
    return out as any;
  },
});

test("a valid decision passes through", async () => {
  const d = await decide(fake({ action: "buy", size: 0.1, confidence: 0.7, reason: "momentum and good news", escalate: false }), ctx());
  assert.equal(d.action, "buy");
  assert.equal(d.size, 0.1);
  assert.equal(d.by, "llm");
});

test("a size above the agent's genes is clamped", async () => {
  const d = await decide(fake({ action: "buy", size: 0.9, confidence: 0.9, reason: "all in", escalate: false }), ctx());
  assert.equal(d.size, genes.size);
});

test("a broken brain holds and says why", async () => {
  const d = await decide(fake(new Error("bad json")), ctx());
  assert.equal(d.action, "hold");
  assert.equal(d.by, "genes");
  assert.match(d.reason, /^brain unavailable/);
});

test("no brain means the gene policy decides", async () => {
  const d = await decide(null, ctx());
  assert.equal(d.action, "buy");
  assert.equal(d.by, "genes");
  assert.equal(d.reason, "6h move 2.1%");
});

test("it cannot buy with no dollars or sell with no HBAR", async () => {
  const buy = await decide(fake({ action: "buy", size: 0.2, confidence: 1, reason: "x", escalate: false }), ctx({ position: { hbar: 50, usd: 0 } }));
  assert.equal(buy.action, "hold");
  const sell = await decide(fake({ action: "sell", size: 0.2, confidence: 1, reason: "x", escalate: false }), ctx({ position: { hbar: 0, usd: 5 } }));
  assert.equal(sell.action, "hold");
});

test("the persona puts the genes in plain words", () => {
  const p = persona(ctx());
  assert.match(p, /you follow momentum/);
  assert.match(p, /watcher-1a2b/);
});

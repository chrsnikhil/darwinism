import { test } from "node:test";
import assert from "node:assert/strict";
import { fillPaper, openPaper, paperScore, POOL_FEE } from "../src/colony/paper.ts";

test("a new book is half HBAR, half USD, and level with holding", () => {
  const p = openPaper(0.05, 1000);
  assert.equal(p.usd, 500);
  assert.equal(p.hbar, 10_000);
  assert.deepEqual(paperScore(p, 0.05), { usd: 1000, pnl: 0, vsHold: 0, trades: 0 });
});

test("selling HBAR before it falls beats holding, after the pool fee and gas", () => {
  const p = openPaper(0.05, 1000);
  const r = fillPaper(p, "HBAR", 0.5, 0.05, 1.73);
  assert.equal(r.spent, 5000);
  assert.ok(Math.abs(r.got - 5000 * 0.05 * (1 - POOL_FEE)) < 1e-9);
  assert.equal(p.gasHbar, 1.73);
  const s = paperScore(p, 0.04); // HBAR falls 20%
  assert.ok(s.vsHold > 0.04, `ahead of holding: ${s.vsHold}`);
  assert.ok(s.pnl < 0, "still down in dollars, as the HBAR it kept fell");
});

test("a round trip at an unchanged price loses only the fees and the gas", () => {
  const p = openPaper(0.05, 1000);
  const sold = fillPaper(p, "HBAR", 0.3, 0.05, 1.73);
  // buy back with exactly what the sale brought in
  fillPaper(p, "USDC", sold.got / p.usd, 0.05, 1.73);
  const s = paperScore(p, 0.05);
  const fees = 3000 * 0.05 * POOL_FEE + sold.got * POOL_FEE;
  const gas = 3.46 * 0.05;
  assert.ok(Math.abs(1000 - s.usd - fees - gas) < 0.02, `${1000 - s.usd} vs ${fees + gas}`);
  assert.equal(s.trades, 2);
});

test("gas never takes the HBAR below zero", () => {
  const p = openPaper(0.05, 1);
  fillPaper(p, "HBAR", 1, 0.05, 100);
  assert.equal(p.hbar, 0);
});

test("costs come out of the dollars first, then the HBAR", async () => {
  const { chargePaper } = await import("../src/colony/paper.ts");
  const p = openPaper(0.05, 1000);
  chargePaper(p, 600, 0.05);
  assert.equal(p.usd, 0);
  assert.equal(p.hbar, 10_000 - 100 / 0.05);
});

test("a birth halves the book and keeps the parent's growth and edge unchanged", async () => {
  const { splitPaper } = await import("../src/colony/paper.ts");
  const p = openPaper(0.05, 1000);
  fillPaper(p, "HBAR", 0.5, 0.05, 0);
  const before = paperScore(p, 0.04);
  const child = splitPaper(p, 0.04);
  const after = paperScore(p, 0.04);
  assert.ok(Math.abs(after.pnl - before.pnl) < 1e-6 && Math.abs(after.vsHold - before.vsHold) < 1e-6);
  assert.ok(Math.abs(child.hbar - p.hbar) < 1e-9 && Math.abs(child.usd - p.usd) < 1e-9);
  assert.deepEqual(paperScore(child, 0.04), { usd: +(child.startUsd).toFixed(2), pnl: 0, vsHold: 0, trades: 0 });
});

test("health: an agent level with holding is half way; one far behind is at zero", async () => {
  const { vitality } = await import("../src/colony/paper.ts");
  const laws = { birthAt: 1.06, dieAt: 0.85, dieEdge: 0.06 };
  const p = openPaper(0.05, 1000);
  assert.equal(vitality(p, 0.05, laws).health, 0.5);
  fillPaper(p, "USDC", 1, 0.05, 0); // all in HBAR, then HBAR falls 20%: behind holding
  assert.equal(vitality(p, 0.04, laws).health, 0);
});

test("rent and signal income move the book but not its trading lead over holding", async () => {
  const { chargePaper, creditPaper } = await import("../src/colony/paper.ts");
  const p = openPaper(0.05, 1000);
  chargePaper(p, 40, 0.05);
  creditPaper(p, 15);
  const s = paperScore(p, 0.05);
  assert.equal(s.usd, 975);
  assert.equal(s.vsHold, 0);
  fillPaper(p, "HBAR", 0.5, 0.05, 0); // sell half before HBAR falls: a trading lead
  assert.ok(paperScore(p, 0.04).vsHold > 0.05); // a quarter of the book out of HBAR before a 20% fall
});

test("a child's lazy twin is 50/50 at its birth, like a founder's, not its parent's last position", async () => {
  const { splitPaper } = await import("../src/colony/paper.ts");
  const parent = openPaper(0.05, 1000);
  fillPaper(parent, "HBAR", 0.9, 0.05, 0); // the parent sold 90% of its HBAR: mostly cash
  const child = splitPaper(parent, 0.05); // the child inherits the same mostly-cash book
  // HBAR then falls 20%: being in cash beats holding 50/50, for the child exactly as for the parent
  const p = paperScore(parent, 0.04).vsHold;
  const c = paperScore(child, 0.04).vsHold;
  assert.ok(c > 0.05, `the child leads its 50/50 twin too: ${c}`);
  assert.ok(Math.abs(c - p) < 0.01, `parent ${p} and child ${c} are judged alike`);
});

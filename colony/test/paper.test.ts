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

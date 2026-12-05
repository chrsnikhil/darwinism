import { test } from "node:test";
import assert from "node:assert/strict";
import { mostDramatic } from "../src/market/prices.ts";

test("the most dramatic window is the one where the price swings most, after the look-back", () => {
  const flat = (t: number, p: number) => ({ t, o: p, h: p, l: p, c: p });
  const candles = Array.from({ length: 300 }, (_, i) => flat(i * 3600, 0.05));
  for (let i = 200; i < 230; i++) candles[i] = flat(i * 3600, 0.05 * (1 + 0.02 * (i - 200))); // a rally
  const at = mostDramatic(candles, 72, 48);
  assert.ok(at >= 48 && at <= 229 && at + 72 > 229, `window ${at}..${at + 72} holds the rally's top`);
  assert.equal(mostDramatic(candles.slice(0, 100), 72, 48), 48);
});

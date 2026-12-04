import { test } from "node:test";
import assert from "node:assert/strict";
import { retry, HttpError } from "../src/retry.ts";

const noSleep = { sleep: async () => {} };

test("rate limits are retried until they succeed", async () => {
  let calls = 0;
  const waits: number[] = [];
  const v = await retry(async () => {
    calls++;
    if (calls <= 2) throw new HttpError(429, "slow down");
    return "ok";
  }, { baseMs: 10, sleep: async (ms) => { waits.push(ms); } });
  assert.equal(v, "ok");
  assert.equal(calls, 3);
  assert.deepEqual(waits, [10, 20]);
});

test("a 400 fails at once", async () => {
  let calls = 0;
  await assert.rejects(retry(async () => { calls++; throw new HttpError(400, "bad"); }, noSleep));
  assert.equal(calls, 1);
});

test("it gives up after the last try", async () => {
  let calls = 0;
  await assert.rejects(retry(async () => { calls++; throw new Error("fetch failed"); }, { tries: 3, ...noSleep }));
  assert.equal(calls, 3);
});

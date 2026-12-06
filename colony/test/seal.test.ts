import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { isKey, open, seal, sha256 } from "../src/seal.ts";

test("a sealed read opens with its key, matches its hash, and fails with any other key", () => {
  const key = crypto.randomBytes(32).toString("hex");
  const read = JSON.stringify({ score: -0.2, why: "BTC fell", headlines: ["a", "b"], at: "2026-12-06T00:00:00Z" });
  const s = seal(read, key);
  assert.equal(open(s, key), read);
  assert.equal(sha256(open(s, key)), sha256(read));
  assert.throws(() => open(s, crypto.randomBytes(32).toString("hex")));
  assert.throws(() => open({ ...s, data: Buffer.from("tampered").toString("base64") }, key));
});

test("only a 32-byte hex key counts", () => {
  assert.ok(isKey("a".repeat(64)));
  assert.ok(!isKey("a".repeat(63)));
  assert.ok(!isKey(undefined));
});

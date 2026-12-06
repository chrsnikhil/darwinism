import { test } from "node:test";
import assert from "node:assert/strict";
import { base58, uaid, agentUaid, registrationFile } from "../src/hedera/identity.ts";
import type { Agent } from "../src/colony/state.ts";

test("base58 matches the Bitcoin alphabet, leading zero bytes as 1s", () => {
  assert.equal(base58(Buffer.from("hello world")), "StV1DL6CwTryKyV");
  assert.equal(base58(Uint8Array.from([0, 0, 1])), "112");
});

test("an HCS-14 uaid:aid is deterministic, hashes only the six fields, and orders its parameters", () => {
  const o = { name: "reader-2af5", version: "abc123", nativeId: "hedera:testnet:0.0.11751956", skills: [10, 9, 6] };
  const a = uaid(o), b = uaid({ ...o, skills: [6, 9, 10], uid: "42" });
  assert.match(a, /^uaid:aid:[1-9A-HJ-NP-Za-km-z]{60,70};uid=0;registry=erc-8004;proto=a2a;nativeId=hedera:testnet:0\.0\.11751956$/);
  assert.equal(a.split(";")[0], b.split(";")[0], "skills are sorted, uid is not hashed");
  assert.notEqual(a.split(";")[0], uaid({ ...o, name: "reader-2af6" }).split(";")[0]);
  assert.throws(() => uaid({ ...o, skills: [] }), /skills is empty/);
});

test("the Hedera registration file names the agent's own wallet, account, topic and UAID", () => {
  const a = { name: "reader-2af5", species: "reader", gen: 0, dna: "abc123", id: "0.0.11751956", evm: "0x6aced1b17792187306599f5122796eb302f4383b" } as Agent;
  const uri = registrationFile(a, "testnet", "0.0.11729817");
  const file = JSON.parse(Buffer.from(uri.split(",")[1], "base64").toString());
  assert.equal(file.type, "https://eips.ethereum.org/EIPS/eip-8004#registration-v1");
  const by = Object.fromEntries(file.services.map((s: any) => [s.name, s.endpoint]));
  assert.equal(by.agentWallet, "eip155:296:0x6aced1b17792187306599f5122796eb302f4383b");
  assert.equal(by.hedera, "hedera:testnet:0.0.11751956");
  assert.equal(by.HCS, "hedera:testnet:0.0.11729817");
  assert.equal(by.UAID, agentUaid(a, "testnet"));
  assert.equal(file.x402Support, true);
  assert.ok(uri.length < 900, `kept small for gas: ${uri.length}`);
});

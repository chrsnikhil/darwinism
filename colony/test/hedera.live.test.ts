/**
 * Live Hedera testnet checks for every primitive the colony uses. Spends test HBAR only.
 *   LIVE=1 node --import tsx --test test/hedera.live.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cfg } from "../src/config.ts";
import { operator, parseKey, closeClients, type Signer } from "../src/hedera/net.ts";
import { createAccount, balances, deleteAccount } from "../src/hedera/accounts.ts";
import { grantFood, pullFood } from "../src/hedera/allowance.ts";
import { proposeTransfer, signSchedule, scheduleStatus } from "../src/hedera/schedule.ts";
import { createTopic, publish, readTopic } from "../src/hedera/hcs.ts";
import { swap, SAUCER } from "../src/hedera/saucer.ts";

const live = process.env.LIVE === "1" && cfg.NETWORK === "testnet";

test("the colony's Hedera primitives work on testnet", { skip: !live, timeout: 240_000 }, async () => {
  const op = operator();
  try {
  const a = await createAccount(op, 12, "agent-os live test");
  const agent: Signer & { evm: string } = { id: a.id, key: parseKey(a.key), evm: a.evm };
  console.log("agent", a.id, a.evm);

  // food: an allowance the agent draws on, refused past the limit
  await grantFood(op, agent.id, 5);
  await pullFood(agent, op.id, 2);
  await assert.rejects(pullFood(agent, op.id, 4), /AMOUNT_EXCEEDS_ALLOWANCE/);

  // a big move waits for the owner's signature
  const sid = await proposeTransfer(agent, op.id, agent.id, 1, "live test: needs approval");
  assert.equal(await scheduleStatus(op, sid), "pending");
  await signSchedule(op, sid);
  assert.equal(await scheduleStatus(op, sid), "executed");

  // the decision log
  const topic = await createTopic(op, "agent-os live test");
  const seq = await publish(op, topic, { v: 1, kind: "decision", agent: a.id, at: new Date().toISOString(), why: "test" });
  assert.equal(seq, 1);
  let msgs: Awaited<ReturnType<typeof readTopic>> = [];
  for (let i = 0; i < 15 && !msgs.length; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    msgs = await readTopic(topic);
  }
  assert.equal(msgs[0]?.body.kind, "decision");

  // trading on SaucerSwap, both ways
  const buy = await swap(agent, "HBAR", 2);
  console.log("HBAR -> USDC", buy);
  assert.ok(buy.ok, buy.error);
  assert.ok(buy.out > 0);
  await new Promise((r) => setTimeout(r, 5000));
  const held = (await balances(op, agent.id)).tokens[SAUCER.usdc] ?? 0;
  assert.ok(held > 0, "USDC arrived");
  const sell = await swap(agent, "USDC", Math.floor(held / 2) / 1e6);
  console.log("USDC -> HBAR", sell);
  assert.ok(sell.ok, sell.error);

  // apoptosis: tokens home, then the account is deleted into the treasury
  await new Promise((r) => setTimeout(r, 5000));
  const steps: string[] = [];
  await deleteAccount(agent, op.id, steps);
  console.log("death:", steps);
  assert.equal(steps.at(-1), "deleted");
  } finally {
    closeClients();
  }
});

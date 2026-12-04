/**
 * The colony's Bloxchain governance on an in-process chain, with Bloxchain's audited catalog
 * deployed from @bloxchain/contracts (the same bytecode as the official Sepolia deployment).
 *   GOV=1 node --import tsx --test test/governance.local.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { createPublicClient, createWalletClient, custom, defineChain, parseEther, type Address, type Hex } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { Governance, type Actor } from "../src/sepolia/governance.ts";

const run = process.env.GOV === "1";

test("Bloxchain governs the colony: referee records, an agent cannot cheat, law changes are held", { skip: !run, timeout: 300_000 }, async () => {
  const require = createRequire(import.meta.url);
  const hre = require("hardhat");
  const chain = defineChain({ id: 11155111, name: "local", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["http://127.0.0.1:0"] } } });
  const transport = custom(hre.network.provider);
  const pc = createPublicClient({ chain, transport, pollingInterval: 20 });
  const actor = async (): Promise<Actor> => {
    const account = privateKeyToAccount(generatePrivateKey());
    await hre.network.provider.request({ method: "hardhat_setBalance", params: [account.address, "0x" + parseEther("100").toString(16)] });
    return { address: account.address, wallet: createWalletClient({ account, chain, transport, pollingInterval: 20 }) };
  };
  const [owner, relayer, referee, agent] = [await actor(), await actor(), await actor(), await actor()];

  // the catalog: libraries, the BasicAccount template (linked), the factory
  const art = (n: string) => JSON.parse(fs.readFileSync(`node_modules/@bloxchain/contracts/artifacts/${n}.json`, "utf8"));
  const deploy = async (abi: any, bytecode: Hex, args: unknown[] = []) => {
    const hash = await owner.wallet.deployContract({ abi, bytecode, args, account: owner.wallet.account!, chain });
    return (await pc.waitForTransactionReceipt({ hash })).contractAddress! as Address;
  };
  const libs: Record<string, Address> = {};
  for (const n of ["EngineBlox", "SecureOwnableDefinitions", "RuntimeRBACDefinitions", "GuardControllerDefinitions"]) libs[n] = await deploy(art(n).abi, art(n).bytecode);
  const a = art("BasicAccount");
  let bc: string = a.bytecode;
  for (const group of Object.values(a.linkReferences) as any[]) for (const [lib, refs] of Object.entries(group) as any) for (const r of refs) bc = bc.slice(0, 2 + r.start * 2) + libs[lib].slice(2).toLowerCase() + bc.slice(2 + (r.start + r.length) * 2);
  const impl = await deploy(a.abi, bc as Hex);
  const factory = await deploy(art("BasicFactory").abi, art("BasicFactory").bytecode, [impl]);

  const gov = new Governance(pc as any, chain, owner, relayer, referee, { guard: libs.GuardControllerDefinitions, rbac: libs.RuntimeRBACDefinitions });
  await gov.mintAccount(factory, owner.address);
  await gov.deployLaws(owner);
  const setup = await gov.setup();
  for (const s of setup) assert.ok(s.ok, `setup batch failed: ${s.inner}`);
  assert.ok((await gov.addAgent(agent.address)).ok);

  // allowed: the referee records a birth and a fitness score
  const birth = await gov.record("recordBirth", ["watcher-74a7", "6b7507ac", "", "0.0.11729820"]);
  assert.ok(birth.ok, birth.inner);
  const fit = await gov.record("recordFitness", ["watcher-74a7", 50_000n]);
  assert.ok(fit.ok, fit.inner);
  assert.equal((await gov.lifeOf("watcher-74a7")).fitness, 50_000n);

  // rejected: the agent tries to write its own fitness
  const cheat = await gov.agentCheats(agent, "watcher-74a7", 9_000_000n);
  console.log("agent cheat:", cheat);
  assert.equal(cheat.ok, false);
  assert.equal((await gov.lifeOf("watcher-74a7")).fitness, 50_000n);

  // rejected on-chain (mined): the agent aims a law change at a contract that is not the register
  const stray = await gov.agentStrays(agent, referee.address);
  console.log("agent strays:", stray);
  assert.equal(stray.ok, false);
  assert.ok(stray.hash, "the rejection is a mined transaction");
  assert.match(String(stray.error), /TargetNotWhitelisted|reverted/);

  // held: an agent proposes a law change; nothing changes until the owner approves
  const p = await gov.proposeLaw(agent, "rent", 3n);
  assert.ok(p.ok && p.txId !== undefined, p.inner);
  assert.equal(await gov.lawOf("rent"), 0n);
  const ok = await gov.approveLaw(p.txId!);
  assert.ok(ok.ok, ok.inner);
  assert.equal(await gov.lawOf("rent"), 3n);

  // held and cancelled
  const p2 = await gov.proposeLaw(agent, "rent", 99n);
  const c = await gov.cancelLaw(p2.txId!);
  assert.ok(c.ok, c.inner);
  assert.equal(await gov.lawOf("rent"), 3n);
});

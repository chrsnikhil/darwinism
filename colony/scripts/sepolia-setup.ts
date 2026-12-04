/**
 * One-time Sepolia setup for the colony's governance, against Bloxchain's OFFICIAL deployment:
 * mint the colony's governed account through the official BasicFactory, deploy ColonyLaws (owned
 * by that account), register its functions, whitelist it and grant the roles. Then, with --demo,
 * produce the three outcomes the Bloxchain track asks to see (allowed, held, rejected) and print
 * explorer links. Needs Sepolia ETH on SEPOLIA_KEY (gas is ~0.0004 gwei; 0.01 ETH is plenty).
 *   npx tsx scripts/sepolia-setup.ts [--demo]
 */
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, createWalletClient, http, parseEther, formatEther, type Address, type Hex } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { sepolia } from "viem/chains";
import { basicFactorySendGasLimit, resolveOfficialNetwork, getOfficialBasicMint } from "@bloxchain/sdk";
import official from "@bloxchain/contracts/official-deployed-addresses.json" with { type: "json" };
import { cfg, ROOT } from "../src/config.ts";
import { Governance, type Actor } from "../src/sepolia/governance.ts";

const LEDGER_RECOVERY = "0x8f1238284EA9bf3eB71AD9aF5438174a9609A1B1" as Address; // Chris's Ledger Flex
const OUT = path.join(cfg.DATA_DIR, "sepolia.json");
const ETHERSCAN = "https://sepolia.etherscan.io";

if (!cfg.SEPOLIA_KEY) throw new Error("SEPOLIA_KEY is not set in colony/.env");
const transport = http(cfg.SEPOLIA_RPC);
const pc = createPublicClient({ chain: sepolia, transport });

/** keys for the relayer and the referee are generated once and kept in colony/.env */
function keyFor(name: string): Hex {
  const envPath = path.join(ROOT, ".env");
  let env = fs.readFileSync(envPath, "utf8");
  const m = env.match(new RegExp(`^${name}=(0x[0-9a-fA-F]{64})`, "m"));
  if (m) return m[1] as Hex;
  const k = generatePrivateKey();
  env = env.replace(/\n?$/, `\n${name}=${k}\n`);
  fs.writeFileSync(envPath, env);
  return k;
}
const actor = (k: Hex): Actor => {
  const account = privateKeyToAccount(k);
  return { address: account.address, wallet: createWalletClient({ account, chain: sepolia, transport }) };
};
const owner = actor(cfg.SEPOLIA_KEY as Hex);
const relayer = actor(keyFor("SEPOLIA_RELAYER_KEY"));
const referee = actor(keyFor("SEPOLIA_REFEREE_KEY"));
const demoAgent = actor(keyFor("SEPOLIA_DEMO_AGENT_KEY"));

const bal = await pc.getBalance({ address: owner.address });
console.log(`owner ${owner.address}: ${formatEther(bal)} Sepolia ETH`);
if (bal === 0n) {
  console.log("No Sepolia ETH yet. Send ~0.01 to the owner address above and run again.");
  process.exit(2);
}
// the relayer pays gas for meta-transactions; the referee and agents only sign (the demo agent sends one tx)
for (const a of [relayer, demoAgent]) {
  if ((await pc.getBalance({ address: a.address })) < parseEther("0.0005")) {
    const hash = await owner.wallet.sendTransaction({ to: a.address, value: parseEther("0.001"), account: owner.wallet.account!, chain: sepolia });
    await pc.waitForTransactionReceipt({ hash });
  }
}

const net = resolveOfficialNetwork(official as any, sepolia.id);
const { factory } = getOfficialBasicMint(net);
const c = (official as any).catalog.contracts;
const defs = { guard: c.GuardControllerDefinitions.address as Address, rbac: c.RuntimeRBACDefinitions.address as Address };
const saved = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};
const gov = new Governance(pc as any, sepolia, owner, relayer, referee, defs, { account: saved.colonyAccount, laws: saved.laws });

if (!gov.account) {
  const acct = await gov.mintAccount(factory as Address, LEDGER_RECOVERY, basicFactorySendGasLimit(net));
  console.log("colony account", acct, `${ETHERSCAN}/address/${acct}`);
}
if (!gov.laws) {
  const laws = await gov.deployLaws(owner);
  console.log("ColonyLaws", laws, `${ETHERSCAN}/address/${laws}`);
}
fs.writeFileSync(OUT, JSON.stringify({ ...saved, colonyAccount: gov.account, laws: gov.laws, owner: owner.address, relayer: relayer.address, referee: referee.address, recovery: LEDGER_RECOVERY, factory }, null, 2));
if (!saved.setupDone) {
  const outcomes = await gov.setup();
  for (const o of outcomes) console.log("setup batch:", o.ok ? "ok" : "FAILED", o.inner, `${ETHERSCAN}/tx/${o.hash}`);
  if (outcomes.some((o) => !o.ok)) {
    console.error("setup is not complete; fix the failed batch and run again");
    process.exit(3);
  }
  fs.writeFileSync(OUT, JSON.stringify({ ...JSON.parse(fs.readFileSync(OUT, "utf8")), setupDone: true }, null, 2));
}

if (process.argv.includes("--demo")) {
  const links: Record<string, string> = {};
  await gov.addAgent(demoAgent.address);
  const b = await gov.record("recordBirth", ["demo-agent", "00000000", "", "0.0.0"]);
  links["allowed: the referee records a birth"] = `${ETHERSCAN}/tx/${b.hash}`;
  const cheat = await gov.agentCheats(demoAgent, "demo-agent", 9_000_000n);
  links[`rejected: an agent writes its own fitness (${cheat.error})`] = cheat.hash ? `${ETHERSCAN}/tx/${cheat.hash}` : "refused before sending";
  const stray = await gov.agentStrays(demoAgent, referee.address);
  links[`rejected: an agent targets an unlisted contract (${stray.error})`] = `${ETHERSCAN}/tx/${stray.hash}`;
  const p = await gov.proposeLaw(demoAgent, "rent", 3n);
  links["held: an agent proposes a law change (time-locked)"] = `${ETHERSCAN}/tx/${p.hash}`;
  const ok = await gov.approveLaw(p.txId!);
  links["approved by the owner (signed, relayed)"] = `${ETHERSCAN}/tx/${ok.hash}`;
  for (const [k, v] of Object.entries(links)) console.log(`${k}\n  ${v}`);
  fs.writeFileSync(OUT, JSON.stringify({ ...JSON.parse(fs.readFileSync(OUT, "utf8")), demo: links }, null, 2));
}

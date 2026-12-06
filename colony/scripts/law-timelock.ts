/**
 * A law request held by the Bloxchain time-lock for its full term. An agent requests the change from
 * its own key (the AGENT role may only request); the account holds it; the owner approves it only
 * after the release time, with an ordinary approval (not the early signed one).
 *   npx tsx scripts/law-timelock.ts propose <agent> <law> <value>   e.g. propose watcher-6556 rent 0.005
 *   npx tsx scripts/law-timelock.ts status <txId>
 *   npx tsx scripts/law-timelock.ts approve <txId>                  (refuses before the release time)
 */
import { EventEmitter } from "node:events";
import path from "node:path";
import { createWalletClient, http, parseEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { SepoliaSide } from "../src/sepolia/bridge.ts";
import { Keystore, Store } from "../src/colony/state.ts";
import { cfg } from "../src/config.ts";

const [cmd, a1, a2, a3] = process.argv.slice(2);
const ETHERSCAN = "https://sepolia.etherscan.io";
const STATUS = ["UNDEFINED", "PENDING", "EXECUTING", "PROCESSING_PAYMENT", "CANCELLED", "COMPLETED", "FAILED", "REJECTED"];

async function main() {
  const c = new Store(cfg.DATA_DIR).load()!;
  const keys = new Keystore(path.join(cfg.DATA_DIR, "keys.json"));
  const side = SepoliaSide.load(new EventEmitter() as any, keys, () => c);
  if (!side) throw new Error("the Sepolia side is not set up");
  const gov = side.gov as any;
  const record = async (txId: bigint) => gov.gc(gov.owner.wallet).getTransaction(txId);

  if (cmd === "propose") {
    const a = c.agents.find((x) => x.name === a1 && !x.died);
    if (!a) throw new Error(`${a1} is not a living agent`);
    const acct = privateKeyToAccount(("0x" + keys.get(a.id).split("|")[0]) as Hex);
    const who = { address: acct.address, wallet: createWalletClient({ account: acct, chain: sepolia, transport: http(cfg.SEPOLIA_RPC) }) };
    if (!(await gov.isAgent(who.address))) {
      const r = await gov.addAgent(who.address);
      if (!r.ok) throw new Error(`could not add ${a1} to the AGENT role: ${r.error ?? r.inner}`);
      console.log(`${a1} joined the AGENT role: ${ETHERSCAN}/tx/${r.hash}`);
    }
    const have = await gov.pc.getBalance({ address: who.address });
    if (have < parseEther("0.00025")) {
      const hash = await gov.relayer.wallet.sendTransaction({ to: who.address, value: parseEther("0.0005") - have, account: gov.relayer.wallet.account, chain: sepolia });
      await gov.pc.waitForTransactionReceipt({ hash });
    }
    const r = await gov.proposeLaw(who, a2, BigInt(Math.round(Number(a3) * 1e6)));
    if (!r.ok || r.txId === undefined) throw new Error(`the account did not hold it: ${r.error ?? r.inner}`);
    const t = await record(BigInt(r.txId));
    console.log(`${a1} asks: ${a2} -> ${a3}. Held as txId ${r.txId}, ${STATUS[Number(t.status)]}, releases ${new Date(Number(t.releaseTime) * 1000).toISOString()}`);
    console.log(`request: ${ETHERSCAN}/tx/${r.hash}`);
  } else if (cmd === "status") {
    const t = await record(BigInt(a1));
    console.log(`txId ${a1}: ${STATUS[Number(t.status)]}, releases ${new Date(Number(t.releaseTime) * 1000).toISOString()}`);
  } else if (cmd === "approve") {
    const t = await record(BigInt(a1));
    const release = Number(t.releaseTime) * 1000;
    if (Date.now() < release) throw new Error(`not yet: txId ${a1} releases ${new Date(release).toISOString()}`);
    const res = await gov.gc(gov.owner.wallet).approveTimeLockExecution(BigInt(a1), { from: gov.owner.address });
    const r = await gov.settle(res);
    const after = await record(BigInt(a1));
    console.log(`owner approved txId ${a1} after its release: ${STATUS[Number(after.status)]}, ${ETHERSCAN}/tx/${r.hash}`);
  } else {
    console.log("usage: propose <agent> <law> <value> | status <txId> | approve <txId>");
  }
}

main().catch((e) => { console.error(e?.message ?? e); process.exit(1); });

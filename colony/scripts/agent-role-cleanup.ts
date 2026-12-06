/**
 * The Bloxchain AGENT role holds 15 wallets. Dead agents' keys used to stay in it, so once 15 had
 * lived, newborns could no longer join and could not propose laws (RoleWalletLimitReached). This
 * revokes every key in the role that is not a living agent's (signed by the owner, relayed).
 *   npx tsx scripts/agent-role-cleanup.ts [--dry]
 */
import { EventEmitter } from "node:events";
import path from "node:path";
import { SepoliaSide } from "../src/sepolia/bridge.ts";
import { Keystore, Store } from "../src/colony/state.ts";
import { cfg } from "../src/config.ts";

const c = new Store(cfg.DATA_DIR).load();
if (!c) throw new Error("no colony state");
const side = SepoliaSide.load(new EventEmitter() as any, new Keystore(path.join(cfg.DATA_DIR, "keys.json")), () => c);
if (!side) throw new Error("the Sepolia side is not set up");
const living = new Set(c.agents.filter((a) => !a.died).map((a) => a.evm.toLowerCase()));
const inRole = await side.gov.agentWallets();
const dead = inRole.filter((w) => !living.has(w));
console.log(`AGENT role: ${inRole.length} wallets, ${inRole.length - dead.length} of them living agents; revoking ${dead.length}`);
if (dead.length && !process.argv.includes("--dry")) {
  const r = await side.gov.removeAgents(dead as `0x${string}`[]);
  console.log(r);
  console.log(`now: ${(await side.gov.agentWallets()).length} wallets`);
}

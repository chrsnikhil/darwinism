/**
 * Bring the Sepolia side in line with the colony's own record (the HCS log and the engine's state):
 * deaths missing from ColonyLaws are written (by the referee, through the Bloxchain account), dead
 * agents' ENS names still marked alive are retired (status=dead, cause, died; record rights revoked),
 * dead keys are removed from the AGENT role, and the colony name's description says Darwinism.
 *   npx tsx scripts/reconcile-sepolia.ts          (dry run: prints what it would do)
 *   npx tsx scripts/reconcile-sepolia.ts --send   (does it)
 */
import { EventEmitter } from "node:events";
import path from "node:path";
import { SepoliaSide } from "../src/sepolia/bridge.ts";
import { FamilyTree } from "../src/sepolia/family.ts";
import { readAgent, resolveMany, retireAgentName, setAgentRecords } from "../src/sepolia/ens.ts";
import { Keystore, Store } from "../src/colony/state.ts";
import { cfg } from "../src/config.ts";

const SEND = process.argv.includes("--send");
const CONTEXT = "Darwinism: a colony of evolving AI trading agents living on Hedera. Each agent's name is a subname of its parent's.";

async function main() {
  const c = new Store(cfg.DATA_DIR).load();
  if (!c) throw new Error("no colony state");
  const side = SepoliaSide.load(new EventEmitter() as any, new Keystore(path.join(cfg.DATA_DIR, "keys.json")), () => c);
  if (!side) throw new Error("the Sepolia side is not set up");
  const family = new FamilyTree();
  const dead = c.agents.filter((a) => a.died);
  console.log(`${SEND ? "SENDING" : "dry run"}: ${c.agents.length} agents, ${dead.length} dead`);

  // 1. deaths the register is missing
  for (const a of dead) {
    const life = await side.gov.lifeOf(a.name).catch(() => null);
    if (!life || !(life as any).born || (life as any).died) continue;
    console.log(`ColonyLaws: ${a.name} is alive there, died ${a.died} (${a.cause}) -> recordDeath`);
    if (SEND) console.log("  ", await side.gov.record("recordDeath", [a.name, String(a.cause ?? "")]));
  }

  // 2. dead agents' names still marked alive (a name the local list lost is found from its parent's)
  const colonyName = family.s.colony?.name;
  const guess = async (a: (typeof dead)[number]) => {
    const parent = a.parents[0] ? family.nameOf(a.parents[0])?.name : colonyName;
    if (!parent) return null;
    const name = `${a.name}.${parent}`;
    const { resolver } = await resolveMany(name, []).catch(() => ({ resolver: null }));
    return resolver ? ({ name, resolver, agent: a.evm } as any) : null;
  };
  for (const a of dead) {
    const known = family.nameOf(a.name);
    const info = known ?? (await guess(a));
    if (!info) continue;
    const r = await readAgent(info.name).catch(() => null);
    if (!r || r.texts?.status === "dead") continue;
    // a guessed name must really exist: a name never registered resolves through its parent's resolver with no records
    if (!known && r.texts?.status !== "alive") continue;
    console.log(`ENS: ${info.name} says ${r.texts?.status ?? "(no status)"}, died ${a.died} (${a.cause}) -> retire`);
    if (SEND) console.log("  ", await retireAgentName(info, String(a.cause ?? ""), { at: a.died ? new Date(a.died) : undefined }));
  }

  // 3. dead keys in the AGENT role
  const living = new Set(c.agents.filter((a) => !a.died).map((a) => a.evm.toLowerCase()));
  const stale = (await side.gov.agentWallets()).filter((w) => !living.has(w.toLowerCase()));
  console.log(`AGENT role: ${stale.length} key(s) of dead agents -> revoke`);
  if (SEND && stale.length) console.log("  ", await side.gov.removeAgents(stale as `0x${string}`[]));

  // 4. the colony name's description
  const colony = family.s.colony;
  if (colony) {
    const r = await readAgent(colony.name).catch(() => null);
    const now = r?.texts?.["agent-context"] ?? "";
    if (now !== CONTEXT) {
      console.log(`ENS: ${colony.name} agent-context is "${now.slice(0, 70)}" -> update`);
      if (SEND) console.log("  ", await setAgentRecords(colony as any, { context: CONTEXT }));
    }
  }
  console.log("done");
}

main().catch((e) => { console.error(e); process.exit(1); });

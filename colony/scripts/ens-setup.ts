/**
 * Give the colony its ENS name on Sepolia and name every living agent (subname under its parent,
 * ERC-8004 identity, signed account consent, payment preferences). Idempotent; run it once Sepolia
 * ETH is on SEPOLIA_KEY. Afterwards the engine names every newborn itself.
 *   npx tsx scripts/ens-setup.ts [--label agentoscolony]
 */
import { cfg } from "../src/config.ts";
import { Store, Keystore, alive } from "../src/colony/state.ts";
import { FamilyTree } from "../src/sepolia/family.ts";
import path from "node:path";

const label = process.argv.includes("--label") ? process.argv[process.argv.indexOf("--label") + 1] : "agentoscolony";
const c = new Store(cfg.DATA_DIR).load();
if (!c) throw new Error("no colony yet: run genesis first");
const keys = new Keystore(path.join(cfg.DATA_DIR, "keys.json"));
const tree = new FamilyTree();
if (!tree.ready) {
  const colony = await tree.setupColony(label);
  console.log("colony name", colony.name, "resolver", colony.resolver);
}
// parents first, so children land under them
const living = alive(c).sort((x, y) => x.gen - y.gen);
for (const a of living) {
  const info = await tree.onBirth(a, keys.get(a.id).split("|")[0], cfg.PUBLIC_URL);
  console.log(`${a.name} -> ${info.name} (ERC-8004 #${info.agentId ?? "?"})`);
}
console.log("names:", tree.summary());

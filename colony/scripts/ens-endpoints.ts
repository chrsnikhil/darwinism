// Point every living agent's ENS name at its public A2A card (ENSIP-26 agent-endpoint[web] and
// [a2a]): run once after the web deploy is live, with its URL. New births get these records by
// themselves once PUBLIC_URL is set in .env.
//   npx tsx scripts/ens-endpoints.ts https://<deploy>.vercel.app [engine-url] [--all] [--dry]
// --all: every named agent, the dead too (their cards keep their record); without the engine running,
// the agents come from the colony's saved state.
import { FamilyTree } from "../src/sepolia/family.ts";
import { readAgent, setAgentRecords } from "../src/sepolia/ens.ts";
import { Store } from "../src/colony/state.ts";
import { cfg } from "../src/config.ts";

const args = process.argv.slice(2).filter((x) => !x.startsWith("--"));
const ALL = process.argv.includes("--all"), DRY = process.argv.includes("--dry");
const base = (args[0] ?? process.env.PUBLIC_URL ?? "").replace(/\/$/, "");
const engine = args[1] ?? "http://localhost:8790";
if (!/^https:\/\//.test(base)) {
  console.error("usage: npx tsx scripts/ens-endpoints.ts https://<deploy>.vercel.app");
  process.exit(1);
}
// the card must answer before a name points at it
const s = (await fetch(`${engine}/state`).then((r) => r.json()).catch(() => null)) ??
  { agents: new Store(cfg.DATA_DIR).load()!.agents.map((a) => ({ name: a.name, alive: !a.died })) };
const family = new FamilyTree();
for (const a of (s.agents as any[]).filter((x) => ALL || x.alive)) {
  const info = family.nameOf(a.name);
  if (!info) {
    console.log(`..    ${a.name}: no ENS name yet`);
    continue;
  }
  const card = `${base}/agents/${a.name}/card.json`;
  const probe = await fetch(card).then((r) => r.status).catch(() => 0);
  if (probe !== 200) {
    console.log(`skip  ${info.name}: ${card} answered ${probe || "nothing"} (not in a roster yet?)`);
    continue;
  }
  const have = await readAgent(info.name, { texts: ["agent-endpoint[web]"] }).catch(() => null);
  if (have?.texts?.["agent-endpoint[web]"] === card) {
    console.log(`have  ${info.name}`);
    continue;
  }
  if (DRY) {
    console.log(`would ${info.name} -> ${card}`);
    continue;
  }
  const txs = await setAgentRecords(info, { endpoints: { web: card, a2a: card } });
  console.log(`ok    ${info.name} -> ${card} (${txs.length} tx)`);
}

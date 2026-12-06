// Point every living agent's ENS name at its public A2A card (ENSIP-26 agent-endpoint[web] and
// [a2a]): run once after the web deploy is live, with its URL. New births get these records by
// themselves once PUBLIC_URL is set in .env.
//   npx tsx scripts/ens-endpoints.ts https://<deploy>.vercel.app [engine-url]
import { FamilyTree } from "../src/sepolia/family.ts";
import { setAgentRecords } from "../src/sepolia/ens.ts";

const base = (process.argv[2] ?? process.env.PUBLIC_URL ?? "").replace(/\/$/, "");
const engine = process.argv[3] ?? "http://localhost:8790";
if (!/^https:\/\//.test(base)) {
  console.error("usage: npx tsx scripts/ens-endpoints.ts https://<deploy>.vercel.app");
  process.exit(1);
}
// the card must answer before a name points at it
const s = await (await fetch(`${engine}/state`)).json();
const family = new FamilyTree();
for (const a of (s.agents as any[]).filter((x) => x.alive)) {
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
  const txs = await setAgentRecords(info, { endpoints: { web: card, a2a: card } });
  console.log(`ok    ${info.name} -> ${card} (${txs.length} tx)`);
}

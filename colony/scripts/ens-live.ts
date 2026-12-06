// Resolve the living colony's ENS names on Sepolia right now, the way a judge's tools would: every
// alive agent's records through the Universal Resolver (proofs verified), plus the colony's own name.
//   npx tsx scripts/ens-live.ts [engine-url]
import { readAgent } from "../src/sepolia/ens.ts";

const j = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? v.toString() : v));

const engine = process.argv[2] ?? "http://localhost:8790";
const s = await (await fetch(`${engine}/state`)).json();
const agents = (s.agents as any[]).filter((a) => a.alive);
const colony = s.colony?.sepolia?.ensName ?? "agentoscolony.eth";

let missing = 0;
for (const a of agents) {
  if (!a.ens) {
    missing++;
    console.log(`..    ${a.name}: no name yet (queued)`);
    continue;
  }
  try {
    const v: any = await readAgent(a.ens, a.erc8004 ? { agentId: a.erc8004 } : {});
    const t = v.texts ?? {};
    const keys = Object.keys(t);
    console.log(`ok    ${a.ens}`);
    console.log(`        resolver ${v.resolver}; addr ${v.addr ?? "-"}; ${keys.length} text records: ${keys.join(", ")}`);
    console.log(`        view keys: ${Object.keys(v).join(", ")}`);
    if (t["agent-endpoint[web]"] || t["agent-endpoint"]) console.log(`        endpoint ${t["agent-endpoint[web]"] ?? t["agent-endpoint"]}`);
    if (v.accounts?.length || v.listed?.length) console.log(`        accounts ${j(v.accounts ?? v.listed)}`);
    if (v.paymentPreference || v.payment) console.log(`        payment ${j(v.paymentPreference ?? v.payment)}`);
  } catch (e) {
    console.log(`FAIL  ${a.ens}: ${(e as Error).message.slice(0, 160)}`);
  }
}
try {
  const v: any = await readAgent(colony);
  console.log(`ok    ${colony} (the colony): ${Object.keys(v.texts ?? {}).join(", ") || "no text records"}`);
} catch (e) {
  console.log(`FAIL  ${colony}: ${(e as Error).message.slice(0, 160)}`);
}
console.log(`${agents.length} alive, ${missing} still waiting for a name`);

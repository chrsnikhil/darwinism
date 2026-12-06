/**
 * Every answer ColonyLaws v2 gave in a race, read back from the colony's HCS log: births and deaths
 * it allowed (with the contract's rule) and the ones it refused. Writes docs/race-v2.json.
 *   npx tsx scripts/race-v2.ts <since ISO time>
 */
import fs from "node:fs";
import path from "node:path";

const TOPIC = "0.0.11729817";
const MIRROR = "https://testnet.mirrornode.hedera.com";
const since = process.argv[2] ?? new Date(Date.now() - 6 * 3600_000).toISOString();
const out = path.resolve(import.meta.dirname, "../../docs/race-v2.json");

const rows: any[] = [];
let next: string | null = `/api/v1/topics/${TOPIC}/messages?limit=100&order=asc&timestamp=gt:${(Date.parse(since) / 1000).toFixed(9)}`;
while (next) {
  const page: any = await (await fetch(MIRROR + next)).json();
  for (const m of page.messages ?? []) {
    if (m.chunk_info && m.chunk_info.number !== 1) continue;
    let e: any;
    try { e = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")); } catch { continue; }
    const v2 = e.v2 || e.by === "ColonyLaws v2";
    if (!v2 && !(e.kind === "season")) continue;
    rows.push({
      seq: m.sequence_number, at: e.at, kind: e.kind, agent: e.agent,
      what: e.kind === "birth" ? e.reason : e.kind === "death" ? e.cause : e.kind === "season" ? `${e.status}${e.winner ? `: ${e.winner} won (${(100 * e.edge).toFixed(1)}%)` : ""}` : e.what,
      answer: e.kind === "blocked" ? `refused: ${e.error ?? ""}` : e.kind === "death" ? `allowed, rule ${e.rule ?? "?"}` : e.kind === "birth" ? "allowed" : undefined,
      sepolia: typeof e.v2 === "string" ? e.v2 : e.link,
      hcs: `${MIRROR}/api/v1/topics/${TOPIC}/messages/${m.sequence_number}`,
    });
  }
  next = page.links?.next ?? null;
}
fs.writeFileSync(out, JSON.stringify({ topic: TOPIC, since, rows }, null, 2));
const v2rows = rows.filter((r) => r.kind !== "season");
console.log(`${v2rows.filter((r) => r.kind === "birth").length} births and ${v2rows.filter((r) => r.kind === "death").length} deaths allowed, ${v2rows.filter((r) => r.kind === "blocked").length} refused`);
for (const r of rows) console.log(`#${r.seq} ${r.kind} ${r.agent ?? ""}: ${r.what ?? ""} -> ${r.answer ?? ""} ${r.sepolia ?? ""}`);

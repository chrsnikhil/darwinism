/**
 * Proof anyone can check: read the colony's whole HCS log from the mirror node and write
 * docs/receipts.md (summary + every trade, sale, birth, death, approval and lesson, with links)
 * and docs/receipts.json. Reads public data only; works without the engine.
 *   npx tsx scripts/receipts.ts [--topic 0.0.N] [--network testnet]
 */
import fs from "node:fs";
import path from "node:path";
import { readTopic } from "../src/hedera/hcs.ts";
import { Store } from "../src/colony/state.ts";
import { cfg, ROOT } from "../src/config.ts";

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const state = new Store(cfg.DATA_DIR).load();
const topic = arg("topic") ?? state?.topics.colony;
const network = arg("network") ?? state?.network ?? "testnet";
if (!topic) throw new Error("no topic: pass --topic 0.0.N");
const scan = `https://hashscan.io/${network}`;
const txLink = (id?: string) => (id ? `[${id}](${scan}/transaction/${id.replace("@", "-").replace(/\.(\d+)$/, "-$1")})` : "");

const all: { seq: number; at: string; body: any }[] = [];
let since = 0;
for (;;) {
  const page = await readTopic(topic, since, 100);
  if (!page.length) break;
  all.push(...page);
  since = page.at(-1)!.seq;
  if (page.length < 100) break;
}
const by = (k: string) => all.filter((m) => m.body.kind === k);
const trades = by("trade"), sales = by("sale"), births = by("birth"), deaths = by("death"), approvals = by("approval"), antibodies = by("antibody"), decisions = by("decision");
const okTrades = trades.filter((t) => t.body.ok);

const lines: string[] = [];
lines.push(`# Receipts: the colony's own log`, "");
lines.push(`Read from HCS topic [${topic}](${scan}/topic/${topic}) on ${network}, ${all.length} messages, generated ${new Date().toISOString()}.`, "");
lines.push(`| What | Count |`, `|---|---|`);
lines.push(`| Decisions (by the LLM / by the genes) | ${decisions.length} (${decisions.filter((d) => d.body.by === "llm").length} / ${decisions.filter((d) => d.body.by === "genes").length}) |`);
lines.push(`| Swaps on SaucerSwap (succeeded / attempted) | ${okTrades.length} / ${trades.length} |`);
lines.push(`| x402 signal sales (to outsiders) | ${sales.length} (${sales.filter((s) => s.body.outsider).length}) |`);
lines.push(`| Births / deaths | ${births.length} / ${deaths.length} |`);
lines.push(`| Capital requests (approved / denied / pending) | ${approvals.filter((a) => a.body.status === "pending").length} (${approvals.filter((a) => a.body.status === "approved").length} / ${approvals.filter((a) => a.body.status === "denied").length}) |`);
lines.push(`| Lessons (immune memory) | ${antibodies.length} |`, "");

const table = (title: string, rows: string[][], head: string[]) => {
  if (!rows.length) return;
  lines.push(`## ${title}`, "", `| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`), "");
};
table("Trades", trades.map((t) => [t.body.at?.slice(0, 19) ?? "", t.body.agent, `${t.body.amount} ${t.body.from} -> ${t.body.out} ${t.body.to}`, t.body.ok ? "ok" : `failed: ${t.body.error ?? ""}`, txLink(t.body.tx)]), ["When", "Agent", "Swap", "Result", "Transaction"]);
table("Signal sales (x402)", sales.map((s) => [s.body.at?.slice(0, 19) ?? "", s.body.agent ?? "", s.body.buyer ?? "", s.body.outsider ? "outsider" : "colony", String(s.body.hbar), txLink(s.body.tx)]), ["When", "Seller", "Buyer", "Who", "HBAR", "Transaction"]);
table("Births", births.map((b) => [b.body.at?.slice(0, 19) ?? "", b.body.agent, b.body.species, `gen ${b.body.gen}`, (b.body.parents ?? []).join(", ") || b.body.reason, `[${b.body.account}](${scan}/account/${b.body.account})`]), ["When", "Agent", "Species", "Generation", "Parents / reason", "Account"]);
table("Deaths", deaths.map((d) => [d.body.at?.slice(0, 19) ?? "", d.body.agent, d.body.cause, String(d.body.energy ?? ""), `[${d.body.account}](${scan}/account/${d.body.account})`]), ["When", "Agent", "Cause", "Energy left", "Account"]);
table("Capital requests", approvals.map((a) => [a.body.at?.slice(0, 19) ?? "", a.body.agent, a.body.status, a.body.hbarValue ? `${a.body.hbarValue} HBAR` : "", a.body.reason ?? a.body.stakeKept ?? a.body.stakeReturned ?? "", a.body.scheduleId ? `[${a.body.scheduleId}](${scan}/schedule/${a.body.scheduleId})` : a.body.id ?? ""]), ["When", "Agent", "Status", "Capital", "Reason / stake", "Schedule"]);
table("Lessons", antibodies.map((a) => [a.body.at?.slice(0, 19) ?? "", a.body.agent, a.body.text, `${a.body.lossPct}%`]), ["When", "From", "Lesson", "Loss"]);

const docs = path.join(ROOT, "..", "docs");
fs.writeFileSync(path.join(docs, "receipts.md"), lines.join("\n"));
fs.writeFileSync(path.join(docs, "receipts.json"), JSON.stringify(all, null, 1));
console.log(`docs/receipts.md: ${all.length} messages, ${okTrades.length} swaps, ${sales.length} sales, ${births.length} births, ${deaths.length} deaths`);

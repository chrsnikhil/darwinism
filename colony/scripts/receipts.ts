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
const bank = trades.filter((t) => t.body.via === "colony bank");
const paperOnly = trades.filter((t) => t.body.via === "paper only");
const swaps = trades.filter((t) => t.body.via !== "colony bank" && t.body.via !== "paper only");
const laws = by("law"), blocked = by("blocked"), names = by("name");
const etherscan = (h?: string) => (h ? `[${h.slice(0, 10)}...](https://sepolia.etherscan.io/tx/${h})` : "");
// the names the setup script gave (before the engine named newborns itself) are in data/ens.json
const ensFile = path.join(cfg.DATA_DIR, "ens.json");
const ens = fs.existsSync(ensFile) ? JSON.parse(fs.readFileSync(ensFile, "utf8")) : null;
const named = new Set(names.map((n) => n.body.agent));
const ensRows = [
  ...names.map((n) => [n.body.at?.slice(0, 19) ?? "", n.body.agent ?? "", n.body.ens ?? "", n.body.erc8004 ? `#${n.body.erc8004}` : ""]),
  ...Object.entries(ens?.names ?? {}).filter(([agent]) => !named.has(agent)).map(([agent, v]: [string, any]) => ["setup", agent, v.name, v.agentId ? `#${v.agentId}` : ""]),
];

const lines: string[] = [];
lines.push(`# Receipts: the colony's own log`, "");
lines.push(`Read from HCS topic [${topic}](${scan}/topic/${topic}) on ${network}, ${all.length} messages, generated ${new Date().toISOString()}.`, "");
lines.push(`| What | Count |`, `|---|---|`);
lines.push(`| Decisions (by the LLM / by the genes) | ${decisions.length} (${decisions.filter((d) => d.body.by === "llm").length} / ${decisions.filter((d) => d.body.by === "genes").length}) |`);
lines.push(`| Swaps on SaucerSwap (succeeded / attempted) | ${swaps.filter((t) => t.body.ok).length} / ${swaps.length} |`);
lines.push(`| Paper-only trades (long evolution studies; no testnet swap sent) | ${paperOnly.length} |`);
lines.push(`| Meals from the colony bank (USDC for HBAR, treasury pays the fee) | ${bank.filter((t) => t.body.ok).length} |`);
lines.push(`| x402 signal sales (to outsiders) | ${sales.length} (${sales.filter((s) => s.body.outsider).length}) |`);
lines.push(`| Births / deaths | ${births.length} / ${deaths.length} |`);
lines.push(`| Capital requests: pending (approved / denied) | ${approvals.filter((a) => a.body.status === "pending").length} (${approvals.filter((a) => a.body.status === "approved").length} / ${approvals.filter((a) => a.body.status === "denied").length}) |`);
lines.push(`| Lessons (immune memory) | ${antibodies.length} |`);
lines.push(`| Sepolia: law changes proposed / set / cancelled | ${laws.filter((l) => l.body.status === "proposed").length} / ${laws.filter((l) => l.body.status === "set" && l.body.chain === "sepolia").length} / ${laws.filter((l) => l.body.status === "denied").length} |`);
lines.push(`| Sepolia: actions the Bloxchain account rejected | ${blocked.length} |`);
lines.push(`| ENS names given | ${ensRows.length} |`, "");
const starved = swaps.filter((t) => t.body.error === "INSUFFICIENT_PAYER_BALANCE").length;
if (starved) lines.push(`${starved} of the failed swaps are one bug: agents that had spent all their HBAR could not pay a swap's fee, and tried again every tick. The colony bank (USDC for HBAR, the treasury paying the fee) fixed it on 5 Dec 2026.`, "");

const table = (title: string, rows: string[][], head: string[]) => {
  if (!rows.length) return;
  lines.push(`## ${title}`, "", `| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`), "");
};
table("Trades", trades.map((t) => [t.body.at?.slice(0, 19) ?? "", t.body.agent, `${t.body.amount} ${t.body.from} -> ${t.body.out} ${t.body.to}`, t.body.via ?? "SaucerSwap", t.body.ok ? "ok" : `failed: ${t.body.error ?? ""}`, txLink(t.body.tx)]), ["When", "Agent", "Swap", "Where", "Result", "Transaction"]);
table("Signal sales (x402)", sales.map((s) => [s.body.at?.slice(0, 19) ?? "", s.body.agent ?? "", s.body.buyer ?? "", s.body.outsider ? "outsider" : "colony", String(s.body.hbar), txLink(s.body.tx)]), ["When", "Seller", "Buyer", "Who", "HBAR", "Transaction"]);
table("Births", births.map((b) => [b.body.at?.slice(0, 19) ?? "", b.body.agent, b.body.species, `gen ${b.body.gen}`, (b.body.parents ?? []).join(", ") || b.body.reason, `[${b.body.account}](${scan}/account/${b.body.account})`]), ["When", "Agent", "Species", "Generation", "Parents / reason", "Account"]);
table("Deaths", deaths.map((d) => [d.body.at?.slice(0, 19) ?? "", d.body.agent, d.body.cause, String(d.body.energy ?? ""), `[${d.body.account}](${scan}/account/${d.body.account})`]), ["When", "Agent", "Cause", "Energy left", "Account"]);
table("Capital requests", approvals.map((a) => [a.body.at?.slice(0, 19) ?? "", a.body.agent, a.body.status, a.body.hbarValue ? `${a.body.hbarValue} HBAR` : "", a.body.reason ?? a.body.stakeKept ?? a.body.stakeReturned ?? "", a.body.scheduleId ? `[${a.body.scheduleId}](${scan}/schedule/${a.body.scheduleId})` : a.body.id ?? ""]), ["When", "Agent", "Status", "Capital", "Reason / stake", "Schedule"]);
table("Laws (Sepolia, Bloxchain time-lock)", laws.filter((l) => l.body.chain === "sepolia").map((l) => [l.body.at?.slice(0, 19) ?? "", l.body.agent ?? "", `${l.body.key} ${l.body.from} -> ${l.body.to}`, l.body.status, l.body.by ?? "", etherscan(l.body.tx)]), ["When", "Agent", "Law", "Status", "By", "Transaction"]);
table("Rejected on-chain (Sepolia)", blocked.map((b) => [b.body.at?.slice(0, 19) ?? "", b.body.agent ?? "", b.body.what ?? "", b.body.error ?? "", etherscan(b.body.tx)]), ["When", "Agent", "Tried to", "Error", "Transaction"]);
if (ens?.colony) lines.push(`The colony's ENS name: \`${ens.colony.name}\` (Sepolia, ENSv2).`, "");
table("ENS names (Sepolia)", ensRows, ["When", "Agent", "Name", "ERC-8004"]);
table("Lessons", antibodies.map((a) => [a.body.at?.slice(0, 19) ?? "", a.body.agent, a.body.text, `${a.body.lossPct}%`]), ["When", "From", "Lesson", "Loss"]);

const docs = path.join(ROOT, "..", "docs");
fs.writeFileSync(path.join(docs, "receipts.md"), lines.join("\n"));
fs.writeFileSync(path.join(docs, "receipts.json"), JSON.stringify(all, null, 1));
console.log(`docs/receipts.md: ${all.length} messages, ${okTrades.length} swaps, ${sales.length} sales, ${births.length} births, ${deaths.length} deaths`);

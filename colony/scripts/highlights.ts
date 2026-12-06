/**
 * The colony's good moments, with proof: read the whole HCS log from the mirror node and write
 * docs/HIGHLIGHTS.md, the moments where the agents behaved as they should. Each moment links to
 * its message on the colony topic (the mirror node's own record of it) and, where there is one, the
 * transaction on HashScan or Etherscan. Public data only; works without the engine. Re-run any time:
 *   npx tsx scripts/highlights.ts
 */
import fs from "node:fs";
import path from "node:path";
import { readTopic } from "../src/hedera/hcs.ts";
import { Store } from "../src/colony/state.ts";
import { cfg, ROOT } from "../src/config.ts";

const state = new Store(cfg.DATA_DIR).load();
const topic = state?.topics.colony ?? "0.0.11729817";
const network = state?.network ?? "testnet";
const mirror = `https://${network}.mirrornode.hedera.com/api/v1`;
const scan = `https://hashscan.io/${network}`;

const all: { seq: number; at: string; body: any }[] = [];
let since = 0;
for (;;) {
  const page = await readTopic(topic, since, 100);
  if (!page.length) break;
  all.push(...page);
  since = page.at(-1)!.seq;
  if (page.length < 100) break;
}

const msg = (m: { seq: number }) => `[HCS #${m.seq}](${mirror}/topics/${topic}/messages/${m.seq})`;
const hTx = (id?: string) => (id ? `[tx](${scan}/transaction/${String(id).replace("@", "-").replace(/\.(\d+)$/, "-$1")})` : "");
const eTx = (h?: string) => (h && /^0x[0-9a-fA-F]{64}$/.test(h) ? `[Etherscan](https://sepolia.etherscan.io/tx/${h})` : "");
const acct = (id?: string) => (id ? `[${id}](${scan}/account/${id})` : "");
const ensApp = (n?: string) => (n ? `[${n}](https://sepolia.app.ens.domains/${n})` : "");
const when = (b: any, m: any) => String(b.at ?? new Date(Number(String(m.at).split(".")[0]) * 1000).toISOString()).slice(0, 16).replace("T", " ");
const pct = (x: number) => `${x >= 0 ? "+" : ""}${(100 * x).toFixed(1)}%`;
const by = (k: string) => all.filter((m) => m.body.kind === k);

const names = new Map<string, any>(by("name").map((m) => [m.body.agent, m.body]));
const births = new Map<string, any>(by("birth").map((m) => [m.body.agent, { ...m.body, seq: m.seq }]));
const nameOf = (a: string) => (names.get(a)?.ens ? ` (${ensApp(names.get(a).ens)})` : "");

type Row = { at: string; text: string; proof: string };
const section = (title: string, intro: string, rows: Row[], cap = 40) => {
  const out = [`## ${title}`, "", intro, ""];
  if (!rows.length) return [...out, "_None yet._", ""];
  out.push("| When (UTC) | What happened | Proof |", "|---|---|---|");
  for (const r of rows.slice(-cap).reverse()) out.push(`| ${r.at} | ${r.text.replace(/\|/g, "/")} | ${r.proof} |`);
  if (rows.length > cap) out.push("", `_and ${rows.length - cap} earlier ones in the log._`);
  return [...out, ""];
};

const seasonWins: Row[] = by("season").filter((m) => m.body.status === "ends" && m.body.winner).map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.winner}** won the season, ${pct(m.body.edge ?? 0)} over just holding that season${nameOf(m.body.winner)}`,
  proof: msg(m),
}));
const crossBirths: Row[] = by("birth").filter((m) => /crossed with|won the season|grew its book|a newcomer, a variation/.test(String(m.body.reason))).map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.agent}** born, generation ${m.body.gen}: ${m.body.reason}${nameOf(m.body.agent)}`,
  proof: `${msg(m)} ${acct(m.body.account)}`,
}));
const deaths: Row[] = by("death").filter((m) => !/retired: a new season/.test(String(m.body.cause))).map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.agent}** died: ${m.body.cause}`,
  proof: `${msg(m)} ${acct(m.body.account)}`,
}));
const goodTrades = by("trade").filter((m) => m.body.ok && m.body.via !== "paper only" && m.body.tx).map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.agent}** swapped ${m.body.amount} ${m.body.from} for ${m.body.out} ${m.body.to} on ${m.body.via ?? "SaucerSwap"} at $${Number(m.body.price ?? 0).toFixed(4)}${m.body.paper?.vsHold !== undefined ? `; its book then ${pct(m.body.paper.vsHold)} vs holding` : ""}`,
  proof: `${msg(m)} ${hTx(m.body.tx)}`,
}));
const brain: Row[] = by("decision").filter((m) => m.body.by === "llm" && /veto|smaller|shrink|too risky|instead of/i.test(String(m.body.reason))).map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.agent}**'s genes said ${m.body.genes}; the LLM decided ${m.body.action}: "${String(m.body.reason).slice(0, 140)}"`,
  proof: msg(m),
}));
const sales: Row[] = by("sale").filter((m) => m.body.tx).map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.agent ?? "News Reader"}** sold its read for ${m.body.hbar} HBAR to ${m.body.buyer ?? "?"} (${m.body.outsider ? "**an outsider**" : "insider"})`,
  proof: `${msg(m)} ${hTx(m.body.tx)}`,
}));
const laws: Row[] = by("law").map((m) => ({
  at: when(m.body, m),
  text: `law ${m.body.key ?? ""} ${m.body.from ?? ""} -> ${m.body.to ?? ""}: ${m.body.status}${m.body.by ? ` (by ${m.body.by})` : ""}${m.body.reason ? `: "${String(m.body.reason).slice(0, 100)}"` : ""}`,
  proof: `${msg(m)} ${eTx(m.body.tx)}`,
}));
const blocked: Row[] = by("blocked").map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.agent}** ${m.body.what}: rejected on-chain (${String(m.body.error ?? "").slice(0, 60)})`,
  proof: `${msg(m)} ${eTx(m.body.tx)}`,
}));
const ens: Row[] = by("name").map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.agent}** named ${ensApp(m.body.ens)}${m.body.erc8004 ? `, ERC-8004 identity #${m.body.erc8004}` : ""}`,
  proof: msg(m),
}));
const identities: Row[] = by("identity").map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.agent}** registered its own ERC-8004 identity on Hedera, agentId ${m.body.agentId}, owned by its own address; HCS-14 \`${String(m.body.uaid).split(";")[0].slice(0, 28)}...\``,
  proof: `${msg(m)} ${m.body.link ? `[HashScan](${m.body.link})` : ""}`,
}));
const sealed: Row[] = by("signal").filter((m) => m.body.sealed && m.body.revealed).map((m) => ({
  at: when(m.body, m),
  text: `**${m.body.agent}** published a sealed read (sha256 ${String(m.body.hash).slice(0, 12)}...) and revealed its previous one: score ${m.body.revealed.score}, "${String(m.body.revealed.why).slice(0, 110)}"`,
  proof: msg(m),
}));

const lines = [
  "# Highlights: the colony behaving as it should, with proof",
  "",
  `Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC from the colony's HCS topic [${topic}](${scan}/topic/${topic}) (${all.length.toLocaleString("en-US")} messages) by \`colony/scripts/highlights.ts\`. Every "HCS #" link is the mirror node's own record of that message; "tx" links are the transactions on HashScan (Hedera) or Etherscan (Sepolia). Races replay real HBAR history; in paper-only races the trades are on the paper book only, and births, deaths, names and laws are still real transactions.`,
  "",
  ...section("Seasons won", "The agent furthest ahead of just holding in a season (by 1% or more). Winners change with the market.", seasonWins),
  ...section("Births that selection earned", "A season's winner (ahead over its life too) has a child crossed with the runner-up; a book up 6% and ahead of holding has one. (Until 6 Dec, a season nobody won also brought in a newcomer, a variation on its best trader.)", crossBirths),
  ...section("Deaths that selection decided", "Broke (15% down), outcompeted (6% behind holding), or last of a full colony's season (until 6 Dec, also making room after three seasons without a trade). The account is deleted and its HBAR goes home to the treasury.", deaths),
  ...section("Real swaps on SaucerSwap", "Each agent's own account, on Hedera testnet; each is also filled on its paper book at the real HBAR price.", goodTrades, 25),
  ...section("The brain at work", "The genes propose; the LLM may confirm, shrink or veto, never open a trade, and says why.", brain, 25),
  ...section("Sales over x402", "News Reader's read, paid into its own account. Outsiders are buyers that are not the colony's own accounts.", sales, 25),
  ...section("Sealed reads, revealed", "Each read goes on the log sealed with its hash and is revealed with the next one: what buyers got is auditable.", sealed, 10),
  ...section("Laws", "Agents propose; the Bloxchain governed account holds the change under a time-lock until the owner approves or denies it.", laws),
  ...section("Cheats the chain refused", "The colony's rules live in ColonyLaws on Sepolia, written only through the Bloxchain account.", blocked),
  ...section("Identities on Hedera", "Every agent registers itself on Hedera testnet's ERC-8004 IdentityRegistry, signed by its own key and paid from its own HBAR, with an HCS-14 Universal Agent ID in its registration file.", identities, 30),
  ...section("Names", "Every agent's ENSv2 name on Sepolia, nested under its parent's, with its ERC-8004 identity.", ens, 30),
];
const out = path.join(ROOT, "..", "docs", "HIGHLIGHTS.md");
fs.writeFileSync(out, lines.join("\n") + "\n");
console.log(`wrote ${out}: ${seasonWins.length} season wins, ${crossBirths.length} earned births, ${deaths.length} deaths, ${goodTrades.length} swaps, ${brain.length} brain calls, ${sales.length} sales, ${laws.length} law events, ${blocked.length} refusals, ${ens.length} names, ${identities.length} Hedera identities`);

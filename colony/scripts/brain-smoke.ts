// One real decision and one news read through the configured brain (BRAIN in .env), to check the
// key and the model before a run. Prints what the model chose and its reason; spends a few tokens.
//   npx tsx scripts/brain-smoke.ts
import { makeLLM } from "../src/llm.ts";
import { decide, scoreNews } from "../src/brain.ts";
import { propose } from "../src/policy.ts";
import { randomGenes } from "../src/genome.ts";
import { rng } from "../src/rng.ts";
import { fetchHistory } from "../src/market/prices.ts";

const llm = await makeLLM();
if (!llm) throw new Error("no brain: set BRAIN and its key in .env");
console.log("brain:", llm.name);
const candles = (await fetchHistory(3)).slice(-48);
const price = candles.at(-1)!.c;
const genes = { ...randomGenes(rng(7)), trigger: 0.5 };
const news = await scoreNews(llm, ["Hedera council approves network upgrade", "Crypto markets slide as bitcoin dips below key level"]);
console.log("news:", news);
const pos = { hbar: 10, usd: 0.5 };
const proposal = propose(genes, candles, pos, news.score);
const t0 = Date.now();
const d = await decide(llm, { name: "watcher-test", species: "watcher", genes, proposal, news, position: pos, price, antibodies: [] });
console.log(`decision in ${Date.now() - t0} ms:`, { action: d.action, size: +d.size.toFixed(3), by: d.by, reason: d.reason });

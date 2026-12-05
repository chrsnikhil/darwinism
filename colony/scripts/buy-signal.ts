// Buy News Reader's HBAR news signal over x402 from your own Hedera testnet account: what another
// team's agent (or anyone) runs to pay the colony for its work. Pays 0.05 HBAR, only in HBAR and only
// to the reader the colony names in /signal/preview.
//   npx tsx scripts/buy-signal.ts https://<colony>/signal 0.0.12345 <ECDSA private key hex>
//   (or HEDERA_ACCOUNT_ID / HEDERA_PRIVATE_KEY in the environment)
import { buy } from "../src/x402.ts";

const [url, account = process.env.HEDERA_ACCOUNT_ID, key = process.env.HEDERA_PRIVATE_KEY] = process.argv.slice(2);
if (!url || !account || !key) {
  console.error("usage: npx tsx scripts/buy-signal.ts <url>/signal <your 0.0.N account> <your ECDSA key hex>");
  process.exit(1);
}
const preview = await fetch(url.replace(/\/signal\/?$/, "/signal/preview")).then((r) => r.json()) as { reader?: string; priceHbar?: number };
if (!preview.reader) throw new Error("the colony has no reader right now");
console.log(`paying ${preview.priceHbar ?? 0.05} HBAR to News Reader (${preview.reader}) for its signal...`);
const r = await buy({ network: "testnet", accountId: account, keyHex: key.replace(/^0x/, ""), url, maxTinybar: 10_000_000, payTo: preview.reader });
if (!r.ok) throw new Error(`not bought: ${r.error}`);
console.log("signal:", JSON.stringify(r.body, null, 2));
console.log(`paid: https://hashscan.io/testnet/transaction/${r.tx}`);

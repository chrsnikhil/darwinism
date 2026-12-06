// Buy Darwinism News Reader's HBAR news signal over x402, from YOUR OWN Hedera testnet account.
// 0.05 HBAR, paid straight to the reader agent's own account; settled by the public facilitator.
//
//   npm i @x402/core@2.30.0 @x402/hedera@2.30.0
//   node buy-signal.mjs https://<colony>/signal <your 0.0.N account> <your ECDSA private key hex>
//
// Safety: it pays only in HBAR, only to the reader the colony names at /signal/preview, and never
// more than 0.1 HBAR.
import { x402Client } from "@x402/core/client";
import { x402HTTPClient } from "@x402/core/http";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";

const [url, account = process.env.HEDERA_ACCOUNT_ID, key = process.env.HEDERA_PRIVATE_KEY] = process.argv.slice(2);
if (!url || !account || !key) {
  console.error("usage: node buy-signal.mjs https://<colony>/signal <your 0.0.N account> <your ECDSA private key hex>");
  process.exit(1);
}
const MAX = 10_000_000n; // 0.1 HBAR
const network = "hedera:testnet";

const preview = await (await fetch(url.replace(/\/signal\/?$/, "/signal/preview"))).json();
if (!preview.reader) throw new Error("the colony has no reader alive right now");
console.log(`paying ${preview.priceHbar} HBAR to ${preview.agent} (${preview.reader}) for its read of the news...`);

const signer = createClientHederaSigner(account, PrivateKey.fromStringECDSA(key.replace(/^0x/, "")), { network });
const client = new x402HTTPClient(x402Client.fromConfig({
  schemes: [{ network, client: new ExactHederaScheme(signer) }],
  spendControls: { allowedAssets: [{ network, asset: "0.0.0", maxAmountPerPayment: String(MAX) }] },
  policies: [(_v, reqs) => reqs.filter((r) => r.asset === "0.0.0" && r.payTo === preview.reader && BigInt(r.amount ?? r.maxAmountRequired ?? 0) <= MAX)],
}));

const first = await fetch(url);
if (first.status !== 402) throw new Error(`expected 402 Payment Required, got ${first.status}`);
const required = client.getPaymentRequiredResponse((n) => first.headers.get(n), await first.json().catch(() => undefined));
const paid = await fetch(url, { headers: client.encodePaymentSignatureHeader(await client.createPaymentPayload(required)) });
if (!paid.ok) throw new Error(`not bought: ${paid.status} ${(await paid.text()).slice(0, 200)}`);
const settle = client.getPaymentSettleResponse((n) => paid.headers.get(n));
console.log(JSON.stringify(await paid.json(), null, 2));
console.log(`paid: https://hashscan.io/testnet/transaction/${settle.transaction}`);

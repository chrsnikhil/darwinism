import type { IncomingMessage, ServerResponse } from "node:http";
import { x402ResourceServer, HTTPFacilitatorClient } from "@x402/core/server";
import { x402HTTPResourceServer, x402HTTPClient } from "@x402/core/http";
import { x402Client } from "@x402/core/client";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme as ServerScheme } from "@x402/hedera/exact/server";
import { ExactHederaScheme as ClientScheme } from "@x402/hedera/exact/client";

/** facilitators that settle `exact` on Hedera (checked live: both list hedera:testnet) */
export const FACILITATORS = {
  testnet: ["https://x402.org/facilitator", "https://api.testnet.blocky402.com"],
  mainnet: ["https://api.blocky402.com"],
};

export type Sale = { payer?: string; tx?: string; amount: string; network: string };

/**
 * News Reader's paid endpoint. The price is in HBAR (asset 0.0.0, tinybars) so any Hedera agent
 * can pay without holding a stablecoin. `payTo` is resolved per request: the living reader.
 */
export async function makePaywall(o: { network: "testnet" | "mainnet"; path: string; priceTinybar: number; payTo: () => string | null; description: string }) {
  const network = `hedera:${o.network}` as const;
  const facilitators = FACILITATORS[o.network].map((url) => new HTTPFacilitatorClient({ url }));
  const server = new x402ResourceServer(facilitators).register("hedera:*", new ServerScheme());
  const http = new x402HTTPResourceServer(server, {
    [`GET ${o.path}`]: {
      accepts: {
        scheme: "exact",
        network,
        payTo: (() => o.payTo() ?? "0.0.0") as any,
        price: { amount: String(o.priceTinybar), asset: "0.0.0" },
      },
      description: o.description,
      mimeType: "application/json",
    },
  } as any);
  await http.initialize();

  /** serve `produce()` behind the paywall; `onSale` hears about every settled payment */
  return async function handle(req: IncomingMessage, res: ServerResponse, produce: () => Promise<object>, onSale: (s: Sale) => void) {
    if (!o.payTo()) {
      res.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ error: "no News Reader is alive to sell this" }));
      return;
    }
    const url = new URL(req.url ?? "/", "http://local");
    const header = (n: string) => {
      const v = req.headers[n.toLowerCase()];
      return Array.isArray(v) ? v[0] : v;
    };
    const adapter = {
      getHeader: header,
      getMethod: () => req.method ?? "GET",
      getPath: () => url.pathname,
      getUrl: () => url.toString(),
      getAcceptHeader: () => header("accept") ?? "application/json",
      getUserAgent: () => header("user-agent") ?? "",
      getQueryParams: () => Object.fromEntries(url.searchParams),
    };
    const result = await http.processHTTPRequest({
      adapter, path: url.pathname, method: req.method ?? "GET",
      paymentHeader: header("payment-signature") ?? header("x-payment"),
    });
    if (result.type === "payment-error") {
      const r = result.response;
      res.writeHead(r.status, { "content-type": "application/json", ...r.headers }).end(typeof r.body === "string" ? r.body : JSON.stringify(r.body ?? {}));
      return;
    }
    const body = await produce();
    if (result.type === "no-payment-required") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
      return;
    }
    const settled = await http.processSettlement(result.paymentPayload, result.paymentRequirements, result.declaredExtensions);
    if (!settled.success) {
      const r = settled.response;
      res.writeHead(r.status, { "content-type": "application/json", ...r.headers }).end(JSON.stringify(r.body ?? { error: settled.errorReason }));
      return;
    }
    onSale({ payer: (settled as any).payer, tx: settled.transaction, amount: result.paymentRequirements.amount, network: String(result.paymentRequirements.network) });
    res.writeHead(200, { "content-type": "application/json", ...settled.headers }).end(JSON.stringify(body));
  };
}

/** An agent buys a paid resource with its own account: request, 402, sign, pay, read. */
export async function buy(o: { network: "testnet" | "mainnet"; accountId: string; keyHex: string; url: string; maxTinybar: number; payTo: string }): Promise<{ ok: boolean; body?: any; tx?: string; error?: string }> {
  const signer = createClientHederaSigner(o.accountId, PrivateKey.fromStringECDSA(o.keyHex), { network: `hedera:${o.network}` } as any);
  const core = x402Client.fromConfig({
    schemes: [{ network: `hedera:${o.network}` as any, client: new ClientScheme(signer) }],
    spendControls: { allowedAssets: [{ network: `hedera:${o.network}` as any, asset: "0.0.0", maxAmountPerPayment: String(o.maxTinybar) }] },
    // pay only HBAR, only to the reader we expect: never a token, never a stranger
    policies: [(_v: unknown, reqs: any[]) => reqs.filter((r) => r.asset === "0.0.0" && r.payTo === o.payTo && BigInt(r.amount ?? r.maxAmountRequired ?? 0) <= BigInt(o.maxTinybar))],
  } as any);
  const client = new x402HTTPClient(core);
  try {
    const first = await fetch(o.url, { signal: AbortSignal.timeout(20_000) });
    if (first.status !== 402) return { ok: false, error: first.ok ? "nothing to pay (the endpoint is free)" : `${first.status}` };
    const required = client.getPaymentRequiredResponse((n) => first.headers.get(n), await first.json().catch(() => undefined));
    const payload = await client.createPaymentPayload(required);
    const paid = await fetch(o.url, { headers: client.encodePaymentSignatureHeader(payload), signal: AbortSignal.timeout(45_000) });
    if (!paid.ok) return { ok: false, error: `${paid.status} ${(await paid.text()).slice(0, 160)}` };
    const settle = client.getPaymentSettleResponse((n) => paid.headers.get(n));
    return { ok: true, body: await paid.json(), tx: settle.transaction };
  } catch (e) {
    return { ok: false, error: (e as Error).message.slice(0, 200) };
  }
}

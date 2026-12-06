// GET /signal: News Reader's latest read of the crypto news for HBAR, sold over x402 for 0.05 HBAR,
// paid on Hedera straight into the living reader's own account (asset 0.0.0, tinybars). What it
// serves is exactly what the reader published on the colony topic; the payment settles through a
// public facilitator, so this works with the colony's engine offline.
import { x402ResourceServer, HTTPFacilitatorClient } from "@x402/core/server";
import { x402HTTPResourceServer } from "@x402/core/http";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import crypto from "node:crypto";
import { latest, hashscan, NETWORK, TOPIC, CORS } from "./_hcs.js";

/** open the reader's sealed read (AES-256-GCM under SIGNAL_KEY, as colony/src/seal.ts seals it) */
function openSealed(s, keyHex) {
  const d = crypto.createDecipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), Buffer.from(s.iv, "base64"));
  d.setAuthTag(Buffer.from(s.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(s.data, "base64")), d.final()]).toString("utf8");
}

const FACILITATORS = {
  testnet: ["https://x402.org/facilitator", "https://api.testnet.blocky402.com"],
  mainnet: ["https://api.blocky402.com"],
};
const DEFAULT_PRICE = 5_000_000; // 0.05 HBAR
const PATH = "/signal";

let server = null;
let current = { payTo: null, price: DEFAULT_PRICE };

async function paywall() {
  if (server) return server;
  const facilitators = FACILITATORS[NETWORK].map((url) => new HTTPFacilitatorClient({ url }));
  const core = new x402ResourceServer(facilitators).register("hedera:*", new ExactHederaScheme());
  const http = new x402HTTPResourceServer(core, {
    [`GET ${PATH}`]: {
      accepts: {
        scheme: "exact",
        network: `hedera:${NETWORK}`,
        payTo: () => current.payTo ?? "0.0.0",
        price: { amount: String(current.price), asset: "0.0.0" },
      },
      description: "Darwinism News Reader: a score from -1 to 1 for what the latest crypto headlines mean for HBAR over the next hours, with its reason and the headlines it read. Paid to the reader's own Hedera account.",
      mimeType: "application/json",
    },
  });
  await http.initialize();
  server = http;
  return http;
}

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...CORS, ...headers });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
};

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return send(res, 204, "");
  let sig;
  try {
    // only real reads: a failed one (an engine before 5 Dec published those too) is skipped
    sig = await latest("signal", { where: (e) => !!e.sealed || (typeof e.why === "string" && !e.why.startsWith("news unreadable") && Array.isArray(e.headlines) && e.headlines.length > 0) });
  } catch (e) {
    return send(res, 502, { error: `could not read the colony log: ${e.message}` });
  }
  if (!sig || !sig.account) return send(res, 503, { error: "no News Reader has published a signal yet" });
  // pay a reader that is alive: the newest roster says who is (a reader can die between reads, and
  // a dead agent's account is deleted)
  const roster = await latest("roster").catch(() => null);
  const living = roster ? (roster.agents || []).filter((a) => a.species === "reader") : [];
  const payee = !roster || living.some((a) => a.account === sig.account) ? { account: sig.account, agent: sig.agent } : living[0] && { account: living[0].account, agent: living[0].name };
  if (!payee) return send(res, 503, { error: "no News Reader is alive to sell this right now" });
  sig = { ...sig, account: payee.account, agent: payee.agent };
  current = { payTo: sig.account, price: Number(sig.priceTinybar) || DEFAULT_PRICE };
  // free: who to pay and how much, as the colony engine's /signal/preview answers
  if (new URL(req.url || PATH, "https://x").searchParams.has("preview")) {
    return send(res, 200, { reader: sig.account, agent: sig.agent, at: sig.at, priceHbar: current.price / 1e8 });
  }

  // the read itself, opened before anyone pays: a deploy that cannot open it does not sell it
  let read;
  if (sig.sealed) {
    const key = process.env.SIGNAL_KEY || "";
    if (!/^[0-9a-fA-F]{64}$/.test(key)) return send(res, 503, { error: "this deploy cannot open the reader's sealed signal (SIGNAL_KEY is not set)" });
    try {
      read = JSON.parse(openSealed(sig.sealed, key));
    } catch {
      return send(res, 500, { error: "the reader's sealed signal did not open with this deploy's key" });
    }
  } else {
    read = { score: sig.score, why: sig.why, headlines: sig.headlines, at: sig.at };
  }

  const http = await paywall();
  const url = new URL(req.url || PATH, `https://${req.headers.host || "localhost"}`);
  const header = (n) => {
    const v = req.headers[n.toLowerCase()];
    return Array.isArray(v) ? v[0] : v;
  };
  const adapter = {
    getHeader: header,
    getMethod: () => req.method || "GET",
    getPath: () => PATH,
    getUrl: () => url.toString(),
    getAcceptHeader: () => header("accept") || "application/json",
    getUserAgent: () => header("user-agent") || "",
    getQueryParams: () => Object.fromEntries(url.searchParams),
  };
  const result = await http.processHTTPRequest({
    adapter, path: PATH, method: req.method || "GET",
    paymentHeader: header("payment-signature") || header("x-payment"),
  });
  if (result.type === "payment-error") {
    const r = result.response;
    return send(res, r.status, r.body ?? {}, r.headers);
  }
  const body = {
    reader: sig.agent,
    account: sig.account,
    ...read,
    // sealed on the log: its SHA-256 there is the hash of JSON.stringify({score, why, headlines, at})
    // of this read, and the read itself is revealed in the clear with the reader's next one
    published: { topic: TOPIC, sequence: sig.seq, sealed: !!sig.sealed, hash: sig.hash, link: hashscan(`topic/${TOPIC}`) },
  };
  if (result.type === "no-payment-required") return send(res, 200, body);
  const settled = await http.processSettlement(result.paymentPayload, result.paymentRequirements, result.declaredExtensions);
  if (!settled.success) {
    const r = settled.response;
    return send(res, r.status, r.body ?? { error: settled.errorReason }, r.headers);
  }
  return send(res, 200, { ...body, paid: { tx: settled.transaction, link: hashscan(`transaction/${settled.transaction}`) } }, settled.headers);
}

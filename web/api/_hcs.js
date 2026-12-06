// The colony's public log, read from the Hedera mirror node: the serverless functions build
// everything they serve from it, so the web deploy works whether or not the engine is online.
import { decodeMirror } from "../colony.js";

export const NETWORK = process.env.COLONY_NETWORK || "testnet";
export const TOPIC = process.env.COLONY_TOPIC || "0.0.11729817";
const MIRROR = NETWORK === "mainnet" ? "https://mainnet.mirrornode.hedera.com" : "https://testnet.mirrornode.hedera.com";

/** the newest event of `kind` on the colony topic, reading back at most `pages` pages of 100 */
export async function latest(kind, { pages = 8, where = () => true } = {}) {
  let url = `${MIRROR}/api/v1/topics/${TOPIC}/messages?order=desc&limit=100`;
  let pending = [];
  for (let i = 0; i < pages && url; i++) {
    const r = await fetch(url, { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(`mirror node: HTTP ${r.status}`);
    const page = await r.json();
    const { events, pending: rest } = decodeMirror([...(page.messages || []), ...pending]);
    pending = rest;
    const hit = events.filter((e) => e.kind === kind && where(e)).at(-1);
    if (hit) return hit;
    url = page.links && page.links.next ? `${MIRROR}${page.links.next}` : null;
  }
  return null;
}

export const hashscan = (path) => `https://hashscan.io/${NETWORK}/${path}`;

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, payment-signature, x-payment",
  "access-control-expose-headers": "payment-required, payment-response, x-payment-response",
};

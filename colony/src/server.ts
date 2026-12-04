import http from "node:http";
import type { ColonyEvent } from "./events.ts";

/** what the HTTP layer needs from the engine (the real Engine, or a fake in tests) */
export type EngineLike = {
  view(): unknown;
  events: { recent: ColonyEvent[]; on(e: "event", f: (ev: ColonyEvent) => void): unknown; off(e: "event", f: (ev: ColonyEvent) => void): unknown };
  approve(id: string): Promise<unknown>;
  deny(id: string): Promise<unknown>;
  genesis?(o: object): Promise<unknown>;
  proposeLaw?(key: string, value: number): Promise<unknown>;
  signalPreview(): object;
  signal(): Promise<object>;
  rogue?(agent: string): Promise<unknown>;
};

export type Paywall = (req: http.IncomingMessage, res: http.ServerResponse, produce: () => Promise<object>, onSale: (s: any) => void) => Promise<void>;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, payment-signature, x-payment",
  "access-control-expose-headers": "payment-required, payment-response, x-payment-response",
};

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", ...CORS }).end(JSON.stringify(body));
}

async function readBody(req: http.IncomingMessage): Promise<any> {
  let s = "";
  for await (const chunk of req) s += chunk;
  if (s.length > 20_000) throw new Error("body too large");
  return s ? JSON.parse(s) : {};
}

/**
 * The engine's API: state, a live event stream (SSE), the owner's approve / deny, genesis, law
 * proposals, and News Reader's signal (paid over x402 when a paywall is given).
 */
export function createServer(engine: EngineLike, o: { paywall?: Paywall; onSale?: (s: any) => void; ownerToken?: string } = {}) {
  /** owner actions need the owner's token (Authorization: Bearer <OWNER_TOKEN>); reads stay public */
  const isOwner = (req: http.IncomingMessage) => !o.ownerToken || req.headers.authorization === `Bearer ${o.ownerToken}`;
  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://local");
    const p = url.pathname;
    try {
      if (req.method === "POST" && !isOwner(req)) return json(res, 401, { error: "owner token required" });
      if (req.method === "OPTIONS") return void res.writeHead(204, CORS).end();
      if (req.method === "GET" && p === "/health") return json(res, 200, { ok: true });
      if (req.method === "GET" && p === "/state") return json(res, 200, engine.view());
      if (req.method === "GET" && p === "/events") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", ...CORS });
        const since = Number(url.searchParams.get("last") ?? 50);
        for (const e of engine.events.recent.slice(-since)) res.write(`event: ${e.kind}\ndata: ${JSON.stringify(e)}\n\n`);
        const send = (e: ColonyEvent) => res.write(`event: ${e.kind}\ndata: ${JSON.stringify(e)}\n\n`);
        engine.events.on("event", send);
        const ping = setInterval(() => res.write(": ping\n\n"), 20_000);
        req.on("close", () => { engine.events.off("event", send); clearInterval(ping); });
        return;
      }
      const m = p.match(/^\/(approve|deny)\/([\w.\-]+)$/);
      if (req.method === "POST" && m) {
        try {
          const r = await (m[1] === "approve" ? engine.approve(m[2]) : engine.deny(m[2]));
          return json(res, 200, r);
        } catch (e) {
          return json(res, /no such/.test((e as Error).message) ? 404 : 500, { error: (e as Error).message });
        }
      }
      if (req.method === "POST" && p === "/genesis" && engine.genesis) return json(res, 200, await engine.genesis(await readBody(req)));
      if (req.method === "POST" && p === "/laws" && engine.proposeLaw) {
        const b = await readBody(req);
        return json(res, 200, await engine.proposeLaw(String(b.key), Number(b.value)));
      }
      const rogue = p.match(/^\/demo\/rogue\/([\w-]+)$/);
      if (req.method === "POST" && rogue && engine.rogue) return json(res, 200, await engine.rogue(rogue[1]));
      if (req.method === "GET" && p === "/signal/preview") return json(res, 200, engine.signalPreview());
      if (req.method === "GET" && p === "/signal") {
        if (!o.paywall) return json(res, 200, await engine.signal());
        return o.paywall(req, res, () => engine.signal(), o.onSale ?? (() => {}));
      }
      return json(res, 404, { error: "not found" });
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: (e as Error).message });
    }
  });
}

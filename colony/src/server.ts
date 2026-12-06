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
  rogueSelection?(): Promise<unknown>;
  agentProposesLaw?(agent: string, key?: string, to?: number): Promise<unknown>;
  feed?(agent: string): Promise<unknown>;
  freshSeason?(o: { agents?: number; dramatic?: boolean; fresh?: boolean }): Promise<unknown>;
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

const ROLE: Record<string, string> = {
  watcher: "watches HBAR prices and gaps between markets, and trades on them",
  reader: "reads crypto news and sells its read of what it means for HBAR",
  swapper: "trades HBAR and USDC on SaucerSwap, careful about fees",
};

/** an A2A AgentCard for one colony agent */
function agentCard(a: any, base: string, v: any) {
  return {
    name: a.name,
    description: `An agent in the Darwinism colony (${v.colony?.name}) that ${ROLE[a.species] ?? "trades"}. Generation ${a.gen}, DNA ${a.dna}. ${a.alive ? "Alive" : `Dead: ${a.cause}`}.`,
    url: `${base}/agents/${a.name}`,
    version: "0.1.0",
    provider: { organization: "Darwinism", url: base },
    capabilities: { streaming: true },
    defaultInputModes: ["application/json"],
    defaultOutputModes: ["application/json"],
    skills: a.species === "reader"
      ? [{ id: "hbar-news-signal", name: "HBAR news signal", description: "Score from -1 to 1 for what the latest crypto headlines mean for HBAR over the next hours, with the reason. Paid with x402 (0.05 HBAR on Hedera).", tags: ["news", "hbar", "x402"], examples: [`GET ${base}/signal`] }]
      : [{ id: "colony-books", name: "Books", description: "This agent's energy, fitness, rent, trades and last decision.", tags: ["defi", "hedera"], examples: [`GET ${base}/state`] }],
    hedera: { network: v.colony?.network, account: a.id, evm: a.evm },
    ens: a.ens ?? null,
  };
}

/** an ERC-8004 registration file (the agentURI an identity-registry entry points to) */
function registration(a: any, base: string, v: any) {
  return {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: a.name,
    description: agentCard(a, base, v).description,
    endpoints: [
      { name: "A2A", endpoint: `${base}/agents/${a.name}/card.json`, version: "0.3.0" },
      ...(a.ens ? [{ name: "ENS", endpoint: a.ens, version: "v2" }] : []),
      { name: "agentWallet", endpoint: `eip155:${v.colony?.network === "mainnet" ? 295 : 296}:${a.evm}` },
    ],
    registrations: a.erc8004 ? [{ agentId: Number(a.erc8004), agentRegistry: "eip155:11155111:0x8004A818BFB912233c491871b3d84c89A494BD9e" }] : [],
    supportedTrust: ["reputation"],
  };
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
      // every agent publishes how to reach it: an A2A agent card and an ERC-8004 registration file
      const card = p.match(/^\/agents\/([\w-]+)\/(card|registration)\.json$/);
      if (req.method === "GET" && card) {
        const v: any = engine.view();
        const a = v.agents?.find((x: any) => x.name === card[1]);
        if (!a) return json(res, 404, { error: "no such agent" });
        const base = `${req.headers["x-forwarded-proto"] ?? "http"}://${req.headers.host}`;
        return json(res, 200, card[2] === "card" ? agentCard(a, base, v) : registration(a, base, v));
      }
      if (req.method === "POST" && p === "/demo/season" && engine.freshSeason) {
        const b = await readBody(req).catch(() => ({}));
        return json(res, 200, await engine.freshSeason({ agents: b.agents !== undefined ? Number(b.agents) : undefined, dramatic: b.dramatic !== false, fresh: b.fresh === true }));
      }
      const fed = p.match(/^\/feed\/([\w-]+)$/);
      if (req.method === "POST" && fed && engine.feed) {
        try {
          return json(res, 200, await engine.feed(fed[1]));
        } catch (e) {
          const m = (e as Error).message;
          return json(res, /no such/.test(m) ? 404 : /already fed/.test(m) ? 409 : 500, { error: m });
        }
      }
      const law = p.match(/^\/demo\/law\/([\w-]+)$/);
      if (req.method === "POST" && law && engine.agentProposesLaw) {
        const b = await readBody(req).catch(() => ({}));
        try {
          return json(res, 200, await engine.agentProposesLaw(law[1], b.key ? String(b.key) : undefined, b.to !== undefined ? Number(b.to) : undefined));
        } catch (e) {
          return json(res, /no such|no law/.test((e as Error).message) ? 404 : 409, { error: (e as Error).message });
        }
      }
      if (req.method === "POST" && p === "/demo/rogue-selection" && engine.rogueSelection) {
        try {
          return json(res, 200, await engine.rogueSelection());
        } catch (e) {
          return json(res, 409, { error: (e as Error).message });
        }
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

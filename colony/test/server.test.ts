import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { AddressInfo } from "node:net";
import { createServer, type EngineLike } from "../src/server.ts";
import type { ColonyEvent } from "../src/events.ts";

function fakeEngine() {
  const events = Object.assign(new EventEmitter(), { recent: [{ v: 1, kind: "birth", at: "t0", agent: "watcher-1" } as ColonyEvent] });
  const e: EngineLike & { events: typeof events } = {
    events,
    view: () => ({ colony: { name: "c", network: "testnet" }, agents: [{ name: "watcher-1", species: "watcher", alive: true, gen: 0, dna: "abcd1234", id: "0.0.7", evm: "0x07" }], laws: { rent: 0.02 }, nursery: { curve: [] }, approvals: [{ id: "0.0.5", status: "pending" }] }),
    approve: async (id) => { if (id !== "0.0.5") throw new Error("no such pending approval"); return { id, status: "approved" }; },
    deny: async (id) => ({ id, status: "denied" }),
    signalPreview: () => ({ age: 3 }),
    signal: async () => ({ score: 0.2 }),
  };
  return e;
}

async function listen(engine: EngineLike, o = {}) {
  const s = createServer(engine, o).listen(0);
  await new Promise((r) => s.once("listening", r));
  return { s, base: `http://127.0.0.1:${(s.address() as AddressInfo).port}` };
}

test("/state has the colony", async () => {
  const { s, base } = await listen(fakeEngine());
  const j: any = await (await fetch(`${base}/state`)).json();
  assert.ok(j.agents && j.laws && j.nursery && j.approvals);
  s.close();
});

test("an SSE client gets past events and live ones", async () => {
  const eng = fakeEngine();
  const { s, base } = await listen(eng);
  const ac = new AbortController();
  const res = await fetch(`${base}/events`, { signal: ac.signal });
  const reader = res.body!.getReader();
  let text = "";
  setTimeout(() => eng.events.emit("event", { v: 1, kind: "approval", at: "t1", agent: "swapper-2" }), 50);
  while (!text.includes("event: approval")) text += new TextDecoder().decode((await reader.read()).value);
  assert.match(text, /event: birth/);
  assert.match(text, /swapper-2/);
  ac.abort();
  s.close();
});

test("approving an unknown id is a 404", async () => {
  const { s, base } = await listen(fakeEngine());
  assert.equal((await fetch(`${base}/approve/0.0.999`, { method: "POST" })).status, 404);
  assert.equal((await fetch(`${base}/approve/0.0.5`, { method: "POST" })).status, 200);
  s.close();
});

test("/signal goes through the paywall when there is one", async () => {
  let hit = false;
  const paywall = async (_q: any, res: any) => { hit = true; res.writeHead(402, { "content-type": "application/json" }).end("{}"); };
  const { s, base } = await listen(fakeEngine(), { paywall });
  assert.equal((await fetch(`${base}/signal`)).status, 402);
  assert.ok(hit);
  assert.equal((await fetch(`${base}/signal/preview`)).status, 200);
  s.close();
});

test("owner actions need the owner's token when one is set", async () => {
  const { s, base } = await listen(fakeEngine(), { ownerToken: "secret" });
  assert.equal((await fetch(`${base}/approve/0.0.5`, { method: "POST" })).status, 401);
  assert.equal((await fetch(`${base}/approve/0.0.5`, { method: "POST", headers: { authorization: "Bearer secret" } })).status, 200);
  assert.equal((await fetch(`${base}/state`)).status, 200);
  s.close();
});

test("every agent publishes an A2A card and an ERC-8004 registration file", async () => {
  const { s, base } = await listen(fakeEngine());
  const card: any = await (await fetch(`${base}/agents/watcher-1/card.json`)).json();
  assert.equal(card.name, "watcher-1");
  assert.ok(card.skills.length >= 1);
  const reg: any = await (await fetch(`${base}/agents/watcher-1/registration.json`)).json();
  assert.match(reg.type, /eip-8004/);
  assert.ok(reg.endpoints.some((e: any) => e.name === "A2A"));
  assert.equal((await fetch(`${base}/agents/nobody/card.json`)).status, 404);
  s.close();
});

test("an agent's law proposal can be triggered by the owner only, and a stranger is a 404", async () => {
  const asked: unknown[][] = [];
  const eng = Object.assign(fakeEngine(), {
    agentProposesLaw: async (agent: string, key?: string, to?: number) => {
      if (agent !== "watcher-1") throw new Error(`no such agent ${agent}`);
      asked.push([agent, key, to]);
      return { id: "law-7", status: "pending" };
    },
  });
  const { s, base } = await listen(eng, { ownerToken: "secret" });
  const owner = { authorization: "Bearer secret", "content-type": "application/json" };
  assert.equal((await fetch(`${base}/demo/law/watcher-1`, { method: "POST" })).status, 401);
  const r = await fetch(`${base}/demo/law/watcher-1`, { method: "POST", headers: owner, body: JSON.stringify({ key: "rent", to: 0.02 }) });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { id: "law-7", status: "pending" });
  assert.deepEqual(asked, [["watcher-1", "rent", 0.02]]);
  assert.equal((await fetch(`${base}/demo/law/nobody`, { method: "POST", headers: owner, body: "{}" })).status, 404);
  s.close();
});

test("the owner feeds an agent; a stranger can't, and an unknown agent is a 404", async () => {
  const eng = Object.assign(fakeEngine(), {
    feed: async (agent: string) => {
      if (agent !== "watcher-1") throw new Error(`no such agent ${agent}`);
      return { agent, hbar: 9.3, tx: "tx-1", waitTicks: 0 };
    },
  });
  const { s, base } = await listen(eng, { ownerToken: "secret" });
  assert.equal((await fetch(`${base}/feed/watcher-1`, { method: "POST" })).status, 401);
  const r = await fetch(`${base}/feed/watcher-1`, { method: "POST", headers: { authorization: "Bearer secret" } });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { agent: "watcher-1", hbar: 9.3, tx: "tx-1", waitTicks: 0 });
  assert.equal((await fetch(`${base}/feed/nobody`, { method: "POST", headers: { authorization: "Bearer secret" } })).status, 404);
  s.close();
});

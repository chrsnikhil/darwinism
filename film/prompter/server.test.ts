// npx tsx --test prompter/server.test.ts   (from film/)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { FPS, SEGMENTS, frames } from "../src/script.ts";
import { narrated, startServer } from "./server.ts";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-"));
const film = path.join(tmp, "film.mp4");
const voDir = path.join(tmp, "vo");
let server: http.Server;
let base = "";

before(async () => {
  fs.writeFileSync(film, Buffer.alloc(1000, 7));
  server = await startServer({ port: 0, film, voDir });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const wav = () => Buffer.from("RIFF....WAVEfmt fake take");
const postTake = (id: string) =>
  fetch(`${base}/take/${id}`, { method: "POST", body: wav(), headers: { "x-take-meta": JSON.stringify({ start: 0, secs: 9, offset: 0.3, peak: -6 }) } });

test("narrated() lists the 28 narrated segments on the film's own clock", () => {
  const n = narrated();
  assert.equal(n.length, 28);
  assert.equal(n[0].id, "cold");
  assert.equal(n[0].start, 0);
  let at = 0;
  for (const s of SEGMENTS) {
    const hit = n.find((x) => x.id === s.id);
    if (hit) assert.ok(Math.abs(hit.start - at) < 1e-9, `${s.id} starts at ${at}`);
    at += frames(s.secs) / FPS;
  }
  assert.ok(n.every((s) => s.cues.length > 0 && s.cues[0].from >= 0));
});

test("the film is served with range requests", async () => {
  const r = await fetch(`${base}/film.mp4`, { headers: { Range: "bytes=0-99" } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 0-99/1000");
  assert.equal((await r.arrayBuffer()).byteLength, 100);
});

test("takes are numbered and saved with their timing", async () => {
  assert.deepEqual(await (await postTake("cold")).json(), { n: 1 });
  const r = await postTake("cold");
  assert.equal(r.status, 201);
  assert.deepEqual(await r.json(), { n: 2 });
  assert.ok(fs.existsSync(path.join(voDir, "takes", "cold", "1.wav")));
  assert.equal(JSON.parse(fs.readFileSync(path.join(voDir, "takes", "cold", "1.json"), "utf8")).offset, 0.3);
});

test("a take's timing can be read back", async () => {
  const r = await fetch(`${base}/take/cold/1.json`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { start: 0, secs: 9, offset: 0.3, peak: -6 });
});

test("keeping a take records it", async () => {
  const r = await fetch(`${base}/keep/cold/2`, { method: "POST" });
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(voDir, "kept.json"), "utf8")), { cold: 2 });
  const t = await (await fetch(`${base}/takes.json`)).json();
  assert.deepEqual(t.cold, { takes: [1, 2], kept: 2 });
});

test("unknown or unsafe ids are refused", async () => {
  assert.equal((await postTake("..%2Fx")).status, 400);
  assert.equal((await postTake("nope")).status, 400);
  assert.equal((await fetch(`${base}/keep/cold/9`, { method: "POST" })).status, 400);
});

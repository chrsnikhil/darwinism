/**
 * The prompter's controls, driven in headless Chrome over the DevTools protocol (real key presses,
 * a fake microphone, a stand-in film).   npx tsx prompter/ui.ts   (from film/)
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { narrated, startServer } from "./server.ts";

const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** a minimal DevTools client over the browser's websocket, with flat sessions */
class Cdp {
  private id = 0;
  private waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  constructor(private ws: WebSocket) {
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(String(e.data));
      const w = m.id && this.waiting.get(m.id);
      if (w) { this.waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
    });
  }
  static async open(url: string) {
    const ws = new WebSocket(url);
    await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", j); });
    return new Cdp(ws);
  }
  send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.waiting.set(id, { resolve, reject }));
  }
  close() { this.ws.close(); }
}

const KEYS: Record<string, { key: string; code: string; vk: number; text?: string }> = {
  Space: { key: " ", code: "Space", vk: 32, text: " " },
  Escape: { key: "Escape", code: "Escape", vk: 27 },
  K: { key: "k", code: "KeyK", vk: 75, text: "k" },
  R: { key: "r", code: "KeyR", vk: 82, text: "r" },
};

class Page {
  constructor(private cdp: Cdp, private session: string) {}
  eval<T = any>(expression: string): Promise<T> {
    return this.cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, this.session).then((r) => r.result.value);
  }
  async press(name: keyof typeof KEYS) {
    const k = KEYS[name];
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, text: k.text }, this.session);
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: k.key, code: k.code, windowsVirtualKeyCode: k.vk }, this.session);
  }
  async until(expression: string, ms = 20000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await this.eval(expression)) return true; await sleep(100); }
    throw new Error(`timed out waiting for: ${expression}`);
  }
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-ui-"));
  const film = path.join(tmp, "film.mp4");
  const last = narrated().at(-1)!;
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `testsrc=size=320x180:rate=24:duration=${last.start + last.secs + 5}`,
    "-c:v", "libx264", "-preset", "ultrafast", "-g", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", film]);
  const profile = path.join(tmp, "chrome");
  const chrome = spawn(CHROME, ["--headless=new", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${profile}`, "--remote-debugging-port=0",
    "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
  const [port, wsPath] = fs.readFileSync(portFile, "utf8").trim().split("\n");
  const cdp = await Cdp.open(`ws://127.0.0.1:${port}${wsPath}`);

  const results: [string, string | null][] = [];
  /** each case: a fresh vo/ folder and a fresh page, set up before the page's own scripts run */
  async function scenario(name: string, run: (p: Page, voDir: string, origin: string, send: (m: string, p?: object) => Promise<any>) => Promise<void>, setup?: (send: (m: string, p?: object) => Promise<any>, origin: string) => Promise<void>, opts: { waitForLine?: boolean } = {}) {
    const voDir = path.join(tmp, `vo-${results.length}`);
    const server = await startServer({ port: 0, film, voDir });
    const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (m: string, p: object = {}) => cdp.send(m, p, sessionId);
    try {
      await send("Page.enable");
      await send("Runtime.enable");
      if (setup) await setup(send, origin);
      await send("Page.navigate", { url: origin + "/" });
      const page = new Page(cdp, sessionId);
      await page.until(opts.waitForLine === false ? `typeof state !== "undefined" && segs.length > 0` : `typeof state !== "undefined" && document.getElementById("where").textContent.startsWith("Line")`);
      await run(page, voDir, origin, send);
      results.push([name, null]);
    } catch (e) {
      results.push([name, (e as Error).message]);
    } finally {
      await cdp.send("Target.closeTarget", { targetId }).catch(() => {});
      server.close();
    }
  }
  const kept = (voDir: string) => (fs.existsSync(path.join(voDir, "kept.json")) ? JSON.parse(fs.readFileSync(path.join(voDir, "kept.json"), "utf8")) : {});
  const assert = (ok: unknown, msg: string) => { if (!ok) throw new Error(msg); };

  await scenario("Esc during the countdown leaves the page usable", async (p) => {
    await p.press("Space");
    await p.until(`state === "count"`);
    await p.press("Escape");
    await sleep(1500);
    assert((await p.eval("state")) === "idle", `state is ${await p.eval("state")} after Esc, expected idle`);
    await p.press("Space");
    await p.until(`state === "count"`, 3000);
  });

  await scenario("playback is not paused by the take's leftover timer", async (p) => {
    await p.press("Space");
    await p.until(`state === "play"`, 20000);
    await sleep(3500);
    assert((await p.eval("state")) === "play" && !(await p.eval("video.paused")), "the picture stopped during playback");
  });

  await scenario("K during playback keeps the take and moves on", async (p, voDir) => {
    const first = await p.eval("segs[cur].id");
    await p.press("Space");
    await p.until(`state === "play"`, 20000);
    await sleep(500);
    await p.press("K");
    await p.until(`state === "idle" && segs[cur].id !== ${JSON.stringify(first)}`, 4000);
    assert(kept(voDir)[first] === 1, `kept.json is ${JSON.stringify(kept(voDir))}`);
  });

  await scenario("R during playback starts a new take", async (p) => {
    await p.press("Space");
    await p.until(`state === "play"`, 20000);
    await sleep(500);
    await p.press("R");
    await p.until(`state === "count"`, 4000);
  });

  await scenario("Space records after choosing a mic", async (p) => {
    await p.until(`document.getElementById("mic").options.length > 0`);
    await p.eval(`(() => { const m = document.getElementById("mic"); m.focus(); m.value = m.options[m.options.length - 1].value; m.dispatchEvent(new Event("change")); })()`);
    await sleep(800);
    await p.press("Space");
    await p.until(`state === "count"`, 3000);
  });

  await scenario("keys still work after the mic picker was clicked without a change", async (p) => {
    await p.until(`document.getElementById("mic").options.length > 0`);
    await p.eval(`document.getElementById("mic").focus()`);
    await p.press("Space");
    await p.until(`state === "count"`, 3000);
  });

  await scenario("a film that never loads does not freeze the page", async (p) => {
    await p.press("Space");
    await sleep(500);
    await p.press("Escape");
    await p.until(`state === "idle" && /film/i.test(document.getElementById("note").textContent + document.getElementById("pill").textContent)`, 12000);
  }, async (send) => {
    await send("Network.enable");
    await send("Network.setBlockedURLs", { urls: ["*film.mp4*"] });
  }, { waitForLine: false });

  await scenario("a film that stalls on its first load is loaded again", async (p, voDir, origin, send) => {
    await sleep(2500);
    await send("Network.setBlockedURLs", { urls: [] });
    await p.until(`document.getElementById("where").textContent.startsWith("Line") && video.readyState >= 1`, 20000);
  }, async (send) => {
    await send("Network.enable");
    await send("Network.setBlockedURLs", { urls: ["*film.mp4*"] });
  }, { waitForLine: false });

  await scenario("a mic plugged in after the page opened shows up in the picker", async (p) => {
    await p.until(`document.getElementById("mic").options.length > 0`);
    await p.eval(`window.__brio = true; navigator.mediaDevices.dispatchEvent(new Event("devicechange"))`);
    await p.until(`[...document.getElementById("mic").options].some((o) => /brio/i.test(o.textContent))`, 4000);
  }, async (send) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `const e = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices); navigator.mediaDevices.enumerateDevices = async () => { const d = await e(); return window.__brio ? [...d, { deviceId: "brio-test", groupId: "b", kind: "audioinput", label: "Microphone (Brio 100)" }] : d; };` });
  });

  await scenario("with mic permission already given, the first open asks for a specific device", async (p) => {
    await p.until(`window.__gum.length > 0`);
    const first = await p.eval(`JSON.stringify(window.__gum[0])`);
    assert(/"deviceId":\{"exact":"[^"]+"\}/.test(first), `first getUserMedia was ${first}`);
  }, async (send, origin) => {
    await cdp.send("Browser.grantPermissions", { origin, permissions: ["audioCapture"] });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__gum = []; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = (c) => { window.__gum.push(c.audio); return g(c); };` });
  });

  await scenario("a take whose picture never played is not saved", async (p, voDir) => {
    const id = await p.eval("segs[cur].id");
    await p.press("Space");
    await p.until(`state === "idle" && /picture/.test(document.getElementById("note").textContent)`, 25000);
    const dir = path.join(voDir, "takes", id);
    assert(!fs.existsSync(dir) || fs.readdirSync(dir).length === 0, `a take was saved: ${fs.existsSync(dir) ? fs.readdirSync(dir) : ""}`);
  }, async (send) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `HTMLVideoElement.prototype.requestVideoFrameCallback = function () { return 0; };` });
  });

  cdp.close();
  if (process.platform === "win32") { try { execFileSync("taskkill", ["/pid", String(chrome.pid), "/T", "/F"], { stdio: "ignore" }); } catch {} } else chrome.kill();
  for (const [name, err] of results) console.log(`${err ? "FAIL" : "ok  "} ${name}${err ? `\n     ${err}` : ""}`);
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
  const failed = results.filter(([, e]) => e).length;
  console.log(`${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}

main();

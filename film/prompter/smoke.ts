/**
 * End to end, in headless Chrome with a fake microphone: the page records one segment against a test
 * film, saves the take and keeps it.   npx tsx prompter/smoke.ts   (from film/)
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { narrated, startServer } from "./server.ts";

const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const ID = "title";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-smoke-"));
const film = path.join(tmp, "film.mp4");
const voDir = path.join(tmp, "vo");
const fail = (msg: string) => { console.error("FAIL:", msg); process.exit(1); };

async function main() {
  // a small stand-in film, as long as the real one, a keyframe every second
  const total = narrated().at(-1)!.start + narrated().at(-1)!.secs + 5;
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `testsrc=size=320x180:rate=24:duration=${total}`, "-c:v", "libx264", "-preset", "ultrafast", "-g", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", film]);

  const server = await startServer({ port: 0, film, voDir });
  const url = `http://localhost:${(server.address() as AddressInfo).port}/?auto=${ID}`;
  const chrome = spawn(CHROME, ["--headless=new", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${path.join(tmp, "chrome")}`,
    "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", url], { stdio: "ignore" });

  const seg = narrated().find((s) => s.id === ID)!;
  const keptFile = path.join(voDir, "kept.json");
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline && !(fs.existsSync(keptFile) && JSON.parse(fs.readFileSync(keptFile, "utf8"))[ID])) await new Promise((r) => setTimeout(r, 500));
  // Chrome's children outlive the parent on Windows: end the whole tree
  if (process.platform === "win32") { try { execFileSync("taskkill", ["/pid", String(chrome.pid), "/T", "/F"], { stdio: "ignore" }); } catch {} } else chrome.kill();
  server.close();

  if (!fs.existsSync(keptFile)) fail(`no take was kept within 60 s (${url})`);
  const n = JSON.parse(fs.readFileSync(keptFile, "utf8"))[ID];
  if (n !== 1) fail(`kept take is ${n}, expected 1`);
  const wav = fs.readFileSync(path.join(voDir, "takes", ID, "1.wav"));
  const meta = JSON.parse(fs.readFileSync(path.join(voDir, "takes", ID, "1.json"), "utf8"));
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") fail("not a WAV");
  const channels = wav.readUInt16LE(22), rate = wav.readUInt32LE(24), bits = wav.readUInt16LE(34);
  if (channels !== 1 || rate !== 48000 || bits !== 16) fail(`format ${channels} ch ${rate} Hz ${bits} bit, expected 1 ch 48000 Hz 16 bit`);
  const secs = wav.readUInt32LE(40) / (rate * 2);
  const want = seg.secs + meta.offset + 0.25; // the page records a 0.25 s tail past the segment
  if (Math.abs(secs - want) > 0.3) fail(`take is ${secs.toFixed(2)} s, expected ${want.toFixed(2)} s (segment ${seg.secs} s + offset ${meta.offset.toFixed(3)} s + 0.25 s tail)`);
  if (!(meta.offset > 0 && meta.offset < 1.5)) fail(`offset ${meta.offset} out of range`);
  if (meta.start !== seg.start || meta.secs !== seg.secs) fail(`meta ${JSON.stringify(meta)} does not match the segment`);
  console.log(`PASS: ${ID} take 1, ${secs.toFixed(2)} s, offset ${meta.offset.toFixed(3)} s, peak ${meta.peak.toFixed(1)} dBFS`);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}

main();

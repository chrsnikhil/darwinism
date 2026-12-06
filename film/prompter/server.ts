/**
 * The narration prompter's server: the page, the film (with range requests, so the page can seek),
 * the narrated segments on the film's own clock (straight from src/script.ts), and the takes.
 *
 *   npx tsx prompter/server.ts [--film out/film.mp4] [--port 4321]    then open http://localhost:4321
 *   npx tsx prompter/server.ts --dump                                 the segments as JSON (for scripts/vo_mix.py)
 *
 * Takes land in vo/takes/<segment>/<n>.wav with <n>.json beside it ({ start, secs, offset, peak }: the
 * segment's start and length in seconds, the seconds of audio before the picture started, the peak in
 * dBFS); the kept take of each segment is in vo/kept.json.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FPS, SEGMENTS, cues, frames } from "../src/script.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILM_DIR = path.resolve(HERE, "..");

export type Narrated = { id: string; start: number; secs: number; lead: number; vo: string; cues: { text: string; from: number; to: number }[] };

/** the segments that have a line, with where they start in the film (seconds) and their caption cues (seconds from the segment's start) */
export function narrated(): Narrated[] {
  const out: Narrated[] = [];
  let at = 0;
  for (const s of SEGMENTS) {
    const len = frames(s.secs) / FPS;
    if (s.vo.trim()) {
      out.push({ id: s.id, start: at, secs: len, lead: s.lead ?? 0, vo: s.vo, cues: cues(s).map((c) => ({ text: c.text, from: c.from / FPS, to: c.to / FPS })) });
    }
    at += len;
  }
  return out;
}

/** a file, honouring a Range header (the video element seeks with them) */
function sendFile(req: http.IncomingMessage, res: http.ServerResponse, file: string, type: string) {
  if (!fs.existsSync(file)) return void res.writeHead(404).end("not found");
  const size = fs.statSync(file).size;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (!m || (!m[1] && !m[2])) {
    res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
    return void fs.createReadStream(file).pipe(res);
  }
  let start = m[1] ? Number(m[1]) : size - Number(m[2]);
  let end = m[1] && m[2] ? Number(m[2]) : size - 1;
  start = Math.max(0, start);
  end = Math.min(end, size - 1);
  if (start > end) return void res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
  res.writeHead(206, { "Content-Type": type, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes" });
  fs.createReadStream(file, { start, end }).pipe(res);
}

const json = (res: http.ServerResponse, status: number, body: unknown) =>
  void res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));

const body = (req: http.IncomingMessage) =>
  new Promise<Buffer>((resolve, reject) => {
    const parts: Buffer[] = [];
    req.on("data", (c) => parts.push(c)).on("end", () => resolve(Buffer.concat(parts))).on("error", reject);
  });

export function startServer(opts: { port: number; film: string; voDir: string }): Promise<http.Server> {
  const ids = new Set(narrated().map((s) => s.id));
  const takesDir = (id: string) => path.join(opts.voDir, "takes", id);
  const takeNumbers = (id: string) =>
    fs.existsSync(takesDir(id))
      ? fs.readdirSync(takesDir(id)).map((f) => /^(\d+)\.wav$/.exec(f)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b)
      : [];
  const keptFile = path.join(opts.voDir, "kept.json");
  const kept = (): Record<string, number> => (fs.existsSync(keptFile) ? JSON.parse(fs.readFileSync(keptFile, "utf8")) : {});

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const parts = url.pathname.split("/").slice(1).map((p) => decodeURIComponent(p));
      const known = (id: string | undefined) => !!id && ids.has(id);
      if (req.method === "GET") {
        if (url.pathname === "/") return sendFile(req, res, path.join(HERE, "index.html"), "text/html; charset=utf-8");
        if (url.pathname === "/segments.json") return json(res, 200, narrated());
        if (url.pathname === "/film.mp4") return sendFile(req, res, opts.film, "video/mp4");
        if (url.pathname === "/takes.json") {
          const k = kept();
          return json(res, 200, Object.fromEntries([...ids].map((id) => [id, { takes: takeNumbers(id), kept: k[id] ?? null }])));
        }
        if (parts[0] === "take" && known(parts[1]) && /^\d+\.(wav|json)$/.test(parts[2] ?? "")) {
          return sendFile(req, res, path.join(takesDir(parts[1]), parts[2]), parts[2].endsWith(".wav") ? "audio/wav" : "application/json");
        }
      }
      if (req.method === "POST" && parts[0] === "take") {
        if (!known(parts[1]) || parts.length !== 2) return json(res, 400, { error: "unknown segment" });
        let meta: unknown;
        try { meta = JSON.parse(String(req.headers["x-take-meta"] ?? "")); } catch { return json(res, 400, { error: "x-take-meta must be JSON" }); }
        const data = await body(req);
        fs.mkdirSync(takesDir(parts[1]), { recursive: true });
        const n = (takeNumbers(parts[1]).at(-1) ?? 0) + 1;
        fs.writeFileSync(path.join(takesDir(parts[1]), `${n}.wav`), data);
        fs.writeFileSync(path.join(takesDir(parts[1]), `${n}.json`), JSON.stringify(meta));
        return json(res, 201, { n });
      }
      if (req.method === "POST" && parts[0] === "keep") {
        const n = Number(parts[2]);
        if (!known(parts[1]) || parts.length !== 3 || !takeNumbers(parts[1]).includes(n)) return json(res, 400, { error: "no such take" });
        fs.mkdirSync(opts.voDir, { recursive: true });
        fs.writeFileSync(keptFile, JSON.stringify({ ...kept(), [parts[1]]: n }, null, 1));
        return json(res, 200, { ok: true });
      }
      json(res, 404, { error: "not found" });
    } catch (e) {
      json(res, 500, { error: String(e) });
    }
  });
  return new Promise((resolve) => server.listen(opts.port, "127.0.0.1", () => resolve(server)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (k: string, d: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
  if (process.argv.includes("--dump")) {
    process.stdout.write(JSON.stringify(narrated(), null, 1));
  } else {
    const port = Number(arg("--port", "4321"));
    const film = path.resolve(FILM_DIR, arg("--film", "out/film.mp4"));
    startServer({ port, film, voDir: path.join(FILM_DIR, "vo") }).then(() => {
      console.log(`prompter on http://localhost:${port}  (film: ${path.relative(FILM_DIR, film)}, takes: vo/takes)`);
    });
  }
}

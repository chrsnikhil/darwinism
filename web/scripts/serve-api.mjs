// Serve the web deploy's functions locally, routed as vercel.json routes them, to try them
// before deploying:  node web/scripts/serve-api.mjs [port]   then GET /signal, /agents/<name>/card.json
import http from "node:http";
import signal from "../api/signal.js";
import card from "../api/card.js";

const port = Number(process.argv[2] ?? 8787);
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const m = url.pathname.match(/^\/agents\/([\w-]+)\/(card|registration)\.json$/);
  try {
    if (url.pathname === "/signal") return await signal(req, res);
    if (url.pathname === "/signal/preview") {
      req.url = "/api/signal?preview=1";
      return await signal(req, res);
    }
    if (m) {
      req.url = `/api/card?name=${m[1]}${m[2] === "registration" ? "&kind=registration" : ""}`;
      return await card(req, res);
    }
    res.writeHead(404).end("not found");
  } catch (e) {
    res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: String(e?.stack ?? e) }));
  }
}).listen(port, () => console.log(`functions on http://localhost:${port}`));

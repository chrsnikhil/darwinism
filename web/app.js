// The Darwinism colony page. Reads the colony engine when it is reachable (GET /state plus the
// /events stream); otherwise rebuilds the colony from its public HCS log on the Hedera mirror node.
import * as C from "./colony.js";

// ---------------------------------------------------------------------------------------------
// Configuration: URL params first, then config.js, then same origin

const CFG = window.COLONY_CONFIG || {};
const params = new URLSearchParams(location.search);
const ENGINE = String(params.get("engine") ?? CFG.engine ?? "").trim().replace(/\/+$/, "");
const TOPIC_PARAM = params.get("topic");
let TOPIC = TOPIC_PARAM || CFG.topic || null;
let NETWORK = params.get("network") || CFG.network || "testnet";

const S = {
  source: "loading", // "engine" | "hedera" | "none"
  status: "Looking for the colony engine...",
  state: null,
  engineEvents: [],
  engineKeys: new Set(),
  hcsEvents: [],
  hcsPending: [],
  lastSeq: 0,
  hcsMessages: 0,
  hcsLoading: false,
  hcsDone: false,
  events: [],
  eventsDirty: true,
  stateDirty: true,
  streamUp: false,
  es: null,
  fetchedAt: 0,
  netPrice: null,
  selected: params.get("agent") || null,
  showDead: true,
  logFilter: "all",
};

// ---------------------------------------------------------------------------------------------
// Small DOM helpers (text always goes in as text, never as HTML)

const $ = (sel) => document.querySelector(sel);

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  setProps(el, props);
  append(el, kids);
  return el;
}

const SVGNS = "http://www.w3.org/2000/svg";
function s(tag, props, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  setProps(el, props);
  append(el, kids);
  return el;
}

function setProps(el, props) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "text") el.textContent = String(v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k === "className" ? "class" : k, v === true ? "" : String(v));
  }
}

/** replace an element's children, skipping null / false (the DOM would print "null") */
function put(el, ...kids) {
  el.replaceChildren();
  append(el, kids);
}

function append(el, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

const safeId = (x) => typeof x === "string" && /^[\w.@:-]{1,140}$/.test(x);

function ext(href, text, cls = "ext") {
  if (!href) return h("span", { class: "mono" }, text);
  return h("a", { href, target: "_blank", rel: "noopener noreferrer", class: cls }, text);
}

const X = () => C.explorer(NETWORK);
const accountLink = (id, text) => (safeId(id) ? ext(X().account(id), text ?? id, "ext mono") : h("span", { class: "mono" }, text ?? id ?? "-"));
const txLink = (tx, text = "tx") => (safeId(tx) ? ext(X().tx(tx), text, "ext mono") : null);
const msgLink = (seq) => (TOPIC && safeId(TOPIC) && Number.isFinite(seq) ? ext(X().message(TOPIC, seq), `HCS #${seq}`, "ext mono") : null);

// ---------------------------------------------------------------------------------------------
// Formatting

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
function fmt(v, dp) {
  if (!isNum(v)) return "-";
  const a = Math.abs(v);
  const d = dp ?? (a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 3 : 4);
  return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
const hbar = (v, dp) => (isNum(v) ? `${fmt(v, dp)} HBAR` : "-");
const pct = (f, dp = 1) => (isNum(f) ? `${f >= 0 ? "+" : ""}${(f * 100).toFixed(dp)}%` : "-");

function when(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  const now = new Date();
  const hm = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return hm;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${hm}`;
}

function ago(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

const brainLabel = (b) => {
  if (!b || b === "genes") return { big: "Genes", sub: "no LLM key: the gene policy decides" };
  if (b === "llm") return { big: "LLM", sub: "decisions in the log came from an LLM" };
  return { big: "LLM", sub: String(b) };
};

// ---------------------------------------------------------------------------------------------
// Data: the engine

async function getJson(url, ms = 8000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchEngineState() {
  const st = await getJson(`${ENGINE}/state`, 5000);
  if (!st || typeof st !== "object" || !st.colony) throw new Error("no colony at this engine");
  return st;
}

function normalizeState(st) {
  const c = st.colony || {};
  const agents = (Array.isArray(st.agents) ? st.agents : []).filter((a) => a && a.name).map((a) => ({
    ...a,
    parents: Array.isArray(a.parents) ? a.parents : [],
    books: a.books && typeof a.books === "object" ? a.books : {},
    alive: a.alive !== false && !a.died,
  }));
  return {
    ...st,
    colony: { name: "colony", network: NETWORK, treasury: {}, topics: {}, laws: null, ...c },
    agents,
    approvals: Array.isArray(st.approvals) ? st.approvals : [],
    antibodies: Array.isArray(st.antibodies) ? st.antibodies : [],
    nursery: st.nursery && Array.isArray(st.nursery.curve) ? st.nursery : st.nursery ? { ...st.nursery, curve: [] } : null,
  };
}

function acceptEngineState(st) {
  S.state = normalizeState(st);
  S.fetchedAt = Date.now();
  if (S.state.colony.network) NETWORK = S.state.colony.network;
  if (!TOPIC_PARAM && S.state.colony.topics && safeId(S.state.colony.topics.colony)) TOPIC = S.state.colony.topics.colony;
  scheduleRender();
}

let refreshTimer = null;
let engineFailures = 0;
function refreshSoon(ms = 1200) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshEngine, ms);
}

async function refreshEngine() {
  if (S.source !== "engine") return;
  try {
    acceptEngineState(await fetchEngineState());
    engineFailures = 0;
  } catch {
    engineFailures++;
    if (engineFailures >= 2) switchToHedera("The engine stopped answering; showing the Hedera log.");
  }
}

function openStream() {
  if (!("EventSource" in window)) return;
  try {
    S.es = new EventSource(`${ENGINE}/events?last=300`);
  } catch {
    return;
  }
  const on = (msg) => {
    let e;
    try {
      e = JSON.parse(msg.data);
    } catch {
      return;
    }
    if (!e || typeof e !== "object" || !e.kind) return;
    const k = C.eventKey(e);
    if (S.engineKeys.has(k)) return;
    S.engineKeys.add(k);
    S.engineEvents.push(e);
    if (S.engineEvents.length > 3000) S.engineEvents.splice(0, 1000);
    S.eventsDirty = true;
    scheduleRender();
    refreshSoon();
  };
  for (const kind of C.KINDS) S.es.addEventListener(kind, on);
  S.es.onmessage = on;
  S.es.onopen = () => {
    S.streamUp = true;
    scheduleRender();
  };
  S.es.onerror = () => {
    S.streamUp = false;
    scheduleRender();
    refreshSoon(3000);
  };
}

function closeStream() {
  if (S.es) S.es.close();
  S.es = null;
  S.streamUp = false;
}

// ---------------------------------------------------------------------------------------------
// Data: the HCS log on the mirror node

/**
 * The first read of the whole log, fast: the newest sequence number says how many messages there
 * are, and every block of 100 is fetched by its sequence numbers, six at a time, instead of
 * following the mirror's cursor one page after another (thousands of messages took a minute).
 */
async function readMirrorBulk(mirror) {
  const head = await getJson(`${mirror}/api/v1/topics/${TOPIC}/messages?order=desc&limit=1`, 15000);
  const top = head && Array.isArray(head.messages) && head.messages[0] ? head.messages[0].sequence_number : 0;
  if (!isNum(top) || top <= 0) return;
  const starts = [];
  for (let s = 0; s < top; s += 100) starts.push(s);
  const pages = new Array(starts.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < starts.length) {
      const i = next++;
      const s = starts[i];
      const page = await getJson(`${mirror}/api/v1/topics/${TOPIC}/messages?order=asc&limit=100&sequencenumber=gt:${s}&sequencenumber=lte:${s + 100}`, 20000);
      pages[i] = Array.isArray(page.messages) ? page.messages : [];
      done++;
      if (S.source === "hedera") S.status = `Reading the Hedera log: ${Math.round((100 * done) / starts.length)}%`;
      scheduleRender();
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, starts.length) }, worker));
  const msgs = pages.flat();
  S.hcsMessages += msgs.length;
  for (const m of msgs) if (isNum(m.sequence_number)) S.lastSeq = Math.max(S.lastSeq, m.sequence_number);
  const r = C.decodeMirror([...S.hcsPending, ...msgs]);
  S.hcsPending = r.pending;
  if (r.events.length) {
    S.hcsEvents.push(...r.events);
    S.eventsDirty = true;
    S.stateDirty = true;
  }
}

async function readMirror() {
  if (!TOPIC || !safeId(TOPIC) || S.hcsLoading) return;
  S.hcsLoading = true;
  const mirror = X().mirror;
  if (!S.lastSeq) {
    try {
      await readMirrorBulk(mirror);
    } catch { /* fall back to reading page by page below */ }
  }
  let url = `${mirror}/api/v1/topics/${TOPIC}/messages?order=asc&limit=100${S.lastSeq ? `&sequencenumber=gt:${S.lastSeq}` : ""}`;
  let pages = 0;
  try {
    while (url && pages < 1000) {
      const page = await getJson(url, 20000);
      const msgs = Array.isArray(page.messages) ? page.messages : [];
      pages++;
      if (msgs.length) {
        S.hcsMessages += msgs.length;
        for (const m of msgs) if (isNum(m.sequence_number)) S.lastSeq = Math.max(S.lastSeq, m.sequence_number);
        const r = C.decodeMirror([...S.hcsPending, ...msgs]);
        S.hcsPending = r.pending;
        if (r.events.length) {
          S.hcsEvents.push(...r.events);
          S.eventsDirty = true;
          S.stateDirty = true;
        }
      }
      if (S.source === "hedera") S.status = `Read ${S.hcsMessages.toLocaleString("en-US")} messages from the Hedera log`;
      scheduleRender();
      const next = page.links && page.links.next;
      url = next && msgs.length ? (/^https?:/.test(next) ? next : mirror + next) : null;
    }
    S.hcsDone = true;
  } catch (err) {
    if (S.source === "hedera" && !S.hcsEvents.length) S.status = `Could not read the Hedera log (${err.message || err}).`;
  } finally {
    S.hcsLoading = false;
    scheduleRender();
  }
}

async function readNetworkPrice() {
  try {
    const r = await getJson("https://mainnet.mirrornode.hedera.com/api/v1/network/exchangerate", 8000);
    const c = r && r.current_rate;
    if (c && c.hbar_equivalent) S.netPrice = c.cent_equivalent / c.hbar_equivalent / 100;
    scheduleRender();
  } catch { /* keep the logged price */ }
}

// ---------------------------------------------------------------------------------------------
// Source switching

let hederaPoll = null;
let engineRetry = null;
let engineTimer = null;
let priceTimer = null;

function startEngine(st) {
  clearInterval(hederaPoll);
  clearInterval(engineRetry);
  S.source = "engine";
  S.status = "";
  acceptEngineState(st);
  openStream();
  readMirror(); // older history for the charts and the logs
  clearInterval(engineTimer);
  engineTimer = setInterval(refreshEngine, 30000);
}

function switchToHedera(why) {
  closeStream();
  clearInterval(engineTimer);
  if (!TOPIC) {
    S.source = "none";
    S.status = why || "";
    scheduleRender();
    return;
  }
  S.source = "hedera";
  S.status = why || "Reading the Hedera log...";
  S.stateDirty = true;
  readMirror();
  readNetworkPrice();
  clearInterval(hederaPoll);
  hederaPoll = setInterval(() => {
    readMirror();
  }, 20000);
  clearInterval(engineRetry);
  engineRetry = setInterval(async () => {
    try {
      const st = await fetchEngineState();
      startEngine(st);
    } catch { /* still away */ }
  }, 60000);
  clearInterval(priceTimer);
  priceTimer = setInterval(readNetworkPrice, 300000);
  scheduleRender();
}

async function boot() {
  try {
    startEngine(await fetchEngineState());
  } catch {
    switchToHedera(TOPIC ? "The engine is not reachable; rebuilding the colony from its Hedera log." : "");
  }
}

// ---------------------------------------------------------------------------------------------
// Render loop

let frame = 0;
function scheduleRender() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    try {
      render();
    } catch (err) {
      console.error("render failed", err);
    }
  });
}

function currentData() {
  if (S.eventsDirty) {
    S.events = C.mergeEvents(S.hcsEvents, S.engineEvents);
    S.eventsDirty = false;
    S.stateDirty = true;
  }
  if (S.source === "hedera" && !S.hcsEvents.length) return null;
  if (S.source === "hedera" && S.stateDirty) {
    S.state = C.reconstruct(S.events, { network: NETWORK, topic: TOPIC });
    S.state.source = "hedera";
    S.stateDirty = false;
  }
  return S.state;
}

function render() {
  const st = currentData();
  renderSource();
  if (!st) {
    renderEmpty();
    return;
  }
  const agents = st.agents || [];
  if (!S.selected || !agents.some((a) => a.name === S.selected)) {
    const best = agents.filter((a) => a.alive).sort((x, y) => (y.fitness ?? -1e9) - (x.fitness ?? -1e9))[0] || agents[0];
    S.selected = best ? best.name : null;
  }
  renderHeader(st);
  renderTree(st);
  renderAgent(st);
  renderEvolution(st);
  renderGuards(st);
  renderMarket(st);
  renderHow(st);
  document.body.classList.remove("is-loading");
}

function renderSource() {
  const b = $("#source");
  put(b);
  let label = "connecting", cls = "badge badge-wait";
  if (S.source === "engine") {
    label = S.streamUp ? "live engine" : "live engine (reconnecting)";
    cls = "badge badge-live";
  } else if (S.source === "hedera") {
    label = "from Hedera log";
    cls = "badge badge-hcs";
  } else if (S.source === "none") {
    label = "no data source";
    cls = "badge badge-off";
  }
  b.className = cls;
  b.append(h("span", { class: "dot", "aria-hidden": "true" }), label);
  const st = $("#status");
  const bits = [];
  if (S.status) bits.push(S.status);
  if (S.source === "engine" && S.hcsLoading) bits.push(`Reading older history from the Hedera log (${S.hcsMessages.toLocaleString("en-US")} messages)`);
  st.textContent = bits.join(" ");
}

function renderEmpty() {
  const main = $("#tree-body");
  put(main, 
    S.source === "none"
      ? h("div", { class: "empty" },
          h("p", { text: "The colony engine is not reachable and no HCS topic is configured." }),
          h("p", { text: "Add the colony topic to the address, for example ?topic=0.0.12345&network=testnet, or point the page at an engine with ?engine=https://your-engine." }))
      : S.source === "hedera" && S.hcsDone && !S.hcsLoading
        ? h("div", { class: "empty" }, h("p", { text: `HCS topic ${TOPIC} has no colony events on ${NETWORK}. Check ?topic= and ?network=.` }))
        : h("div", { class: "empty" }, h("p", { text: "Loading the colony..." })),
  );
}

// ---------------------------------------------------------------------------------------------
// 1. Header

function tile(label, big, sub, extra) {
  return h("div", { class: "tile" }, h("div", { class: "tile-label", text: label }), h("div", { class: "tile-big" }, big), sub ? h("div", { class: "tile-sub" }, sub) : null, extra || null);
}

function renderHeader(st) {
  const c = st.colony || {};
  $("#colony-name").textContent = c.name || "colony";
  document.title = `${c.name || "colony"} | Darwinism`;
  const agents = st.agents || [];
  const alive = agents.filter((a) => a.alive).length;
  const dead = agents.length - alive;
  const brain = brainLabel(st.brain);
  let price = st.price, priceSub = st.replay ? "HBAR/USD of the replayed market hour" : "HBAR/USD, live from the engine";
  if (isNum(st.venue) && st.venue > 0 && S.source === "engine") priceSub += `; venue pays ${fmt(st.venue)} USDC per HBAR`;
  if (S.source !== "engine") {
    if (isNum(S.netPrice)) {
      price = S.netPrice;
      priceSub = "HBAR/USD, Hedera network rate";
    } else priceSub = "HBAR/USD, last logged";
  }
  const tickBig = isNum(c.tick) ? `${c.tickApprox ? "~" : ""}${c.tick.toLocaleString("en-US")}` : "-";
  let tickSub = c.tickApprox ? "estimated from books in the log" : c.laws ? "one tick = one round of colony life" : "";
  if (st.replay && isNum(st.replay.at)) tickSub = `time-lapse: replaying ${new Date(st.replay.at * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
  const treasury = c.treasury && c.treasury.id;
  const tiles = $("#tiles");
  put(tiles, 
    tile("Population", `${alive} alive`, `${dead} dead, ${agents.length} born`),
    tile("Tick", tickBig, tickSub),
    tile("HBAR price", isNum(price) ? `$${price.toFixed(4)}` : "-", priceSub),
    tile("Brain", brain.big, brain.sub),
    tile("Network", `Hedera ${c.network || NETWORK}`, TOPIC ? h("span", {}, "log ", ext(X().topic(TOPIC), TOPIC, "ext mono")) : "log topic unknown"),
    tile("Treasury", treasury ? accountLink(treasury) : "-", "where rent goes and the dead's money returns"),
  );
}

// ---------------------------------------------------------------------------------------------
// 2. Family tree

function select(name, scroll) {
  S.selected = name;
  try {
    const u = new URL(location.href);
    u.searchParams.set("agent", name);
    history.replaceState(null, "", u);
  } catch { /* file:// or sandboxed */ }
  render();
  if (scroll) $("#agent").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

function renderTree(st) {
  const box = $("#tree-body");
  const all = st.agents || [];
  const agents = all.filter((a) => S.showDead || a.alive);
  const toggle = $("#show-dead");
  toggle.checked = S.showDead;
  const gens = new Set(all.map((a) => a.gen)).size;
  $("#tree-count").textContent = all.length ? `${all.length} agent${all.length === 1 ? "" : "s"}, ${gens} generation${gens === 1 ? "" : "s"}` : "";
  if (!agents.length) {
    put(box, h("div", { class: "empty" }, h("p", { text: all.length ? "Every agent is dead. Tick \"show the dead\" to see them." : "No agents yet. Founders hatch at genesis." })));
    return;
  }
  const L = C.layoutTree(agents);
  const pos = new Map(L.nodes.map((n) => [n.name, n]));
  const svg = s("svg", { width: L.width, height: L.height, viewBox: `0 0 ${L.width} ${L.height}`, class: "tree-svg", role: "group", "aria-label": "Family tree of the colony" });

  for (const e of L.edges) {
    const p = pos.get(e.from), c = pos.get(e.to);
    if (!p || !c) continue;
    const off = e.kind === "mate" ? 14 : 0;
    const x1 = p.x + p.w / 2, y1 = p.y + p.h + 4, x2 = c.x + c.w / 2 + off, y2 = c.y;
    const my = y2 - 22;
    svg.append(s("path", { d: `M${x1},${y1} V${my} H${x2} V${y2}`, class: e.kind === "mate" ? "edge edge-mate" : "edge" }));
  }

  for (const n of L.nodes) {
    const a = n.agent;
    const rgb = C.agentColor(a);
    const dead = !a.alive;
    const fill = dead ? "#D6D6D6" : C.rgbHex(rgb);
    const ink = dead ? "#4A4A4A" : C.inkOn(rgb);
    const sel = a.name === S.selected;
    const line3 = dead ? `died: ${a.cause || "unknown"}` : isNum(a.wealth) ? `$${Math.round(a.wealth)}, ${pct(a.edge ?? 0)} vs hold` : `energy ${fmt(a.energy)}`;
    const g = s("g", {
      class: `node${dead ? " node-dead" : ""}${sel ? " node-sel" : ""}`,
      transform: `translate(${n.x},${n.y})`, tabindex: 0, role: "button",
      "aria-label": `${a.name}, ${a.species}, generation ${a.gen ?? 0}, ${dead ? `dead, ${a.cause || ""}` : `energy ${fmt(a.energy)}`}`,
      "aria-pressed": sel ? "true" : "false",
      onclick: () => select(a.name, true),
      onkeydown: (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          select(a.name, true);
        }
      },
    });
    if (sel) g.append(s("rect", { x: -7, y: -7, width: n.w + 18, height: n.h + 18, rx: 10, class: "node-halo" }));
    g.append(s("rect", { x: 4, y: 4, width: n.w, height: n.h, rx: 7, class: "node-shadow" }));
    const face = s("g", { class: "node-face" });
    face.append(
      s("rect", { width: n.w, height: n.h, rx: 7, fill, class: "node-box" }),
      s("text", { x: 11, y: 21, fill: ink, class: "node-name" }, a.name),
      s("text", { x: 11, y: 38, fill: ink, class: "node-sub" }, `${a.species} · gen ${a.gen ?? 0}`),
      s("text", { x: 11, y: 54, fill: ink, class: "node-sub" }, line3),
    );
    g.append(face);
    svg.append(g);
  }
  const prev = box.querySelector(".tree-scroll");
  const keep = prev ? { left: prev.scrollLeft, top: prev.scrollTop } : null;
  const scroller = h("div", { class: "tree-scroll" }, svg);
  put(box, scroller);
  const selNode = pos.get(S.selected);
  if (keep && S.treeCentredOn === S.selected) {
    scroller.scrollLeft = keep.left;
    scroller.scrollTop = keep.top;
  } else if (selNode) {
    scroller.scrollLeft = Math.max(0, selNode.x + selNode.w / 2 - scroller.clientWidth / 2);
    scroller.scrollTop = Math.max(0, selNode.y + selNode.h / 2 - scroller.clientHeight / 2);
    S.treeCentredOn = S.selected;
  }
}

// ---------------------------------------------------------------------------------------------
// 3. Agent detail

function chip(text, cls = "") {
  return h("span", { class: `chip ${cls}`.trim() }, text);
}

function agentButton(name) {
  return h("button", { type: "button", class: "linkish", onclick: () => select(name, true) }, name);
}

// ---------------------------------------------------------------------------------------------
// ENS, live: viem in the browser, the Universal Resolver on Sepolia (ENSIP-10)

const ENS_UR = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe";
const SEPOLIA = { id: 11155111, name: "Sepolia", nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["https://ethereum-sepolia-rpc.publicnode.com"] } } };
const ENS_KEYS = ["agent-context", "species", "generation", "parents", "status", "hedera", "fitness", "books", "cause", "agent-endpoint[web]"];
let viemP = null;
// ENSIP-25: agent-registration[<ERC-7930 address of the ERC-8004 registry>][<agentId>] = "1". The registry
// is at 0x8004A818...BD9e on both chains; ERC-7930: version 0001, eip155 0000, chain ref length + ref, 20-byte address
const ensip25 = (chainHex, agentId) => `agent-registration[0x00010000${(chainHex.length / 2).toString(16).padStart(2, "0")}${chainHex}148004a818bfb912233c491871b3d84c89a494bd9e][${agentId}]`;
const ENSIP25_LABEL = { "0128": "ERC-8004 identity on Hedera", "aa36a7": "ERC-8004 identity on Sepolia" };

async function resolveEnsInto(name, box, extraKeys = []) {
  put(box, h("span", { class: "muted small", text: `resolving ${name} on Sepolia...` }));
  try {
    viemP ??= import("https://cdn.jsdelivr.net/npm/viem@2.21.55/+esm");
    const v = await viemP;
    const c = v.createPublicClient({ chain: SEPOLIA, transport: v.http() });
    const texts = {};
    for (const key of [...ENS_KEYS, ...extraKeys]) {
      try {
        const t = await c.getEnsText({ name, key, universalResolverAddress: ENS_UR });
        if (t) texts[key] = t;
      } catch { /* a missing record */ }
    }
    const addr = await c.getEnsAddress({ name, universalResolverAddress: ENS_UR }).catch(() => null);
    if (!addr && !Object.keys(texts).length) {
      put(box, h("span", { class: "bad-text small", text: `${name} did not resolve` }));
      return;
    }
    put(box,
      h("div", { class: "ens-records" },
        h("div", { class: "small" }, chip("resolved on Sepolia", "chip-good"), " ", ext(X().ens(name), name, "ext mono")),
        addr ? h("div", { class: "small" }, "addr ", ext(X().evmAddress(addr), addr, "ext mono")) : null,
        h("ul", { class: "rows small" }, Object.entries(texts).map(([k, val]) => {
          const reg = /^agent-registration\[0x00010000[0-9a-f]{2}([0-9a-f]+?)148004a818bfb912233c491871b3d84c89a494bd9e\]\[(\d+)\]$/.exec(k);
          if (reg && val === "1") return h("li", { class: "row" }, h("div", { class: "row-main" }, chip("verified", "chip-good"), " ", `${ENSIP25_LABEL[reg[1]] || "ERC-8004 identity"} #${reg[2]} (ENSIP-25)`));
          return h("li", { class: "row" },
            h("div", { class: "row-main" }, h("span", { class: "mono", text: k }), ": ", /^https?:\/\//.test(val) ? ext(val, val, "ext mono") : val),
          );
        })),
      ),
    );
  } catch (e) {
    put(box, h("span", { class: "bad-text small", text: `could not reach Sepolia: ${String(e && e.message || e).slice(0, 120)}` }));
  }
}

function renderAgent(st) {
  const box = $("#agent-body");
  const agents = st.agents || [];
  const a = agents.find((x) => x.name === S.selected);
  if (!a) {
    put(box, h("div", { class: "empty" }, h("p", { text: "Pick an agent in the family tree." })));
    return;
  }
  const rgb = C.agentColor(a);
  const b = a.books || {};
  const kids = agents.filter((x) => (x.parents || []).includes(a.name));

  const head = h("div", { class: "agent-head" },
    h("span", { class: "swatch", style: `background:${a.alive ? C.rgbHex(rgb) : "#D6D6D6"}`, "aria-hidden": "true" }),
    h("div", { class: "agent-title" },
      h("h3", { class: "agent-name", text: a.name }),
      h("div", { class: "chips" },
        chip(a.species || "agent"),
        chip(`gen ${a.gen ?? 0}`),
        a.alive ? chip("alive", "chip-good") : chip(`dead: ${a.cause || "unknown"}`, "chip-bad"),
        a.dna ? chip(`dna ${a.dna}`, "chip-mono") : null,
      ),
    ),
  );

  const ids = h("div", { class: "kv-row" },
    a.id ? h("span", {}, "Account ", accountLink(a.id)) : null,
    a.evm && safeId(a.evm) ? h("span", {}, "EVM ", ext(X().account(a.evm), `${a.evm.slice(0, 8)}...${a.evm.slice(-4)}`, "ext mono")) : null,
    a.ens && /^[a-z0-9.-]+\.eth$/i.test(a.ens) ? h("span", {}, "ENS ", ext(X().ens(a.ens), a.ens, "ext mono")) : h("span", { class: "muted" }, "ENS name: not set yet"),
    a.blox && /^0x[0-9a-fA-F]{40}$/.test(a.blox) ? h("span", {}, "Bloxchain ", ext(X().evmAddress(a.blox), `${a.blox.slice(0, 8)}...`, "ext mono")) : null,
    a.hederaId ? h("span", {}, "ERC-8004 on Hedera ", a.identityTx && safeId(a.identityTx) ? ext(X().hederaEvmTx(a.identityTx), `#${a.hederaId}`, "ext mono") : h("span", { class: "mono", text: `#${a.hederaId}` })) : null,
    a.erc8004 ? h("span", {}, "ERC-8004 on Sepolia ", h("span", { class: "mono", text: `#${a.erc8004}` })) : null,
    a.uaid ? h("span", { title: a.uaid }, "HCS-14 ", h("span", { class: "mono", text: `${a.uaid.split(";")[0].slice(0, 22)}...` })) : null,
  );

  // ENS, resolved live from Sepolia in the visitor's browser: no backend, nothing hard-coded
  const ensLive = a.ens && /^[a-z0-9.-]+\.eth$/i.test(a.ens)
    ? h("div", { class: "ens-live kv-row" },
        h("button", { type: "button", class: "btn btn-small", onclick: (ev) => resolveEnsInto(a.ens, ev.currentTarget.parentElement, [a.hederaId ? ensip25("0128", a.hederaId) : null, a.erc8004 ? ensip25("aa36a7", a.erc8004) : null].filter(Boolean)) }, "Resolve this name on Sepolia"),
        h("span", { class: "muted small", text: "reads its records through the ENS Universal Resolver, right now. Its fitness and books records are written by the agent itself, with its own key (Enhanced Access Control)" }),
      )
    : null;

  const family = h("p", { class: "family" },
    a.parents && a.parents.length ? ["Child of ", ...a.parents.flatMap((p, i) => [i ? " and " : "", agentButton(p)])] : a.reason && /immigrant/.test(a.reason) ? "An immigrant from the nursery" : "A founder",
    a.born ? `, born ${when(a.born)}` : "",
    a.reason && a.reason !== "founder" ? ` (${a.reason})` : "",
    ". ",
    kids.length ? ["Children: ", ...kids.flatMap((k, i) => [i ? ", " : "", agentButton(k.name)]), "."] : "No children yet.",
    a.died ? ` Died ${when(a.died)}.` : "",
  );

  // books
  const thoughts = isNum(b.thoughts) ? b.thoughts : 0;
  const selection = isNum(a.wealth);
  const books = h("div", { class: "books" },
    selection ? stat("Book", `$${a.wealth.toFixed(2)}`, "its trading book at real HBAR prices") : stat("Energy", hbar(a.energy), "net worth at the live price"),
    selection ? stat("vs holding", pct(a.edge ?? 0), "its trading lead; seasons and deaths read it") : stat("Fitness", pct(a.fitness), "growth since birth"),
    selection ? stat("Growth", pct(a.fitness), "the book since it opened, costs and income in") : stat("Born with", hbar(b.born), "endowment"),
    stat("Rent paid", hbar(b.rentPaid), "to the treasury"),
    stat("Thoughts", `${thoughts}`, isNum(b.thinkPaid) ? `${hbar(b.thinkPaid)} in think fees` : ""),
    stat("Trades", `${isNum(b.trades) ? b.trades : 0}`, isNum(b.tradeFees) ? `${hbar(b.tradeFees)} in fees` : ""),
    stat("Sales", hbar(b.sales || 0), `${hbar(b.salesFromOutsiders || 0)} from outsiders`),
    stat("Data paid", hbar(b.dataPaid || 0), "News Reader's signal over x402"),
  );

  // last decision
  const last = a.last;
  const decision = last
    ? h("div", { class: "decision" },
        h("div", { class: "chips" },
          chip(String(last.action || "hold").toUpperCase(), last.action === "buy" ? "chip-good" : last.action === "sell" ? "chip-bad" : ""),
          chip(last.by === "llm" ? "decided by the LLM" : "decided by the genes", last.by === "llm" ? "chip-main" : "chip-accent"),
          last.at ? h("span", { class: "muted small" }, `${when(last.at)}, ${ago(last.at)}`) : null,
        ),
        h("blockquote", { text: last.reason || "(no reason given)" }),
      )
    : h("p", { class: "muted", text: "No decision yet. Agents think a few times a day; each thought costs energy." });

  // trades
  const trades = S.events.filter((e) => e.kind === "trade" && (e.agent === a.name || (a.id && e.account === a.id))).slice(-8).reverse();
  const tradeList = trades.length
    ? h("ul", { class: "rows" }, trades.map((t) => h("li", { class: "row" },
        h("div", { class: "row-main" },
          h("strong", {}, t.from === "HBAR" ? "Sold" : "Bought", " "),
          `${fmt(t.amount)} ${t.from || ""} for ${fmt(t.out)} ${t.to || ""}`,
          isNum(t.price) ? h("span", { class: "muted" }, ` at $${t.price.toFixed(4)}`) : null,
          t.error ? h("div", { class: "small bad-text" }, String(t.error).slice(0, 160)) : null,
        ),
        h("div", { class: "row-meta" }, t.ok ? chip("done", "chip-good") : chip("failed", "chip-bad"), h("span", { class: "muted small" }, when(t.at)), txLink(t.tx, "HashScan")),
      )))
    : h("p", { class: "muted", text: "No trades in the log yet." });

  // genes
  const g = a.genes;
  const genes = g
    ? h("div", { class: "genes" }, C.GENE_KEYS.map((k) => geneBar(k, g[k])))
    : h("p", { class: "muted", text: "Genes not available." });
  let persona = null;
  if (g && C.GENE_KEYS.every((k) => isNum(g[k]))) persona = h("ul", { class: "persona" }, C.describeGenes(g).map((line) => h("li", { text: line })));

  put(box, 
    head, ids, ensLive, family,
    h("div", { class: "agent-grid" },
      h("div", { class: "agent-col" },
        h("h4", { text: "Books" }), books,
        h("h4", { text: "Last decision" }), decision,
        h("h4", { text: "Recent trades" }), tradeList,
      ),
      h("div", { class: "agent-col" },
        h("h4", { text: "Genes" }), genes,
        persona ? [h("h4", { text: "What its brain is told" }), persona] : null,
      ),
    ),
  );
}

function stat(label, big, sub) {
  return h("div", { class: "stat" }, h("div", { class: "stat-label", text: label }), h("div", { class: "stat-big", text: big }), sub ? h("div", { class: "stat-sub", text: sub }) : null);
}

function geneBar(k, v) {
  const info = C.GENE_INFO[k];
  const f = C.geneFraction(k, v);
  const spec = C.GENE_SPECS[k];
  let bar;
  if (spec.min < 0) {
    // centred bar for -1..1
    const left = Math.min(0.5, f), width = Math.abs(f - 0.5);
    bar = h("div", { class: "bar bar-centred" }, h("div", { class: "bar-mid" }), h("div", { class: "bar-fill", style: `left:${(left * 100).toFixed(1)}%;width:${(width * 100).toFixed(1)}%` }));
  } else {
    bar = h("div", { class: "bar" }, h("div", { class: "bar-fill", style: `width:${(f * 100).toFixed(1)}%` }));
  }
  return h("div", { class: "gene", role: "group", "aria-label": `${info.label} ${isNum(v) ? info.fmt(v) : "-"}` },
    h("div", { class: "gene-top" }, h("span", { class: "gene-label", text: info.label }), h("span", { class: "gene-val", text: isNum(v) ? info.fmt(v) : "-" })),
    bar,
    h("div", { class: "gene-mean", text: info.meaning }),
  );
}

// ---------------------------------------------------------------------------------------------
// 4. Evolution: charts

function timeTicks(t0, t1, n) {
  const M = 60000, Hr = 60 * M, D = 24 * Hr;
  const steps = [M, 2 * M, 5 * M, 10 * M, 15 * M, 30 * M, Hr, 2 * Hr, 3 * Hr, 6 * Hr, 12 * Hr, D, 2 * D, 7 * D];
  const step = steps.find((st) => (t1 - t0) / st <= n) || 14 * D;
  const off = new Date().getTimezoneOffset() * M;
  const out = [];
  // align ticks to local wall-clock boundaries (local ms = utc ms - offset)
  for (let t = Math.ceil((t0 - off) / step) * step + off; t <= t1 && out.length < 40; t += step) out.push(t);
  return { ticks: out, step };
}

function fmtTimeTick(t, step) {
  const d = new Date(t);
  if (step >= 24 * 3600000) return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/**
 * A line chart in plain SVG: recessive grid, black-cased lines (the brand's yellow and green
 * need the casing on white), direct labels at line ends for up to 4 series, a legend, a
 * crosshair tooltip, and a table of the numbers.
 */
function lineChart(o) {
  const series = o.series.filter((x) => x.points.length);
  const wrap = h("div", { class: "chart" });
  if (!series.length) {
    wrap.append(h("p", { class: "muted", text: o.empty || "No data yet." }));
    return wrap;
  }
  const width = Math.max(280, Math.floor(o.width || 600));
  const height = o.height || 250;
  const labels = series.length <= 4 && o.directLabels !== false;
  const longest = labels ? Math.max(...series.map((x) => String(x.name).length)) : 0;
  const m = { l: 54, r: labels ? Math.min(150, 16 + longest * 7.6) : 14, t: 14, b: 30 };
  const pw = width - m.l - m.r, ph = height - m.t - m.b;
  const xs = series.flatMap((x) => x.points.map((p) => p.x));
  const ys = series.flatMap((x) => x.points.map((p) => p.y));
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x0 === x1) {
    const pad = o.time ? 30 * 60000 : 1;
    x0 -= pad;
    x1 += pad;
  }
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (o.includeZero) {
    y0 = Math.min(0, y0);
    y1 = Math.max(0, y1);
  }
  const yt = C.niceTicks(y0, y1, Math.max(3, Math.min(6, Math.floor(ph / 40))));
  y0 = yt[0];
  y1 = yt[yt.length - 1];
  const SX = (v) => m.l + ((v - x0) / (x1 - x0)) * pw;
  const SY = (v) => m.t + (1 - (v - y0) / (y1 - y0 || 1)) * ph;
  const svg = s("svg", { width, height, viewBox: `0 0 ${width} ${height}`, class: "chart-svg", role: "img", "aria-label": o.label || "chart" });

  for (const v of yt) {
    const y = SY(v);
    svg.append(s("line", { x1: m.l, x2: width - m.r, y1: y, y2: y, class: v === 0 && o.includeZero ? "grid grid-zero" : "grid" }));
    svg.append(s("text", { x: m.l - 8, y: y + 4, class: "axis-label", "text-anchor": "end" }, o.yFmt ? o.yFmt(v) : String(v)));
  }
  const nx = Math.max(2, Math.floor(pw / 90));
  if (o.time) {
    const { ticks, step } = timeTicks(x0, x1, nx);
    for (const t of ticks) svg.append(s("text", { x: SX(t), y: height - 9, class: "axis-label", "text-anchor": "middle" }, fmtTimeTick(t, step)));
  } else {
    for (const t of C.niceTicks(x0, x1, nx).filter((t) => t >= x0 && t <= x1 && Number.isInteger(t))) svg.append(s("text", { x: SX(t), y: height - 9, class: "axis-label", "text-anchor": "middle" }, String(t)));
  }
  svg.append(s("line", { x1: m.l, x2: width - m.r, y1: height - m.b, y2: height - m.b, class: "axis" }));
  if (o.xName) svg.append(s("text", { x: width - m.r, y: height - m.b - 6, class: "axis-name", "text-anchor": "end" }, o.xName));

  const dimOthers = series.some((x) => x.focus);
  for (const x of series) {
    const op = dimOthers && !x.focus ? 0.35 : 1;
    const w = x.focus ? 3.5 : x.width || 2.5;
    if (x.points.length === 1) {
      const p = x.points[0];
      svg.append(s("circle", { cx: SX(p.x), cy: SY(p.y), r: 5, fill: x.color, stroke: "#000", "stroke-width": 2, opacity: op }));
      continue;
    }
    const d = x.points.map((p, i) => `${i ? "L" : "M"}${SX(p.x).toFixed(1)},${SY(p.y).toFixed(1)}`).join("");
    if (x.casing !== false) svg.append(s("path", { d, class: "line-casing", "stroke-width": w + 2.5, opacity: op }));
    svg.append(s("path", { d, fill: "none", stroke: x.color, "stroke-width": w, "stroke-dasharray": x.dash || null, "stroke-linejoin": "round", "stroke-linecap": "round", opacity: op }));
  }

  if (labels) {
    const ends = series.map((x) => ({ name: x.name, y: SY(x.points[x.points.length - 1].y), x: SX(x.points[x.points.length - 1].x) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
    const over = ends.length ? ends[ends.length - 1].y - (height - m.b) : 0;
    if (over > 0) for (const e of ends) e.y -= over;
    for (const e of ends) svg.append(s("text", { x: Math.min(e.x + 8, width - m.r + 8), y: e.y + 4, class: "end-label" }, e.name));
  }

  // crosshair + tooltip
  const allX = [...new Set(xs)].sort((a, b) => a - b);
  const hair = s("line", { y1: m.t, y2: height - m.b, class: "hair", visibility: "hidden" });
  const dots = s("g", { visibility: "hidden" });
  svg.append(hair, dots);
  const tip = h("div", { class: "tip", hidden: true });
  const hit = s("rect", { x: m.l, y: m.t, width: pw, height: ph, fill: "transparent", class: "hit" });
  const show = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / (r.width || width)) * width;
    const xv = x0 + ((px - m.l) / pw) * (x1 - x0);
    let best = allX[0];
    for (const v of allX) if (Math.abs(v - xv) < Math.abs(best - xv)) best = v;
    const cx = SX(best);
    hair.setAttribute("x1", cx);
    hair.setAttribute("x2", cx);
    hair.setAttribute("visibility", "visible");
    put(dots);
    const rows = [];
    for (const x of series) {
      const p = x.points.find((q) => q.x === best);
      if (!p) continue;
      dots.append(s("circle", { cx, cy: SY(p.y), r: 4.5, fill: x.color, stroke: "#000", "stroke-width": 2 }));
      rows.push({ x, p });
    }
    dots.setAttribute("visibility", "visible");
    rows.sort((a, b) => b.p.y - a.p.y);
    put(tip, 
      h("div", { class: "tip-head", text: o.xFmt ? o.xFmt(best) : String(best) }),
      ...rows.slice(0, 10).map(({ x, p }) => h("div", { class: "tip-row" },
        h("span", { class: "tip-key", style: `border-top-color:${x.color};${x.dash ? "border-top-style:dashed;" : ""}` }),
        h("strong", { text: o.yFmt ? o.yFmt(p.y, true) : String(p.y) }),
        h("span", { class: "muted", text: x.name }))),
      rows.length > 10 ? h("div", { class: "muted small", text: `and ${rows.length - 10} more` }) : null,
    );
    tip.hidden = false;
    const tw = tip.offsetWidth || 180;
    const left = cx + 14 + tw > width ? cx - 14 - tw : cx + 14;
    tip.style.left = `${Math.max(0, left)}px`;
    tip.style.top = `${m.t}px`;
  };
  const hide = () => {
    hair.setAttribute("visibility", "hidden");
    dots.setAttribute("visibility", "hidden");
    tip.hidden = true;
  };
  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerdown", show);
  hit.addEventListener("pointerleave", hide);
  svg.append(hit);

  const legend = h("div", { class: "legend" }, series.map((x) => {
    const key = h("span", { class: "legend-key", style: `border-top-color:${x.color};${x.dash ? "border-top-style:dashed;" : ""}` });
    return o.onLegend
      ? h("button", { type: "button", class: `legend-item${x.focus ? " legend-on" : ""}`, onclick: () => o.onLegend(x.key) }, key, x.name)
      : h("span", { class: "legend-item" }, key, x.name);
  }));

  const table = h("details", { class: "numbers" },
    h("summary", { text: "Show the numbers" }),
    h("div", { class: "table-scroll" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", { text: o.xName || "x" }), series.map((x) => h("th", { text: x.name })))),
      h("tbody", {}, allX.slice(-200).map((xv) => h("tr", {},
        h("td", { text: o.xFmt ? o.xFmt(xv) : String(xv) }),
        series.map((x) => {
          const p = x.points.find((q) => q.x === xv);
          return h("td", { text: p ? (o.yFmt ? o.yFmt(p.y, true) : String(p.y)) : "" });
        })))),
    )),
  );

  wrap.append(h("div", { class: "chart-box" }, svg, tip), legend, table);
  return wrap;
}

function chartWidth(el) {
  return Math.max(280, (el && el.clientWidth) || 600);
}

function renderEvolution(st) {
  // nursery
  const nb = $("#nursery-body");
  const n = st.nursery;
  const curve = n && Array.isArray(n.curve) ? n.curve : [];
  const fx = (v, precise) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(precise ? 2 : 1)}%`;
  const facts = n
    ? h("div", { class: "kv-row" },
        n.dna ? h("span", {}, "Champion ", h("span", { class: "mono", text: n.dna })) : null,
        isNum(n.unseenFitness) ? h("span", {}, "Unseen fitness ", h("strong", { text: fx(n.unseenFitness, true) })) : null,
        h("span", {}, `${curve.length} generations`),
        n.ranAt ? h("span", { class: "muted" }, `ran ${when(n.ranAt)}`) : null,
      )
    : null;
  put(nb, 
    facts || h("p", { class: "muted", text: "The nursery has not run yet." }),
    lineChart({
      width: chartWidth(nb), height: 250, label: "Nursery fitness per generation", includeZero: true, xName: "generation",
      yFmt: fx, xFmt: (g) => `Generation ${g}`,
      empty: "The nursery curve appears after its first run.",
      series: [
        { key: "best", name: "best", color: "#5294FF", points: curve.map((c) => ({ x: c.gen, y: c.best })) },
        { key: "mean", name: "mean", color: "#000000", dash: "6 5", casing: false, width: 2, points: curve.map((c) => ({ x: c.gen, y: c.mean })) },
        { key: "unseen", name: "unseen", color: "#FACC00", points: curve.map((c) => ({ x: c.gen, y: c.valBest })) },
      ],
    }),
  );

  // energy over time
  const eb = $("#energy-body");
  const agents = st.agents || [];
  const byName = new Map(agents.map((a) => [a.name, a]));
  const series = C.energySeries(S.events);
  if (S.source === "engine" && S.fetchedAt) {
    for (const a of agents) {
      if (!a.alive || !isNum(a.energy)) continue;
      let x = series.find((q) => q.agent === a.name);
      if (!x) series.push((x = { agent: a.name, points: [] }));
      const lastT = x.points.length ? x.points[x.points.length - 1].t : 0;
      if (S.fetchedAt > lastT) x.points.push({ t: S.fetchedAt, energy: a.energy, wealth: isNum(a.wealth) ? a.wealth : null });
    }
  }
  // under selection each agent's book in dollars (a book starts at $1,000), else its energy in HBAR
  const books$ = series.some((x) => x.points.some((p) => isNum(p.wealth)));
  const eh = $("#energy-h");
  if (eh) eh.textContent = books$ ? "Books over time" : "Energy over time";
  const seasonsBox = $("#seasons-body");
  if (seasonsBox) {
    const ends = (st.seasons || []).filter((x) => x.status === "ends").slice(-8).reverse();
    put(seasonsBox, ends.length
      ? h("ul", { class: "seasons" }, ...ends.map((x) => h("li", {},
          h("span", { class: "muted", text: x.at ? new Date(x.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "" }), " ",
          x.winner ? [agentButton(x.winner), ` won, ${pct(x.edge ?? 0)} over just holding: a child`] : "no winner (nobody led holding by 1%)")))
      : h("p", { class: "muted", text: "A season ends every few ticks: the agent furthest ahead of just holding has a child." }));
  }
  put(eb, lineChart({
    width: chartWidth(eb), height: 250, label: books$ ? "Book over time per agent" : "Energy over time per agent", time: true, xName: "time",
    yFmt: (v, precise) => (books$ ? (precise ? `$${fmt(v)}` : `$${fmt(v, 0)}`) : precise ? `${fmt(v)} HBAR` : fmt(v, Math.abs(v) >= 100 ? 0 : 1)),
    xFmt: (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
    empty: "Energy is logged every 5 ticks; the lines grow as the colony lives.",
    onLegend: (name) => select(name, false),
    series: series.map((x) => {
      const a = byName.get(x.agent);
      return {
        key: x.agent,
        name: a && !a.alive ? `${x.agent} (dead)` : x.agent,
        color: a ? (a.alive ? C.rgbHex(C.agentColor(a)) : "#9A9A9A") : "#9A9A9A",
        focus: x.agent === S.selected,
        points: x.points.filter((p) => !books$ || isNum(p.wealth)).map((p) => ({ x: p.t, y: books$ ? p.wealth : p.energy })),
      };
    }),
  }));
}

// ---------------------------------------------------------------------------------------------
// 5. Guardrails

const STATUS_CHIP = { pending: "chip-accent", approved: "chip-good", denied: "chip-bad", expired: "" };

function stakeText(ap) {
  if (ap.status === "approved") return `Stake ${hbar(isNum(ap.stakeReturned) ? ap.stakeReturned : ap.stake)} returned to the agent`;
  if (ap.status === "denied") return `Stake ${hbar(isNum(ap.stakeKept) ? ap.stakeKept : ap.stake)} kept by the treasury`;
  if (ap.status === "expired") return `Stake ${hbar(ap.stake)}: the request expired`;
  return `Stake ${hbar(ap.stake)} held until the owner decides`;
}

function renderGuards(st) {
  // capital requests
  const ab = $("#approvals-body");
  const aps = [...(st.approvals || [])].sort((x, y) => String(y.createdAt ?? "").localeCompare(String(x.createdAt ?? "")));
  put(ab, 
    aps.length
      ? h("ul", { class: "cards" }, aps.slice(0, 30).map((ap) => h("li", { class: "mini-card" },
          h("div", { class: "mini-head" },
            ap.agent ? agentButton(ap.agent) : h("span", { text: "an agent" }),
            chip(ap.status || "pending", STATUS_CHIP[ap.status] ?? ""),
          ),
          h("div", { class: "mini-what" }, `asks for ${hbar(ap.hbarValue)} to ${ap.action || "buy"}`),
          ap.reason ? h("blockquote", { text: ap.reason }) : null,
          h("div", { class: "small" },
            `Quorum: ${(ap.yes || []).length} yes${(ap.yes || []).length ? ` (${ap.yes.join(", ")})` : ""}, ${(ap.no || []).length} no${(ap.no || []).length ? ` (${ap.no.join(", ")})` : ""}`),
          h("div", { class: "small" }, stakeText(ap)),
          h("div", { class: "kv-row small" },
            ap.createdAt ? h("span", { class: "muted" }, `asked ${when(ap.createdAt)}`) : null,
            ap.decidedAt ? h("span", { class: "muted" }, `decided ${when(ap.decidedAt)}`) : null,
            safeId(ap.scheduleId || ap.id) ? ext(X().schedule(ap.scheduleId || ap.id), "scheduled transfer", "ext") : null,
            txLink(ap.tx, "owner's signature"),
          ),
        )))
      : h("p", { class: "muted", text: "No capital requests yet. A big move goes to a vote of the other agents; if it passes, the agent stakes a deposit and a scheduled transfer waits for the owner." }),
  );

  // lessons
  const lb = $("#lessons-body");
  const abEvents = S.events.filter((e) => e.kind === "antibody");
  const lessons = [...(st.antibodies || [])].reverse();
  put(lb, 
    lessons.length
      ? h("ul", { class: "rows" }, lessons.slice(0, 20).map((x) => {
          const ev = abEvents.find((e) => e.text === x.text && e.at === x.at);
          const loss = ev && isNum(ev.lossPct) ? ev.lossPct : x.lossPct;
          return h("li", { class: "row" },
            h("div", { class: "row-main" }, h("blockquote", { text: x.text })),
            h("div", { class: "row-meta" },
              x.from ? h("span", {}, "from ", agentButton(x.from)) : null,
              isNum(loss) ? chip(`after a ${loss.toFixed(1)}% loss`, "chip-bad") : null,
              h("span", { class: "muted small" }, when(x.at)),
              ev ? msgLink(ev.seq) : null,
            ),
          );
        }))
      : h("p", { class: "muted", text: "No lessons yet. When a trade loses more than the scar law allows, the agent writes a one-line lesson that every later decision reads." }),
  );

  // votes, stakes, blocked, laws
  const gb = $("#log-body");
  const kinds = { all: ["vote", "stake", "blocked", "law"], vote: ["vote"], stake: ["stake"], blocked: ["blocked"], law: ["law"] };
  const filterBar = h("div", { class: "filters", role: "group", "aria-label": "Filter the log" },
    [["all", "All"], ["vote", "Votes"], ["stake", "Stakes"], ["blocked", "Blocked"], ["law", "Laws"]].map(([k, label]) =>
      h("button", { type: "button", class: `btn btn-small${S.logFilter === k ? " btn-on" : ""}`, "aria-pressed": S.logFilter === k ? "true" : "false", onclick: () => { S.logFilter = k; render(); } }, label)),
  );
  const log = S.events.filter((e) => kinds[S.logFilter].includes(e.kind)).slice(-60).reverse();
  put(gb, 
    filterBar,
    log.length
      ? h("ul", { class: "rows" }, log.map(logRow))
      : h("p", { class: "muted", text: S.logFilter === "blocked" ? "Nothing blocked yet. An agent trying to write its own fitness is rejected on-chain and shows up here." : "Nothing here yet." }),
  );
}

function blockedLink(e) {
  const label = e.chain === "sepolia" || /^0x/.test(String(e.tx || "")) ? "Etherscan" : "HashScan";
  if (safeId(e.tx)) return txLink(e.tx, label);
  if (typeof e.link === "string" && /^https:\/\/[\w.-]+\//.test(e.link)) return ext(e.link, label);
  return null;
}

function logRow(e) {
  let main, tag;
  if (e.kind === "vote") {
    tag = chip(e.passed ? "vote passed" : "vote failed", e.passed ? "chip-good" : "chip-bad");
    const yes = Array.isArray(e.yes) ? e.yes : [], no = Array.isArray(e.no) ? e.no : [];
    main = [h("strong", { text: e.idea || "an idea" }), h("div", { class: "small muted", text: `${yes.length} yes${yes.length ? ` (${yes.join(", ")})` : ""}, ${no.length} no${no.length ? ` (${no.join(", ")})` : ""}` })];
  } else if (e.kind === "stake") {
    tag = chip("stake", "chip-accent");
    main = `posted a stake of ${hbar(e.stake)} to ask the owner`;
  } else if (e.kind === "blocked") {
    tag = chip("rejected on-chain", "chip-bad");
    main = [h("strong", { text: String(e.what || "an action") }), e.error ? h("div", { class: "small bad-text", text: String(e.error).slice(0, 200) }) : null];
  } else {
    tag = chip(e.status === "proposed" ? "law proposed" : "law changed", "chip-main");
    const to = e.to ?? e.value;
    main = e.key
      ? [h("strong", { text: String(e.key) }), ` ${e.from != null ? `from ${e.from} ` : ""}to ${to ?? "?"}`, e.by ? h("span", { class: "muted" }, ` (${e.status === "proposed" ? "proposed" : "set"} by ${e.by})`) : null]
      : String(e.text || e.what || "a law change");
  }
  return h("li", { class: "row" },
    h("div", { class: "row-main" }, e.agent ? [agentButton(e.agent), " "] : null, main),
    h("div", { class: "row-meta" }, tag, h("span", { class: "muted small" }, when(e.at)), e.kind === "blocked" ? blockedLink(e) : null, msgLink(e.seq)),
  );
}

// ---------------------------------------------------------------------------------------------
// 6. How it works (static text in index.html; links and laws filled in here)

// ---------------------------------------------------------------------------------------------
// Marketplace: what the colony sells, who bought it, and each agent's books (Hedera: Most
// Profitable Agent asks for revenue from counterparties other than the builder, and a ledger)

function renderMarket(st) {
  const offer = $("#offer-body");
  const salesBox = $("#sales-body");
  if (!offer || !salesBox) return;
  const signals = S.events.filter((e) => e.kind === "signal");
  const last = signals.at(-1);
  const revealed = [...signals].reverse().find((e) => e.revealed || (!e.sealed && e.why));
  const sample = revealed ? (revealed.revealed || revealed) : null;
  const seller = last && st.agents.find((a) => a.alive && (a.name === last.agent || a.id === last.account));
  put(offer,
    last
      ? h("div", { class: "kv-row" },
          h("span", {}, "Seller ", seller ? agentButton(seller.name) : h("span", { class: "mono", text: String(last.agent || "") })),
          last.account ? h("span", {}, "pays into ", accountLink(last.account)) : null,
          h("span", {}, "price ", h("strong", { text: `${((last.priceTinybar || 5e6) / 1e8).toFixed(2)} HBAR` })),
          last.at ? h("span", { class: "muted small" }, `latest read ${ago(last.at)}`) : null,
        )
      : h("p", { class: "muted", text: "No read published yet." }),
    h("div", { class: "buy" },
      h("p", { class: "small" }, "Buy it: ", h("code", { text: "GET /signal" }), " answers 402 with what to pay; ",
        ext("buyer/buy-signal.mjs", "buyer/buy-signal.mjs", "ext mono"), " pays from your own testnet account in one command."),
    ),
    sample
      ? h("div", { class: "decision" },
          h("div", { class: "chips" }, chip("a revealed read", "chip-accent"), isNum(sample.score) ? chip(`score ${sample.score >= 0 ? "+" : ""}${sample.score}`, sample.score > 0 ? "chip-good" : sample.score < 0 ? "chip-bad" : "") : null, sample.at ? h("span", { class: "muted small" }, when(sample.at)) : null),
          h("blockquote", { text: sample.why || "" }),
        )
      : null,
  );

  const sales = S.events.filter((e) => e.kind === "sale").slice().reverse();
  const total = sales.reduce((n, e) => n + (isNum(e.hbar) ? e.hbar : 0), 0);
  const outside = sales.filter((e) => e.outsider).reduce((n, e) => n + (isNum(e.hbar) ? e.hbar : 0), 0);
  const ledger = sales.length
    ? h("ul", { class: "rows" }, sales.slice(0, 12).map((e) => h("li", { class: "row" },
        h("div", { class: "row-main" },
          h("strong", { text: `${fmt(e.hbar)} HBAR` }), " to ", e.agent ? agentButton(e.agent) : "a reader",
          e.buyer ? [" from ", accountLink(e.buyer)] : null,
        ),
        h("div", { class: "row-meta" }, e.outsider ? chip("outsider", "chip-good") : chip("insider", ""), h("span", { class: "muted small" }, when(e.at)), txLink(e.tx, "HashScan")),
      )))
    : h("p", { class: "muted", text: "No sales yet." });
  const earners = st.agents.filter((a) => a.books && (a.books.sales || a.books.rentPaid || a.books.thinkPaid));
  const booksTable = earners.length
    ? h("ul", { class: "rows small" }, earners.slice().sort((x, y) => (y.books.sales || 0) - (x.books.sales || 0)).slice(0, 8).map((a) => {
        const b = a.books;
        const spent = (b.rentPaid || 0) + (b.thinkPaid || 0) + (b.dataPaid || 0);
        return h("li", { class: "row" },
          h("div", { class: "row-main" }, agentButton(a.name), a.alive ? null : h("span", { class: "muted" }, " (dead)")),
          h("div", { class: "row-meta" }, h("span", {}, `earned ${hbar(b.sales || 0)}`), h("span", { class: "muted" }, ` of which outside ${hbar(b.salesFromOutsiders || 0)}`), h("span", {}, ` spent ${hbar(spent)}`)),
        );
      }))
    : null;
  put(salesBox,
    h("div", { class: "books" }, stat("Sales", hbar(total), `${sales.length} payment${sales.length === 1 ? "" : "s"}`), stat("From outsiders", hbar(outside), "buyers that aren't the colony's")),
    ledger,
    booksTable ? [h("h4", { text: "Earned and spent, per agent" }), booksTable] : null,
  );
}

function renderHow(st) {
  const c = st.colony || {};
  const links = $("#how-links");
  put(links, 
    TOPIC ? h("span", {}, "Colony log: ", ext(X().topic(TOPIC), `HCS topic ${TOPIC}`, "ext mono")) : null,
    c.topics && safeId(c.topics.immune) ? h("span", {}, "Lessons: ", ext(X().topic(c.topics.immune), `HCS topic ${c.topics.immune}`, "ext mono")) : null,
    c.treasury && safeId(c.treasury.id) ? h("span", {}, "Treasury: ", accountLink(c.treasury.id)) : null,
    c.sepolia && c.sepolia.ensName ? h("span", {}, "ENS: ", ext(X().ens(c.sepolia.ensName), c.sepolia.ensName, "ext mono")) : null,
  );
  const lawsEl = $("#laws");
  const L = c.laws;
  if (!L) {
    put(lawsEl);
    return;
  }
  const se = isNum(c.startEnergy) ? c.startEnergy : null;
  const items = [
    ["Rent", `${L.rent} HBAR a tick`],
    ["Think fee", `${L.thinkFee} HBAR a thought`],
    ["Birth at", se ? `${fmt(L.birthAt * se)} HBAR` : `${L.birthAt}x start`],
    ["Death below", se ? `${fmt(L.dieAt * se)} HBAR` : `${L.dieAt}x start`],
    ["Big move", `${L.bigMove} HBAR`],
    ["Population", `${L.minPop} to ${L.maxPop}`],
    ["Mutation", `${L.mutation}`],
    ["Scar", `${L.scar}% loss`],
    ["Rent mandate", L.mandate != null ? `${L.mandate} HBAR cap` : null],
  ].filter(([, v]) => v != null && !/undefined/.test(v));
  put(lawsEl, h("h4", { text: "Laws of nature now" }), h("div", { class: "laws" }, items.map(([k, v]) => h("div", { class: "law" }, h("span", { class: "muted small", text: k }), h("strong", { text: v })))));
}

// ---------------------------------------------------------------------------------------------
// Boot

$("#show-dead").addEventListener("change", (e) => {
  S.showDead = !!e.target.checked;
  render();
});
let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(scheduleRender, 150);
});
setInterval(scheduleRender, 60000); // keep "x min ago" honest
renderSource();
boot();

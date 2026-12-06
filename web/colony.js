// Pure colony logic for the web page: genes, colours, the family-tree layout, the HCS log decoder
// and reconstruct(), which rebuilds the engine's /state from the colony's event log.
// No DOM here, so the same file runs in the browser and under `node --test`.

/** gene ranges, ported from colony/src/genome.ts */
export const GENE_SPECS = {
  size: { min: 0.05, max: 0.5, sigma: 0.05 },
  trend: { min: -1, max: 1, sigma: 0.25 },
  lookback: { min: 1, max: 24, sigma: 3 },
  trigger: { min: 0.2, max: 4, sigma: 0.4 },
  newsTrust: { min: 0, max: 1, sigma: 0.15 },
  hold: { min: 1, max: 48, sigma: 6 },
  stop: { min: 1, max: 10, sigma: 1 },
  take: { min: 1, max: 15, sigma: 1.5 },
  thinkRate: { min: 4, max: 96, sigma: 10 },
  caution: { min: 0, max: 1, sigma: 0.15 },
};

export const GENE_KEYS = Object.keys(GENE_SPECS);

/** short label, value text and plain meaning for every gene */
export const GENE_INFO = {
  size: { label: "Trade size", fmt: (v) => `${Math.round(v * 100)}%`, meaning: "share of what it holds traded at once" },
  trend: { label: "Momentum", fmt: (v) => (v >= 0 ? "+" : "") + v.toFixed(2), meaning: "-1 buys dips and sells rallies, +1 follows momentum" },
  lookback: { label: "Lookback", fmt: (v) => `${v.toFixed(1)} h`, meaning: "hours of price history behind its signal" },
  trigger: { label: "Trigger", fmt: (v) => `${v.toFixed(2)}%`, meaning: "price move needed before it acts" },
  newsTrust: { label: "News trust", fmt: (v) => v.toFixed(2), meaning: "how much it listens to News Reader (0 ignores it)" },
  hold: { label: "Hold", fmt: (v) => `${v.toFixed(1)} h`, meaning: "how long it means to hold a position" },
  stop: { label: "Stop loss", fmt: (v) => `${v.toFixed(1)}%`, meaning: "loss at which it cuts the position" },
  take: { label: "Take profit", fmt: (v) => `${v.toFixed(1)}%`, meaning: "gain at which it cashes out" },
  thinkRate: { label: "Think rate", fmt: (v) => `${Math.round(v)} / day`, meaning: "decisions per day; every thought costs energy" },
  caution: { label: "Caution", fmt: (v) => v.toFixed(2), meaning: "0 bold, 1 asks the colony and the owner before big moves" },
};

export const SPECIES = ["watcher", "reader", "swapper"];
export const SPECIES_INFO = {
  watcher: "Watcher: trades on price action",
  reader: "News Reader: reads the news and sells its signal over x402",
  swapper: "Swapper: trades on SaucerSwap",
};

/** every event kind the engine writes (colony/src/events.ts) */
export const KINDS = ["genesis", "birth", "death", "decision", "trade", "vote", "stake", "approval", "antibody", "fitness", "books", "blocked", "law", "sale", "nursery", "name", "fed", "season"];

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const num = (v, d = 0) => (isNum(v) ? v : isNum(Number(v)) && v !== null && v !== "" ? Number(v) : d);

/** where a gene sits in its range, 0..1 */
export function geneFraction(k, v) {
  const s = GENE_SPECS[k];
  if (!s || !isNum(v)) return 0;
  return Math.min(1, Math.max(0, (v - s.min) / (s.max - s.min)));
}

const clampGene = (k, v) => Math.min(GENE_SPECS[k].max, Math.max(GENE_SPECS[k].min, v));

/** "size=0.119;trend=-0.408;..." -> genes (port of parseDna; throws on a missing gene) */
export function parseDna(s) {
  const g = {};
  for (const part of String(s).split(";")) {
    const [k, v] = part.split("=");
    if (k in GENE_SPECS) g[k] = clampGene(k, Number(v));
  }
  for (const k of GENE_KEYS) if (!Number.isFinite(g[k])) throw new Error(`dna is missing ${k}`);
  return g;
}

/** the genes in plain words: the persona the brain is given (port of describeGenes) */
export function describeGenes(g) {
  const pct = (v) => `${v.toFixed(1)}%`;
  return [
    g.trend > 0.3 ? "you follow momentum" : g.trend < -0.3 ? "you buy dips and sell rallies" : "you have no strong view on momentum",
    `you look back ${Math.round(g.lookback)} hours and act on moves of about ${pct(g.trigger)}`,
    `you trade about ${Math.round(g.size * 100)}% of what you hold at a time`,
    g.newsTrust > 0.6 ? "you trust the news a lot" : g.newsTrust < 0.25 ? "you mostly ignore the news" : "you weigh the news a little",
    `you plan to hold for about ${Math.round(g.hold)} hours, cut losses at ${pct(g.stop)} and take profit at ${pct(g.take)}`,
    g.caution > 0.6 ? "you are careful and ask before big moves" : g.caution < 0.3 ? "you are bold" : "you are moderately careful",
  ];
}

const BASE_HUE = { watcher: 215, reader: 30, swapper: 140 };

/** body colour: the species hue, shifted by `trend`, lighter for small traders (port of tint) */
export function tint(g, species) {
  const h = ((BASE_HUE[species] ?? 215) + g.trend * 22 + 360) % 360;
  const s = 0.55 + 0.3 * g.caution;
  const l = 0.62 - 0.22 * ((g.size - GENE_SPECS.size.min) / (GENE_SPECS.size.max - GENE_SPECS.size.min));
  return hslToRgb(h, s, l);
}

export function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255));
}

export const rgbHex = (rgb) => "#" + rgb.map((v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, "0")).join("");

/** black or white text on a fill, whichever reads better */
export function inkOn(rgb) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? "#000000" : "#ffffff";
}

/** an agent's colour, falling back to its species hue when the genes are unknown */
export function agentColor(a) {
  const neutral = { size: 0.275, trend: 0, caution: 0.5 };
  const g = a && a.genes && isNum(a.genes.trend) && isNum(a.genes.size) && isNum(a.genes.caution) ? a.genes : neutral;
  return tint(g, a && a.species);
}

// ---------------------------------------------------------------------------------------------
// Explorer links

export function explorer(network = "testnet") {
  const net = network === "mainnet" ? "mainnet" : "testnet";
  const base = `https://hashscan.io/${net}`;
  const mirror = net === "mainnet" ? "https://mainnet.mirrornode.hedera.com" : "https://testnet.mirrornode.hedera.com";
  return {
    hashscan: base,
    mirror,
    account: (id) => `${base}/account/${id}`,
    topic: (id) => `${base}/topic/${id}`,
    schedule: (id) => `${base}/schedule/${id}`,
    /** Hedera ids (0.0.N@s.n) go to HashScan; 0x hashes are Sepolia (Bloxchain, ENS) */
    // HashScan wants 0.0.N-seconds-nanos, not the SDK's 0.0.N@seconds.nanos
    tx: (tx) => (/^0x[0-9a-fA-F]{64}$/.test(String(tx)) ? `https://sepolia.etherscan.io/tx/${tx}` : `${base}/transaction/${String(tx).replace("@", "-").replace(/\.(\d+)$/, "-$1")}`),
    /** an EVM transaction on Hedera itself (by its 0x hash), on HashScan */
    hederaEvmTx: (hash) => `${base}/transaction/${hash}`,
    /** the exact HCS message, as JSON from the mirror node */
    message: (topic, seq) => `${mirror}/api/v1/topics/${topic}/messages/${seq}`,
    ens: (name) => `https://sepolia.app.ens.domains/${name}`,
    evmAddress: (addr) => `https://sepolia.etherscan.io/address/${addr}`,
  };
}

// ---------------------------------------------------------------------------------------------
// The HCS log

function b64bytes(s) {
  const bin = atob(String(s || ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(parts) {
  const n = parts.reduce((t, p) => t + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * Mirror-node topic messages (any order, any number of pages) -> colony events, oldest first.
 * Chunked messages are joined as bytes before UTF-8 decoding (a chunk can split a character);
 * incomplete chunk groups are left out until the rest arrives. Each event gets `seq` (its first
 * chunk's sequence number) and `consensusAt`.
 */
export function decodeMirrorMessages(messages) {
  return decodeMirror(messages).events;
}

/**
 * The same, for reading page by page: also returns `pending`, the raw messages of chunk groups
 * that are not complete yet. Pass them back in with the next page.
 */
export function decodeMirror(messages) {
  const sorted = [...(messages || [])].filter((m) => m && m.message != null).sort((a, b) => num(a.sequence_number) - num(b.sequence_number));
  const groups = new Map();
  const out = [];
  const td = new TextDecoder();
  const emit = (first, bytes) => {
    let body;
    try {
      body = JSON.parse(td.decode(bytes));
    } catch {
      return;
    }
    if (!body || typeof body !== "object" || !body.kind) return;
    if (body.seq == null) body.seq = num(first.sequence_number, undefined);
    body.consensusAt = first.consensus_timestamp;
    out.push(body);
  };
  for (const m of sorted) {
    const ci = m.chunk_info;
    if (!ci || !(num(ci.total, 1) > 1)) {
      try {
        emit(m, b64bytes(m.message));
      } catch { /* bad base64: skip */ }
      continue;
    }
    const it = ci.initial_transaction_id || {};
    const key = it.transaction_valid_start ? `${it.account_id}@${it.transaction_valid_start}#${it.nonce ?? 0}` : `seq${m.sequence_number}`;
    const g = groups.get(key) || { total: num(ci.total, 1), parts: [], raw: [], first: null };
    try {
      g.parts[num(ci.number, 1) - 1] = b64bytes(m.message);
    } catch {
      continue;
    }
    g.raw.push(m);
    if (!g.first || num(m.sequence_number) < num(g.first.sequence_number)) g.first = m;
    groups.set(key, g);
    let have = 0;
    for (let i = 0; i < g.total; i++) if (g.parts[i]) have++;
    if (have === g.total) {
      emit(g.first, concatBytes(g.parts));
      groups.delete(key);
    }
  }
  const pending = [...groups.values()].flatMap((g) => g.raw);
  return { events: out.sort((a, b) => num(a.seq) - num(b.seq)), pending };
}

/** a stable identity for an event, shared by the SSE copy and the HCS copy */
export const eventKey = (e) => `${e.kind}|${e.at}|${e.agent ?? ""}|${e.id ?? ""}|${e.status ?? ""}`;

/** merge event lists, dropping duplicates, oldest first */
export function mergeEvents(...lists) {
  const seen = new Map();
  for (const list of lists) {
    for (const e of list || []) {
      if (!e || typeof e !== "object" || !e.kind) continue;
      const k = eventKey(e);
      const prev = seen.get(k);
      seen.set(k, prev ? { ...e, ...prev, seq: prev.seq ?? e.seq } : e);
    }
  }
  return sortEvents([...seen.values()]);
}

export function sortEvents(evs) {
  return evs
    .map((e, i) => ({ e, i }))
    .sort((x, y) => {
      const a = String(x.e.at ?? ""), b = String(y.e.at ?? "");
      if (a !== b) return a < b ? -1 : 1;
      if (isNum(x.e.seq) && isNum(y.e.seq) && x.e.seq !== y.e.seq) return x.e.seq - y.e.seq;
      return x.i - y.i;
    })
    .map((x) => x.e);
}

// ---------------------------------------------------------------------------------------------
// reconstruct: the event log -> the same shape as the engine's GET /state

const emptyBooks = (born) => ({ born, rentPaid: 0, thoughts: 0, thinkPaid: 0, trades: 0, tradeFees: 0, sales: 0, salesFromOutsiders: 0, dataPaid: 0 });

/**
 * Rebuild the colony from its event log (the HCS topic or the SSE stream). Gives `colony`,
 * `agents`, `approvals`, `antibodies` and `nursery` in the /state shape, as far as the events
 * allow: energy and fitness come from the latest `books` event (every 5 ticks) or the death
 * record, and the tick is estimated from the number of books events (`colony.tickApprox`).
 */
export function reconstruct(events, opts = {}) {
  const evs = sortEvents((events || []).filter((e) => e && typeof e === "object" && typeof e.kind === "string"));
  const net = opts.network || "testnet";
  const colony = {
    name: "colony", network: net, treasury: { id: null }, topics: { colony: opts.topic ?? null, immune: null },
    tick: 0, tickApprox: true, startEnergy: null, createdAt: null, laws: null,
  };
  const agents = new Map();
  const byAccount = new Map();
  const approvals = new Map();
  const antibodies = [];
  const decisions = new Map();
  let nursery = null;
  const seasons = [];
  let price = null;
  let books = 0;
  let llm = false;
  let decided = 0;

  const agentOf = (e) => (e.agent && agents.get(e.agent)) || (e.account && byAccount.get(e.account)) || null;

  for (const e of evs) {
    switch (e.kind) {
      case "genesis": {
        if (e.colony) colony.name = String(e.colony);
        if (e.network) colony.network = String(e.network);
        if (e.treasury) colony.treasury = typeof e.treasury === "object" ? { ...e.treasury } : { id: String(e.treasury) };
        if (e.topics && typeof e.topics === "object") colony.topics = { ...colony.topics, ...e.topics };
        if (e.laws && typeof e.laws === "object") colony.laws = { ...e.laws };
        if (isNum(e.startEnergy)) colony.startEnergy = e.startEnergy;
        colony.createdAt = e.at ?? null;
        break;
      }
      case "nursery": {
        const curve = (Array.isArray(e.curve) ? e.curve : []).map((c) =>
          Array.isArray(c) ? { gen: num(c[0]), best: num(c[1]), mean: num(c[2]), valBest: num(c[3]) } : { gen: num(c.gen), best: num(c.best), mean: num(c.mean), valBest: num(c.valBest) });
        nursery = { ranAt: e.at ?? null, dna: e.dna ?? null, unseenFitness: isNum(e.unseenFitness) ? e.unseenFitness : null, gens: e.gens ?? curve.length, genes: e.genes ?? null, curve };
        break;
      }
      case "birth": {
        if (!e.agent) break;
        let genes = null;
        if (e.genes && typeof e.genes === "object") genes = e.genes;
        else if (typeof e.genes === "string") {
          try {
            genes = parseDna(e.genes);
          } catch {
            genes = null;
          }
        }
        const end = e.endowment && typeof e.endowment === "object" ? e.endowment : {};
        const a = {
          name: String(e.agent), species: SPECIES.includes(e.species) ? e.species : "watcher", genes, dna: e.dna ?? null,
          gen: num(e.gen), parents: Array.isArray(e.parents) ? e.parents.map(String) : [],
          id: e.account ?? null, evm: e.evm ?? null, born: e.at ?? null, bornTick: null,
          alive: true, died: undefined, cause: undefined, energy: null, fitness: null,
          books: emptyBooks(num(end.hbar)), endowment: { hbar: num(end.hbar), usdc: num(end.usdc) }, reason: e.reason ?? null,
          last: null,
        };
        agents.set(a.name, a);
        if (a.id) byAccount.set(a.id, a);
        break;
      }
      case "name": {
        // the agent's ENS name and ERC-8004 identity, given once the Sepolia side named it
        const a = agentOf(e);
        if (!a) break;
        if (e.ens) a.ens = String(e.ens);
        if (e.erc8004 != null) a.erc8004 = String(e.erc8004);
        break;
      }
      case "identity": {
        // its ERC-8004 identity on Hedera itself, registered from its own account, and its HCS-14 UAID
        const a = agentOf(e);
        if (!a) break;
        if (e.agentId != null) a.hederaId = String(e.agentId);
        if (typeof e.uaid === "string") a.uaid = e.uaid;
        if (typeof e.tx === "string") a.identityTx = e.tx;
        break;
      }
      case "death": {
        const a = agentOf(e);
        if (!a) break;
        a.alive = false;
        a.died = e.at ?? "";
        a.cause = e.cause ?? "died";
        if (isNum(e.energy)) a.energy = e.energy;
        if (isNum(e.fitness)) a.fitness = e.fitness;
        break;
      }
      case "decision": {
        const a = agentOf(e);
        decided++;
        if (e.by === "llm") llm = true;
        if (!a) break;
        a.last = { action: e.action ?? "hold", reason: e.reason ?? "", by: e.by ?? "genes", at: e.at ?? null, size: e.size, confidence: e.confidence, proposal: e.genes, news: e.news };
        decisions.set(a.name, (decisions.get(a.name) ?? 0) + 1);
        break;
      }
      case "trade": {
        if (isNum(e.price)) price = e.price;
        const a = agentOf(e);
        if (!a) break;
        if (e.ok) a.books.trades += 1;
        a.books.tradeFees += num(e.fee);
        break;
      }
      case "sale": {
        const reader = agentOf(e);
        const hbar = num(e.hbar);
        if (reader) {
          reader.books.sales += hbar;
          if (e.outsider) reader.books.salesFromOutsiders += hbar;
        }
        const buyer = e.buyer ? byAccount.get(e.buyer) : null;
        if (buyer) buyer.books.dataPaid += hbar;
        break;
      }
      case "books": {
        books++;
        if (isNum(e.price)) price = e.price;
        for (const r of Array.isArray(e.agents) ? e.agents : []) {
          const a = (r.agent && agents.get(r.agent)) || (r.account && byAccount.get(r.account));
          if (!a) continue;
          if (isNum(r.energy)) a.energy = r.energy;
          if (isNum(r.fitness)) a.fitness = r.fitness;
          // selection: the book at real prices and its trading lead over just holding
          if (isNum(r.wealth)) a.wealth = r.wealth;
          if (isNum(r.edge)) a.edge = r.edge;
          if (isNum(r.rent)) a.books.rentPaid = r.rent;
          if (isNum(r.thoughts)) a.books.thoughts = Math.max(a.books.thoughts, r.thoughts);
          if (isNum(r.trades)) a.books.trades = Math.max(a.books.trades, r.trades);
          if (isNum(r.sales)) a.books.sales = Math.max(a.books.sales, r.sales);
        }
        break;
      }
      case "approval": {
        if (!e.id) break;
        const prev = approvals.get(e.id);
        const isRequest = e.status === "pending" || (!prev && e.reason != null);
        if (isRequest) {
          approvals.set(e.id, {
            id: e.id, agent: e.agent ?? null, action: e.action ?? "buy", hbarValue: num(e.hbarValue), size: num(e.size, num(e.hbarValue)),
            reason: e.reason ?? "", yes: Array.isArray(e.yes) ? e.yes : [], no: Array.isArray(e.no) ? e.no : [], stake: num(e.stake),
            scheduleId: e.scheduleId ?? e.id, status: e.status ?? "pending", createdAt: e.createdAt ?? e.at ?? null, account: e.account ?? null,
            ...(prev && prev.status !== "pending" ? { status: prev.status, decidedAt: prev.decidedAt, tx: prev.tx, stakeReturned: prev.stakeReturned, stakeKept: prev.stakeKept } : {}),
          });
        } else {
          const ap = prev || { id: e.id, agent: e.agent ?? null, action: "buy", hbarValue: 0, size: 0, reason: "", yes: [], no: [], stake: 0, scheduleId: e.id, createdAt: null };
          ap.status = e.status ?? ap.status;
          ap.decidedAt = e.at ?? null;
          if (e.tx) ap.tx = e.tx;
          if (isNum(e.stakeReturned)) ap.stakeReturned = e.stakeReturned;
          if (isNum(e.stakeKept)) ap.stakeKept = e.stakeKept;
          approvals.set(e.id, ap);
        }
        break;
      }
      case "law": {
        // { key, from, to, by, status: "set" | "proposed" }: only a set law changes the colony
        if (e.status === "set" && typeof e.key === "string" && e.key && isNum(e.to)) {
          colony.laws = { ...(colony.laws || {}), [e.key]: e.to };
        }
        break;
      }
      case "season": {
        // { status: "begins" | "ends", winner?, edge?, ranking? }: selection's seasons
        seasons.push({ at: e.at ?? null, status: e.status ?? "ends", winner: e.winner ?? null, edge: isNum(e.edge) ? e.edge : null, fresh: !!e.fresh });
        break;
      }
      case "antibody": {
        if (e.text) antibodies.push({ text: String(e.text), from: e.agent ?? null, at: e.at ?? null, lossPct: e.lossPct });
        break;
      }
      default:
        break;
    }
  }

  const thinkFee = colony.laws && isNum(colony.laws.thinkFee) ? colony.laws.thinkFee : 0;
  for (const a of agents.values()) {
    a.books.thoughts = Math.max(a.books.thoughts, decisions.get(a.name) ?? 0);
    a.books.thinkPaid = +(a.books.thoughts * thinkFee).toFixed(6);
  }
  colony.tick = books * 5;
  return {
    colony,
    price,
    news: null,
    brain: llm ? "llm" : "genes",
    agents: [...agents.values()],
    approvals: [...approvals.values()].sort((x, y) => String(x.createdAt ?? "").localeCompare(String(y.createdAt ?? ""))),
    antibodies,
    nursery,
    seasons,
    lastTick: null,
    links: { hashscan: explorer(colony.network).hashscan, mirror: explorer(colony.network).mirror },
    eventCount: evs.length,
  };
}

// ---------------------------------------------------------------------------------------------
// Family tree layout

/**
 * Positions for the family tree: founders (and immigrants) on the top row, each child one row
 * below its deepest parent. x comes from a tidy layout over the first parent: leaves take the
 * next free slot and a parent sits over the middle of its children, so subtrees never share a
 * slot and boxes never overlap. A second parent (crossover mate) becomes a "mate" edge.
 */
export function layoutTree(agents, o = {}) {
  const W = o.nodeW ?? 156, H = o.nodeH ?? 64, gapX = o.gapX ?? 22, rowH = o.rowH ?? 112, pad = o.pad ?? 16;
  const list = (agents || []).filter((a) => a && a.name);
  const byName = new Map(list.map((a) => [a.name, a]));
  const depth = new Map();
  const visiting = new Set();
  const depthOf = (a) => {
    if (depth.has(a.name)) return depth.get(a.name);
    if (visiting.has(a.name)) return 0; // a cycle in bad data: treat as a root
    visiting.add(a.name);
    let d = 0;
    for (const p of a.parents || []) {
      const pa = byName.get(p);
      if (pa && pa !== a) d = Math.max(d, depthOf(pa) + 1);
    }
    visiting.delete(a.name);
    depth.set(a.name, d);
    return d;
  };
  for (const a of list) depthOf(a);

  const primary = new Map();
  const children = new Map(list.map((a) => [a.name, []]));
  for (const a of list) {
    const p = (a.parents || []).map((n) => byName.get(n)).find((pa) => pa && pa !== a && depth.get(pa.name) < depth.get(a.name));
    if (p) {
      primary.set(a.name, p.name);
      children.get(p.name).push(a);
    }
  }
  const slot = new Map();
  let leaf = 0;
  const place = (a) => {
    const kids = children.get(a.name);
    if (!kids.length) {
      slot.set(a.name, leaf++);
      return;
    }
    for (const k of kids) place(k);
    slot.set(a.name, (slot.get(kids[0].name) + slot.get(kids[kids.length - 1].name)) / 2);
  };
  for (const a of list) if (!primary.has(a.name)) place(a);

  const step = W + gapX;
  const nodes = list.map((a) => ({
    name: a.name, agent: a, depth: depth.get(a.name), slot: slot.get(a.name),
    x: pad + slot.get(a.name) * step, y: pad + depth.get(a.name) * rowH, w: W, h: H,
  }));
  const edges = [];
  for (const a of list) {
    for (const p of a.parents || []) {
      if (!byName.has(p) || p === a.name) continue;
      edges.push({ from: p, to: a.name, kind: primary.get(a.name) === p ? "parent" : "mate" });
    }
  }
  const maxDepth = nodes.reduce((m, n) => Math.max(m, n.depth), 0);
  return {
    nodes, edges,
    width: pad * 2 + Math.max(1, leaf) * step - gapX + 6,
    height: pad * 2 + maxDepth * rowH + H + 6,
  };
}

// ---------------------------------------------------------------------------------------------
// Charts data

/** energy over time per agent, from `books` events: [{ agent, points: [{ t, energy, fitness }] }] */
export function energySeries(events) {
  const series = new Map();
  for (const e of sortEvents((events || []).filter((x) => x && x.kind === "books"))) {
    const t = Date.parse(e.at);
    if (!Number.isFinite(t)) continue;
    for (const r of Array.isArray(e.agents) ? e.agents : []) {
      if (!r || !r.agent || !isNum(r.energy)) continue;
      if (!series.has(r.agent)) series.set(r.agent, []);
      series.get(r.agent).push({ t, energy: r.energy, fitness: isNum(r.fitness) ? r.fitness : null, wealth: isNum(r.wealth) ? r.wealth : null, edge: isNum(r.edge) ? r.edge : null });
    }
  }
  return [...series.entries()].map(([agent, points]) => ({ agent, points }));
}

/** "nice" axis ticks covering [lo, hi] */
export function niceTicks(lo, hi, count = 5) {
  if (!isNum(lo) || !isNum(hi)) return [0, 1];
  if (lo === hi) {
    const d = Math.abs(lo) * 0.1 || 1;
    lo -= d;
    hi += d;
  }
  const span = hi - lo;
  const raw = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const stepN = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag;
  const start = Math.floor(lo / stepN) * stepN;
  const out = [];
  for (let v = start; v <= hi + stepN * 0.5 && out.length < 50; v += stepN) out.push(+v.toFixed(10));
  if (out[out.length - 1] < hi) out.push(+(out[out.length - 1] + stepN).toFixed(10));
  return out;
}

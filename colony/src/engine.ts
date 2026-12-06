import fs from "node:fs";
import path from "node:path";
import { cfg, HASHSCAN } from "./config.ts";
import { liveChain, type Chain } from "./chain.ts";
import { Events } from "./events.ts";
import { isKey, seal, sha256 } from "./seal.ts";
import { makeLLM } from "./llm.ts";
import type { LLM } from "./llm.ts";
import { rng, type Rng } from "./rng.ts";
import { createAccount } from "./hedera/accounts.ts";
import { createTopic, readLatest } from "./hedera/hcs.ts";
import { operator, parseKey, type Signer } from "./hedera/net.ts";
import { fetchHistory, livePrice, mostDramatic, type Candle } from "./market/prices.ts";
import { fetchHeadlines } from "./market/news.ts";
import { scoreNews } from "./brain.ts";
import { evolve, diverseFounders } from "./nursery.ts";
import { dnaHash, dnaString, mutate, type Genes, type Species } from "./genome.ts";
import { Keystore, Store, alive, newColony, type Agent, type Colony, type LawProposal } from "./colony/state.ts";
import { birth, death, fitnessOf, type Gate } from "./colony/lifecycle.ts";
import { tick, approve, deny, type News, type TickReport } from "./colony/tick.ts";
import { DEFAULT_LAWS, type Laws } from "./colony/laws.ts";
import { buy } from "./x402.ts";
import { creditPaper, markPaper, openPaper, paperScore } from "./colony/paper.ts";
import { quote, SAUCER } from "./hedera/saucer.ts";

export const SIGNAL_PRICE_TINYBAR = 5_000_000; // 0.05 HBAR

/** The running colony: state, chain, brain, market data and the tick loop. */
/** how the app names the laws a proposal can change */
const LAW_NAMES: Record<string, string> = {
  rent: "Rent per tick (HBAR)", thinkFee: "Price of a thought (HBAR)", birthAt: "Has a child at (x endowment)", dieAt: "Dies below (x endowment)",
  bigMove: "Needs your OK above (%)", maxPop: "Most agents", minPop: "Fewest agents", mutation: "Mutation chance", grace: "Newborn grace (ticks)",
  dieEdge: "Outcompeted when behind holding by", season: "A season lasts (ticks)",
};

export class Engine {
  c: Colony | null;
  chain!: Chain;
  events!: Events;
  llm: LLM | null = null;
  r: Rng = rng(Date.now() & 0xffff);
  candles: Candle[] = [];
  price = 0;
  /** USDC per HBAR at the trading venue (testnet: the pool's own price) */
  venue = 0;
  news: News & { headlines: string[]; at?: string; by?: string } = { score: 0, why: "not read yet", headlines: [] };
  lastTick?: TickReport;
  /** agent name -> its ENS name and ERC-8004 id, from the Sepolia side when set up */
  ensSummary: () => Record<string, { ens: string; erc8004?: string }> = () => ({});
  /** the read published last (sealed), revealed with the next one */
  lastRead: { score: number; why: string; headlines: string[]; at: string } | null = null;
  /** the Sepolia side's law-making, once governance is set up */
  /** ColonyLaws v2 on Sepolia: when set, births and deaths of agents born under it need its yes */
  gate?: Gate;
  lawmaker?: { propose(agent: string, key: string, to: number, reason: string): Promise<LawProposal>; decide(id: string, approve: boolean): Promise<LawProposal> };
  private lobbying = false;
  /** the tick each agent was last fed in: its energy is only valued once a tick, so a second feed would overshoot */
  private fedAt = new Map<string, number>();
  busy = false;
  timer?: NodeJS.Timeout;
  readonly store: Store;
  readonly keys: Keystore;

  constructor(readonly dataDir = cfg.DATA_DIR) {
    this.store = new Store(dataDir);
    this.keys = new Keystore(path.join(dataDir, "keys.json"));
    this.c = this.store.load();
    // a colony saved before a law existed gets that law's default
    if (this.c) this.c.laws = { ...DEFAULT_LAWS, ...this.c.laws };
  }

  async init() {
    if (this.c && this.c.network !== cfg.NETWORK) {
      throw new Error(`${this.dataDir} holds a ${this.c.network} colony but NETWORK=${cfg.NETWORK}; use the matching NETWORK or another DATA_DIR`);
    }
    this.llm = await makeLLM();
    const treasury = this.c ? this.treasury() : operator();
    this.chain = liveChain({ network: cfg.NETWORK, treasury, keys: this.keys });
    this.events = new Events(this.chain, this.c?.topics.colony ?? null);
    if (this.c) {
      // the live feed starts with the colony's recent history, from its own HCS log
      try {
        this.events.recent = (await readLatest(this.c.topics.colony, 100)).map((m) => ({ ...m.body, seq: m.seq }));
      } catch { /* the mirror can lag */ }
    }
    await this.refreshMarket(true);
  }

  treasury(): Signer {
    return { id: this.c!.treasury.id, key: parseKey(this.keys.get(this.c!.treasury.id).split("|")[0]) };
  }

  /**
   * The colony's first day: a treasury funded by the operator, the colony and immune topics, a
   * nursery run on real history, and three founders (one per species) from its champion.
   */
  async genesis(o: { name?: string; treasuryHbar?: number; startEnergy?: number; laws?: Partial<Laws> } = {}) {
    if (this.c) throw new Error("the colony already exists");
    const op = operator();
    const t = await createAccount(op, o.treasuryHbar ?? 300, "agent-os treasury");
    this.keys.put(t.id, `${t.key}|${t.evm}`);
    const tSigner: Signer = { id: t.id, key: parseKey(t.key) };
    const colonyTopic = await createTopic(tSigner, `Darwinism colony log (${o.name ?? "colony"})`, tSigner.key);
    const immuneTopic = await createTopic(tSigner, `Darwinism immune memory (${o.name ?? "colony"})`, tSigner.key);
    this.c = newColony({
      name: o.name ?? "agent-os", network: cfg.NETWORK, treasury: { id: t.id, evm: t.evm },
      topics: { colony: colonyTopic, immune: immuneTopic }, startEnergy: o.startEnergy ?? 20, laws: o.laws,
    });
    this.chain = liveChain({ network: cfg.NETWORK, treasury: tSigner, keys: this.keys });
    this.events = new Events(this.chain, colonyTopic);
    this.save();
    await this.events.record("genesis", { colony: this.c.name, network: cfg.NETWORK, treasury: t.id, topics: this.c.topics, laws: this.c.laws, startEnergy: this.c.startEnergy });
    await this.runNursery(40);
    const species: Species[] = ["watcher", "reader", "swapper"];
    const founders = (this.c.nursery as any).founders as Genes[];
    for (const [i, s] of species.entries()) await birth(this.c, this.deps(), { genes: founders[i] ?? this.c.nursery!.champion, species: s, reason: ["founder: the nursery's champion", "founder: the best contrarian", "founder: the boldest trader"][i] });
    this.save();
    return this.c;
  }

  /** breed on the last 90 days and publish the curve; the champion becomes the immigrant */
  async runNursery(gens = 40) {
    const history = await fetchHistory(90);
    const seeds = this.c ? alive(this.c).map((a) => a.genes) : [];
    const out = evolve({ candles: history, gens, pop: 64, seed: Date.now() & 0xffff, seeds });
    const nursery = { ranAt: new Date().toISOString(), champion: out.best, dna: dnaHash(out.best), unseenFitness: out.bestVal, curve: out.curve, founders: diverseFounders(out.best, out.top) };
    if (this.c) {
      this.c.nursery = nursery;
      await this.events.record("nursery", { dna: nursery.dna, genes: dnaString(out.best), unseenFitness: +out.bestVal.toFixed(4), gens, from: history[0]?.t, to: history.at(-1)?.t, curve: out.curve.map((g) => [g.gen, +g.best.toFixed(4), +g.mean.toFixed(4), +g.valBest.toFixed(4)]) });
      this.save();
    }
    fs.writeFileSync(path.join(this.dataDir, "nursery.json"), JSON.stringify(nursery, null, 2));
    return nursery;
  }

  deps() {
    return {
      chain: this.chain, events: this.events, rng: this.r, llm: this.llm,
      candles: this.candles, price: this.price, venue: this.venue || this.price, news: this.news,
      // a market day's worth of ticks, so genes think as often per market hour as the nursery bred them to
      dayTicks: Math.max(1, Math.round(24 / this.hoursPerTick())), hoursPerTick: this.hoursPerTick(), newsLive: process.env.REPLAY !== "1",
      refundGas: cfg.NETWORK === "testnet", paperOnly: process.env.PAPER_ONLY === "1", activeTrader: process.env.DEMO_LAWS === "1" && process.env.ACTIVE_TRADER !== "0",
      selection: process.env.SELECTION !== "0",
      // the replayed hour, so planned holds count market hours (wall-clock time when live)
      now: process.env.REPLAY === "1" ? (this.c as any)?.replay?.at : undefined,
      buySignal: (a: Agent) => this.buySignal(a),
      gate: this.gate,
    };
  }

  /** time-lapse: replay real hourly HBAR history, one market hour per tick (REPLAY=1) */
  private history: Candle[] = [];
  async replayStep() {
    if (!this.history.length) this.history = await fetchHistory((this.c as any)?.replay?.days ?? 30);
    const c = this.c!;
    const cursor = Math.max(48, ((c as any).replay?.cursor ?? 48) % this.history.length || 48);
    this.candles = this.history.slice(cursor - 48, cursor);
    this.price = this.history[cursor - 1].c;
    // REPLAY_STEP market hours a tick (time-lapse speed)
    const step = Math.max(1, Math.floor(Number(process.env.REPLAY_STEP ?? 1)));
    // keep how many days the cursor counts in: a restart must load the same history, or the cursor
    // lands on another date and every book jumps
    (c as any).replay = { ...(c as any).replay, cursor: cursor + step, at: this.history[cursor - 1].t, from: this.history[0].t, to: this.history.at(-1)!.t };
  }

  async refreshMarket(full = false) {
    if (process.env.REPLAY === "1" && this.c) {
      await this.replayStep();
    } else {
      try { this.price = (await livePrice()).usd; } catch { /* keep the last price */ }
    }
    try {
      this.venue = cfg.NETWORK === "mainnet" ? this.price : Number(await quote("HBAR", 100_000_000n)) / 10 ** SAUCER.usdcDecimals;
    } catch { /* keep */ }
    if (process.env.REPLAY !== "1" && (full || !this.candles.length || (this.c && this.c.tick % 30 === 0))) {
      try { this.candles = (await fetchHistory(3)).slice(-48); } catch { /* keep */ }
    }
    if (full || (this.c && this.c.tick % 10 === 0)) {
      const reader = this.c ? alive(this.c).find((a) => a.species === "reader") : undefined;
      // who is alive and how to reach them, on the colony topic: the web deploy builds agent cards
      // and finds the reader to pay from this, without needing this machine to be online. Not on the
      // startup refresh: it runs before the ENS side is wired, and would publish every name as null
      if (this.events && this.c && !full) {
        const names = this.ensSummary(); // the ENS side keeps the names; the agents don't carry them
        const roster = alive(this.c).map((a) => ({ name: a.name, species: a.species, gen: a.gen, dna: a.dna, account: a.id, evm: a.evm, ens: names[a.name]?.ens ?? a.ens ?? null, erc8004: names[a.name]?.erc8004 ?? a.erc8004 ?? null, hederaId: a.hederaId ?? null }));
        await this.events.record("roster", { colony: this.c.name, network: this.c.network, agents: roster }).catch(() => {});
      }
      try {
        const heads = await fetchHeadlines();
        const s = await scoreNews(this.llm, heads.map((h) => h.title));
        // a failed read is not a signal: keep the last good one rather than sell an error
        if (s.by !== "llm") throw new Error(s.why);
        this.news = { score: s.score, why: s.why, headlines: heads.slice(0, 8).map((h) => `${h.source}: ${h.title}`), at: new Date().toISOString(), by: reader?.name };
        // the read on the colony topic: sealed under SIGNAL_KEY (the web deploy that sells it holds
        // the key) with its hash, and the previous read revealed in the clear, so what buyers got is
        // auditable minutes later; with no key, in the clear (src/seal.ts)
        if (this.events && reader) {
          const read = { score: s.score, why: s.why, headlines: this.news.headlines ?? [], at: this.news.at ?? new Date().toISOString() };
          const key = process.env.SIGNAL_KEY;
          const body = isKey(key)
            ? { sealed: seal(JSON.stringify(read), key), hash: sha256(JSON.stringify(read)), revealed: this.lastRead ?? undefined }
            : read;
          await this.events.record("signal", { agent: reader.name, account: reader.id, evm: reader.evm, priceTinybar: SIGNAL_PRICE_TINYBAR, ...body }).catch(() => {});
          this.lastRead = read;
        }
      } catch { /* keep */ }
    }
  }

  async runTick(): Promise<TickReport | null> {
    if (!this.c || this.busy) return null;
    this.busy = true;
    try {
      await this.refreshMarket();
      this.lastTick = await tick(this.c, this.deps());
      if (this.c.tick % 360 === 0) await this.runNursery(30);
      if (this.c.tick % 5 === 0) await this.scanSales().catch((e) => console.warn("sales scan:", (e as Error).message.slice(0, 120)));
      this.lobby();
      return this.lastTick;
    } finally {
      this.save();
      this.busy = false;
    }
  }

  start(seconds = cfg.TICK_SECONDS) {
    this.timer = setInterval(() => { this.runTick().catch((e) => console.error("tick failed:", e)); }, seconds * 1000);
  }
  stop() {
    clearInterval(this.timer);
  }

  /** the owner changes a law (recorded; mirrored to ColonyLaws on Sepolia when governance is set up) */
  async setLaw(key: string, value: number, by = "owner", proof: { tx?: string; link?: string; chain?: string } = {}) {
    if (!this.c || !(key in this.c.laws)) throw new Error(`no law called ${key}`);
    const before = (this.c.laws as any)[key];
    (this.c.laws as any)[key] = value;
    this.save();
    await this.events.record("law", { key, from: before, to: value, by, status: "set", ...proof });
  }

  /** an agent or the app proposes a law change: it waits for the owner */
  async proposeLaw(key: string, value: number, by = "app") {
    if (!this.c || !(key in this.c.laws)) throw new Error(`no law called ${key}`);
    return this.events.record("law", { key, from: (this.c.laws as any)[key], to: value, by, status: "proposed" });
  }

  /** an agent pays News Reader for the latest signal, through the public x402 endpoint */
  async buySignal(a: Agent) {
    if (!cfg.PUBLIC_URL && !process.env.SIGNAL_URL) return { paid: false };
    const url = process.env.SIGNAL_URL ?? `${cfg.PUBLIC_URL}/signal`;
    const payTo = this.readerAccount();
    if (!payTo) return { paid: false };
    const r = await buy({ network: cfg.NETWORK, accountId: a.id, keyHex: this.keys.get(a.id).split("|")[0], url, maxTinybar: SIGNAL_PRICE_TINYBAR * 2, payTo });
    if (r.ok) a.books.dataPaid += SIGNAL_PRICE_TINYBAR / 1e8;
    return { paid: r.ok, tx: r.tx, price: SIGNAL_PRICE_TINYBAR / 1e8 };
  }

  /**
   * Sales made anywhere, booked from the ledger: the web deploy sells the reader's signal over x402
   * without this engine, so every few ticks each living reader's incoming HBAR on the mirror node
   * is read, and a payment not booked yet (and not the treasury's gas refund) becomes a sale.
   */
  async scanSales() {
    if (!this.c) return;
    const c = this.c as Colony & { salesSeen?: string[] };
    const seen = new Set(c.salesSeen ?? []);
    const mirror = cfg.NETWORK === "mainnet" ? "https://mainnet.mirrornode.hedera.com" : "https://testnet.mirrornode.hedera.com";
    for (const reader of alive(c).filter((a) => a.species === "reader")) {
      const r = await fetch(`${mirror}/api/v1/transactions?account.id=${reader.id}&transactiontype=CRYPTOTRANSFER&result=success&order=desc&limit=50`).catch(() => null);
      if (!r?.ok) continue;
      const txs = ((await r.json()) as any).transactions ?? [];
      for (const t of txs.reverse()) {
        const id: string = t.transaction_id;
        if (seen.has(id)) continue;
        const credit = (t.transfers ?? []).filter((x: any) => x.account === reader.id).reduce((n: number, x: any) => n + x.amount, 0) / 1e8;
        // the buyer: the account that paid it, leaving out network fees (0.0.98 and nodes)
        const payer = (t.transfers ?? []).filter((x: any) => x.amount < 0 && x.account !== reader.id && !/^0\.0\.([0-9]|[1-9][0-9])$/.test(x.account)).sort((a: any, b: any) => a.amount - b.amount)[0]?.account;
        seen.add(id);
        if (!(credit >= 0.01) || !payer || payer === c.treasury.id) continue;
        if (c.agents.some((a) => a.id === payer)) continue; // a colony agent's purchase comes through the engine's own endpoint and is booked there
        this.onSale({ payer, tx: id, amount: String(Math.round(credit * 1e8)) }, reader);
      }
    }
    c.salesSeen = [...seen].slice(-2000);
  }

  /** a settled x402 sale: credit the reader, and say whether the buyer was an outsider */
  onSale(s: { payer?: string; tx?: string; amount: string }, to?: Agent) {
    if (!this.c) return;
    if (s.tx) {
      // one spelling for a transaction id (the SDK's 0.0.N@s.n, the mirror's 0.0.N-s-n), so the
      // ledger scan never books a sale the paywall already booked
      const id = s.tx.replace("@", "-").replace(/\.(\d+)$/, "-$1");
      const c = this.c as Colony & { salesSeen?: string[] };
      if ((c.salesSeen ?? []).includes(id) && !to) return;
      c.salesSeen = [...(c.salesSeen ?? []), id].slice(-2000);
    }
    const reader = to ?? alive(this.c).find((a) => a.species === "reader");
    const hbar = Number(s.amount) / 1e8;
    // the colony's own accounts (its agents and its treasury) are not outside buyers
    const insider = !!s.payer && (this.c.agents.some((a) => a.id === s.payer) || s.payer === this.c.treasury.id || s.payer === cfg.OPERATOR_ID);
    if (reader) {
      reader.books.sales += hbar;
      if (!insider) reader.books.salesFromOutsiders += hbar;
      // under selection the seller's book earns it too, at the same share of the endowment
      if (reader.paper && process.env.SELECTION !== "0" && this.price > 0) creditPaper(reader.paper, hbar * this.price);
    }
    void this.events.record("sale", { agent: reader?.name, buyer: s.payer, outsider: !insider, hbar, tx: s.tx });
  }

  readerAccount(): string | null {
    return this.c ? alive(this.c).find((a) => a.species === "reader")?.id ?? null : null;
  }

  approve(id: string) {
    if (id.startsWith("law-")) return this.decideLaw(id, true);
    return approve(this.c!, this.deps(), id).finally(() => this.save());
  }
  deny(id: string) {
    if (id.startsWith("law-")) return this.decideLaw(id, false);
    return deny(this.c!, this.deps(), id).finally(() => this.save());
  }

  /** market hours one tick covers: a time-lapse step, or the real seconds between ticks */
  hoursPerTick() {
    return process.env.REPLAY === "1" ? Math.max(1, Math.floor(Number(process.env.REPLAY_STEP ?? 1))) : cfg.TICK_SECONDS / 3600;
  }

  /** the owner's answer to a law change; approved, the colony lives by the new law at once */
  private async decideLaw(id: string, ok: boolean) {
    if (!this.lawmaker) throw new Error("no such law proposal: sepolia governance is not set up");
    const p = await this.lawmaker.decide(id, ok);
    if (ok) await this.setLaw(p.key, p.to, `${p.by}'s proposal, approved by the owner on Sepolia`, { tx: p.decideTx, link: `https://sepolia.etherscan.io/tx/${p.decideTx}`, chain: "sepolia" });
    this.save();
    return p;
  }

  /**
   * The owner feeds an agent: a real transfer from the treasury, just enough to carry it one HBAR
   * past the birth line. At the next tick the referee lets it have a child (once its newborn grace
   * is over), a new account with half its HBAR. This is how the owner grows the family tree.
   */
  async feed(agentName: string) {
    const c = this.c;
    if (!c) throw new Error("no colony yet");
    const a = alive(c).find((x) => x.name === agentName) ?? alive(c).find((x) => x.name.startsWith(agentName));
    if (!a) throw new Error(`no such agent ${agentName}`);
    if (this.fedAt.get(a.name) === c.tick) throw new Error(`already fed this tick: ${a.name}'s child comes at the next one`);
    const line = c.laws.birthAt * c.startEnergy;
    const hbar = +Math.min(30, Math.max(1, line - (a.energy ?? 0) + 1)).toFixed(4);
    this.fedAt.set(a.name, c.tick);
    const tx = await this.chain.send(c.treasury.id, a.id, hbar, `fed ${a.name}`);
    const wait = Math.max(0, c.laws.grace - (c.tick - a.bornTick));
    await this.events.record("fed", { agent: a.name, account: a.id, hbar, tx, by: "owner", line: +line.toFixed(2), waitTicks: wait });
    return { agent: a.name, hbar, tx, waitTicks: wait };
  }

  /**
   * A fresh season, the way a race starts. The time-lapse can jump to the most dramatic three
   * days of the last 90 (`dramatic`), every living book reopens at that moment's price, and the
   * colony is filled to `agents` with variations on the nursery's champion (real births, real
   * accounts), so different strategies start level.
   */
  async freshSeason(o: { agents?: number; dramatic?: boolean; fresh?: boolean } = {}) {
    const c = this.c;
    if (!c) throw new Error("no colony yet");
    while (this.busy) await new Promise((r) => setTimeout(r, 500));
    this.busy = true;
    try {
      if (o.dramatic && process.env.REPLAY === "1") {
        this.history = await fetchHistory(90);
        const start = mostDramatic(this.history, 72, 48);
        (c as any).replay = { ...(c as any).replay, days: 90, cursor: start };
        await this.replayStep();
      }
      const price = this.price;
      const d = this.deps();
      const born: string[] = [], retired: string[] = [];
      const want = Math.min(o.agents ?? 6, c.laws.maxPop);
      // fresh: the old generation retires (real deaths, funds home) and three families from the
      // nursery take its place, each founder and a variation of it, so the race is between strategies
      if (o.fresh && c.nursery) {
        for (const a of alive(c)) if (await death(c, d, a, "retired: a new season")) retired.push(a.name);
        const f = (c.nursery as any).founders as Genes[] | undefined ?? [c.nursery.champion];
        // the nursery's three, then a quicker variation of each (half the trigger): the race, not the
        // nursery, decides whether trading more often pays, so it must start with both kinds
        const families = [...f, ...f.map((g) => ({ ...mutate(g, 0.3, d.rng), trigger: Math.max(0.6, g.trigger * 0.5) }))].slice(0, want);
        const kinds: Species[] = ["reader", "watcher", "swapper"];
        for (let i = 0; i < families.length; i++) {
          const child = await birth(c, d, { genes: families[i], species: kinds[i % 3], reason: `a new season: ${["the champion", "the contrarian", "the bold one"][i % 3]} of the nursery${i >= 3 ? ", a quicker variation" : ""}` });
          if (!child) break;
          child.paper = openPaper(price);
          born.push(child.name);
        }
      }
      // every book reopens, and with it where this season is measured from. Its position is new, bought
      // at this price: an entry kept from the old book (at another date's price) would fire stop losses
      // at once (a jump back to the September rally once had every agent sell and die behind holding)
      const opened = (c as any).replay?.at ?? Math.floor(Date.now() / 1000);
      for (const a of alive(c)) {
        a.paper = openPaper(price);
        a.seasonMark = markPaper(a.paper, price);
        a.entryPrice = price;
        a.entryAt = opened;
      }
      c.selection = { since: c.tick };
      while (alive(c).length < want && c.nursery) {
        const counts: Record<Species, number> = { watcher: 0, reader: 0, swapper: 0 };
        for (const a of alive(c)) counts[a.species]++;
        const species = (Object.keys(counts) as Species[]).sort((x, y) => counts[x] - counts[y])[0];
        const child = await birth(c, d, { genes: mutate(c.nursery.champion, 0.5, d.rng), species, reason: "a new season: a fresh strategy from the nursery" });
        if (!child) break;
        child.paper = openPaper(price);
        born.push(child.name);
      }
      const at = (c as any).replay?.at;
      await this.events.record("season", { status: "begins", tick: c.tick, price, fresh: true, from: at, agents: alive(c).map((a) => a.name), why: "a fresh season: every book reopens at $1,000" });
      this.save();
      return { price, from: at ? new Date(at * 1000).toISOString() : undefined, agents: alive(c).map((a) => a.name), born, retired };
    } finally {
      this.busy = false;
    }
  }

  /**
   * Demo: the engine itself breaks the rules of selection. It asks ColonyLaws v2 to kill the colony's
   * best agent and to let its worst have a child. v2 refuses both, so nothing happens on Hedera.
   */
  async rogueSelection() {
    const c = this.c;
    if (!c || !this.gate) throw new Error("ColonyLaws v2 is not wired (LAWS_V2=1)");
    const ranked = alive(c).filter((a) => a.v2 && !a.v2Dead).sort((x, y) => (y.edge ?? 0) - (x.edge ?? 0));
    if (!ranked.length) throw new Error("no living agent was born under ColonyLaws v2 yet");
    const pc = (x?: number) => `${(x ?? 0) >= 0 ? "+" : ""}${((x ?? 0) * 100).toFixed(1)}%`;
    const best = ranked[0], worst = ranked.at(-1)!;
    const cause = `the engine tries to kill the colony's best agent (${pc(best.edge)} vs holding)`;
    const kill = await this.gate.death(best.name, cause, fitnessOf(best));
    if (kill.ok) {
      // past a death line after all: v2 has written the death, so the engine carries it out
      best.v2Dead = { link: kill.link, rule: kill.rule };
      await death(c, this.deps(), best, cause);
    } else {
      await this.events.record("blocked", { agent: best.name, what: `${cause}; ColonyLaws v2 refused, it lives`, error: kill.error, tx: kill.link?.split("/").pop(), link: kill.link, by: "ColonyLaws v2", chain: "sepolia" });
    }
    let breed: { ok: boolean; error?: string; link?: string; skipped?: string } = { ok: false, skipped: `${worst.name} is ${pc(worst.edge)} vs holding, which earns a child` };
    // only a parent that has not earned a child is tried, so the attempt can never write a child that does not exist
    if (worst !== best && (worst.edge ?? 0) < 0.01) {
      const name = `${worst.species}-${Math.floor(this.r() * 0xffff).toString(16).padStart(4, "0")}`;
      breed = await this.gate.birth(name, worst.dna, { name: worst.name, n: fitnessOf(worst) });
      await this.events.record("blocked", { agent: worst.name, what: `the engine tries to give it a child (${pc(worst.edge)} vs holding)${breed.ok ? "" : "; ColonyLaws v2 refused"}`, error: breed.error, tx: breed.link?.split("/").pop(), link: breed.link, by: "ColonyLaws v2", chain: "sepolia" });
    }
    this.save();
    return { kill: { agent: best.name, edge: best.edge, ...kill }, breed: { agent: worst.name, edge: worst.edge, ...breed } };
  }

  /** an agent asks for a law change on Sepolia (held by the Bloxchain time-lock until the owner decides); by default, rent cut by a third */
  async agentProposesLaw(agentName: string, key = "rent", to?: number, reason?: string) {
    if (!this.c || !this.lawmaker) throw new Error("sepolia governance is not set up yet");
    const a = alive(this.c).find((x) => x.name === agentName) ?? alive(this.c).find((x) => x.name.startsWith(agentName));
    if (!a) throw new Error(`no such agent ${agentName}`);
    if (!(key in this.c.laws)) throw new Error(`no law called ${key}`);
    const from = (this.c.laws as any)[key] as number;
    const value = to ?? +Math.max(0.005, (from * 2) / 3).toFixed(3);
    const p = await this.lawmaker.propose(a.name, key, value, reason ?? `${a.name} is close to starving and asks for lower ${key}.`);
    this.save();
    return p;
  }

  /** an agent near the death line lobbies for lower rent: one open proposal at a time, one every 20 minutes at most */
  private lobby() {
    const c = this.c;
    if (!c || !this.lawmaker || this.lobbying || process.env.LOBBY === "0") return;
    const ps = c.lawProposals ?? [];
    if (ps.some((p) => p.status === "pending") || c.laws.rent <= 0.01) return;
    const last = ps.at(-1);
    if (last && Date.now() - Date.parse(last.createdAt) < 20 * 60_000) return;
    const die = c.laws.dieAt * c.startEnergy, full = c.laws.birthAt * c.startEnergy;
    const weak = alive(c).filter((a) => typeof a.energy === "number" && (a.energy - die) / (full - die) < 0.2).sort((x, y) => x.energy! - y.energy!)[0];
    if (!weak) return;
    this.lobbying = true;
    this.agentProposesLaw(weak.name, "rent")
      .catch((e) => console.warn(`${weak.name}'s law proposal failed:`, (e as Error).message.slice(0, 160)))
      .finally(() => { this.lobbying = false; });
  }

  save() {
    if (this.c) this.store.save(this.c);
  }

  /** what the app and the web page see: no keys */
  view() {
    const c = this.c;
    if (!c) return { colony: null };
    return {
      colony: { name: c.name, network: c.network, treasury: c.treasury, topics: c.topics, tick: c.tick, startEnergy: c.startEnergy, createdAt: c.createdAt, laws: c.laws, sepolia: c.sepolia },
      price: this.price,
      venue: this.venue,
      news: this.news,
      brain: this.llm?.name ?? "genes",
      agents: c.agents.map((a) => ({ ...a, ...this.ensSummary()[a.name], alive: !a.died, paperScore: a.paper && this.price > 0 ? paperScore(a.paper, this.price) : undefined })),
      // a law change waits for the owner like a capital request does (the app shows both in one window)
      approvals: [...c.approvals.slice(-30), ...(c.lawProposals ?? []).slice(-10).map((p) => ({
        id: p.id, agent: p.by, action: "law", hbarValue: 0, stake: 0, yes: [], no: [], status: p.status, createdAt: p.createdAt,
        reason: `${LAW_NAMES[p.key] ?? p.key}: ${p.from} -> ${p.to}. ${p.reason}`, tx: p.proposeTx,
      }))],
      lawProposals: (c.lawProposals ?? []).slice(-10),
      antibodies: c.antibodies.slice(-20),
      nursery: c.nursery ? { ranAt: c.nursery.ranAt, dna: c.nursery.dna, unseenFitness: c.nursery.unseenFitness, curve: c.nursery.curve } : null,
      lastTick: this.lastTick ?? null,
      replay: process.env.REPLAY === "1" ? (c as any).replay ?? null : null,
      links: { hashscan: HASHSCAN, mirror: cfg.NETWORK === "mainnet" ? "https://mainnet.mirrornode.hedera.com" : "https://testnet.mirrornode.hedera.com" },
    };
  }
}

import fs from "node:fs";
import path from "node:path";
import { createPublicClient, createWalletClient, http, parseEther, parseEventLogs, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import official from "@bloxchain/contracts/official-deployed-addresses.json" with { type: "json" };
import { cfg } from "../config.ts";
import { Governance, type Actor } from "./governance.ts";
import type { Events, ColonyEvent } from "../events.ts";
import type { Agent, Colony, LawProposal } from "../colony/state.ts";
import type { Fitness, Gate, GateAnswer } from "../colony/lifecycle.ts";
import type { Keystore } from "../colony/state.ts";

const ETHERSCAN = "https://sepolia.etherscan.io";
const V2_ABI = (JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../contracts/ColonyLawsV2.json"), "utf8")) as { abi: any[] }).abi;

/**
 * The colony's Sepolia side, driven by its own events: births and deaths go into ColonyLaws through
 * the Bloxchain account (signed by the referee, relayed), every newborn's key joins the AGENT role,
 * and fitness is recorded with each `books` event. Calls run one at a time in the background so a
 * slow Sepolia never holds up a Hedera tick. Active only once scripts/sepolia-setup.ts has run.
 */
export class SepoliaSide {
  private queue: Promise<unknown> = Promise.resolve();
  /** names the register (ColonyLaws) is known to hold */
  private known = new Set<string>();
  /** ColonyLaws v2 (LAWS_V2=1, after scripts/laws-v2.ts setup): the register that decides births and deaths */
  v2?: Address;
  constructor(readonly gov: Governance, private events: Events, private keys: Keystore, private getColony: () => Colony | null) {}

  static load(events: Events, keys: Keystore, getColony: () => Colony | null): SepoliaSide | null {
    const file = path.join(cfg.DATA_DIR, "sepolia.json");
    const env = (k: string) => process.env[k] ?? readEnv(k);
    if (!fs.existsSync(file) || !cfg.SEPOLIA_KEY || !env("SEPOLIA_RELAYER_KEY") || !env("SEPOLIA_REFEREE_KEY")) return null;
    const s = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!s.setupDone) return null;
    const transport = http(cfg.SEPOLIA_RPC);
    const pc = createPublicClient({ chain: sepolia, transport });
    const actor = (k: string): Actor => {
      const account = privateKeyToAccount(k as Hex);
      return { address: account.address, wallet: createWalletClient({ account, chain: sepolia, transport }) };
    };
    const c = (official as any).catalog.contracts;
    const gov = new Governance(pc as any, sepolia, actor(cfg.SEPOLIA_KEY), actor(env("SEPOLIA_RELAYER_KEY")!), actor(env("SEPOLIA_REFEREE_KEY")!), { guard: c.GuardControllerDefinitions.address, rbac: c.RuntimeRBACDefinitions.address }, { account: s.colonyAccount, laws: s.laws });
    const side = new SepoliaSide(gov, events, keys, getColony);
    const v2 = path.join(cfg.DATA_DIR, "laws-v2.json");
    if (process.env.LAWS_V2 === "1" && fs.existsSync(v2)) side.v2 = JSON.parse(fs.readFileSync(v2, "utf8")).address;
    events.on("event", (e: ColonyEvent) => side.onEvent(e));
    return side;
  }

  private run(label: string, f: () => Promise<{ ok: boolean; hash?: string; error?: string; inner?: string }>) {
    this.queue = this.queue.then(async () => {
      try {
        const r = await f();
        if (!r.ok) console.warn(`sepolia ${label}: ${r.error ?? r.inner}`);
        return r;
      } catch (e) {
        console.warn(`sepolia ${label} failed:`, (e as Error).message.slice(0, 160));
      }
    });
    return this.queue;
  }

  /** like `run`, for a caller that wants the result (or the error): still one call at a time */
  private serial<T>(f: () => Promise<T>): Promise<T> {
    const p = this.queue.then(f);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /** gas money for an agent's own Sepolia transaction, from the relayer (inside the queue, so the relayer's nonces never collide) */
  private async fundAgent(who: Actor) {
    const want = parseEther("0.0005");
    const have = await this.gov.pc.getBalance({ address: who.address });
    if (have >= want / 2n) return;
    const hash = await this.gov.relayer.wallet.sendTransaction({ to: who.address, value: want - have, account: this.gov.relayer.wallet.account!, chain: sepolia });
    await this.gov.pc.waitForTransactionReceipt({ hash });
  }

  /**
   * An agent asks for a law change. It signs and sends the request from its own key (the AGENT
   * role may only request); the Bloxchain account holds it under its time-lock. Nothing changes
   * until the owner approves (`decideLaw`).
   */
  proposeLaw(agentName: string, key: string, to: number, reason: string): Promise<LawProposal> {
    const c = this.getColony();
    if (!c || !(key in c.laws)) return Promise.reject(new Error(`no law called ${key}`));
    if ((c.lawProposals ?? []).some((p) => p.status === "pending")) return Promise.reject(new Error("a law change is already waiting for the owner"));
    const who = this.agentActor(agentName);
    if (!who) return Promise.reject(new Error(`no such agent ${agentName}`));
    const from = (c.laws as any)[key] as number;
    return this.serial(async () => {
      await this.ensureKnown(agentName);
      // a newborn's key joins the AGENT role with its birth record; make sure it has before it asks
      if (!(await this.gov.isAgent(who.address))) {
        const r = await this.gov.addAgent(who.address);
        if (!r.ok) throw new Error(`could not add ${agentName} to the AGENT role: ${r.error ?? r.inner}`);
      }
      await this.fundAgent(who);
      const r = await this.gov.proposeLaw(who, key, BigInt(Math.round(to * 1e6)));
      if (!r.ok || r.txId === undefined) throw new Error(`the account did not hold it: ${r.error ?? r.inner}`);
      const p: LawProposal = { id: `law-${r.txId}`, key, from, to, by: agentName, reason, status: "pending", txId: String(r.txId), proposeTx: r.hash, createdAt: new Date().toISOString() };
      (c.lawProposals ??= []).push(p);
      await this.events.record("law", { agent: agentName, key, from, to, reason, status: "proposed", by: agentName, txId: p.txId, tx: r.hash, link: `${ETHERSCAN}/tx/${r.hash}`, chain: "sepolia" });
      return p;
    });
  }

  /** the owner's answer: approve (a signed approval, relayed; ColonyLaws changes) or deny (the request is cancelled) */
  decideLaw(id: string, approve: boolean): Promise<LawProposal> {
    const p = this.getColony()?.lawProposals?.find((x) => x.id === id);
    if (!p) return Promise.reject(new Error(`no such law proposal ${id}`));
    if (p.status !== "pending") return Promise.reject(new Error(`no such pending law proposal ${id} (it was ${p.status})`));
    return this.serial(async () => {
      const r = approve ? await this.gov.approveLaw(BigInt(p.txId)) : await this.gov.cancelLaw(BigInt(p.txId));
      // a failure leaves it pending, so the owner can try again
      if (!r.ok) throw new Error(`Sepolia said no: ${r.error ?? r.inner}`);
      p.status = approve ? "approved" : "denied";
      p.decidedAt = new Date().toISOString();
      p.decideTx = r.hash;
      if (!approve) await this.events.record("law", { agent: p.by, key: p.key, from: p.from, to: p.to, status: "denied", by: "owner", tx: r.hash, link: `${ETHERSCAN}/tx/${r.hash}`, chain: "sepolia" });
      return p;
    });
  }

  /** the laws ColonyLaws holds (those ever set on-chain), in the colony's units; a law it has never set is left out */
  async lawsOnChain(keys: string[]): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const k of keys) {
      const v = await this.gov.lawOf(k).catch(() => 0n);
      if (v !== 0n) out[k] = Number(v) / 1e6;
    }
    return out;
  }

  private agentActor(agentName: string): Actor | null {
    const a = this.getColony()?.agents.find((x) => x.name === agentName);
    if (!a) return null;
    const account = privateKeyToAccount(("0x" + this.keys.get(a.id).split("|")[0]) as Hex);
    return { address: account.address, wallet: createWalletClient({ account, chain: sepolia, transport: http(cfg.SEPOLIA_RPC) }) };
  }

  private async born(agent: string, dna: string, parent: string, account: string) {
    const r = await this.gov.record("recordBirth", [agent, dna, parent, account]);
    if (r.ok) this.known.add(agent);
    const who = this.agentActor(agent);
    // best effort: a key that is already in the AGENT role must not stop the record
    if (who) await this.gov.addAgent(who.address).catch((e) => console.warn(`sepolia agent role ${agent}:`, (e as Error).message.slice(0, 120)));
    return r;
  }

  /**
   * The register must know an agent before its death or fitness is written (ColonyLaws reverts
   * with Unknown otherwise). Agents born before the Sepolia side existed, such as the founders,
   * are entered on first use, with the birth details the colony kept.
   */
  private async ensureKnown(agent: string) {
    if (this.known.has(agent)) return;
    const life = await this.gov.lifeOf(agent);
    if (BigInt(life?.born ?? 0) > 0n) {
      this.known.add(agent);
      return;
    }
    const a = this.getColony()?.agents.find((x) => x.name === agent);
    if (!a) throw new Error(`no agent ${agent} in the colony`);
    const r = await this.born(a.name, a.dna, a.parents[0] ?? "", a.id);
    if (!r.ok) throw new Error(`its birth could not be recorded: ${r.error ?? r.inner}`);
  }

  /**
   * The engine's question to ColonyLaws v2, one call at a time with everything else the relayer sends.
   * The referee reports the numbers the engine judged on, then asks; v2 answers by its own rules.
   */
  gate(): Gate {
    const v2 = this.v2!;
    const m6 = (x: number) => BigInt(Math.round(x * 1e6));
    const answer = (r: Awaited<ReturnType<Governance["recordTo"]>>, rule?: string): GateAnswer => ({
      ok: r.ok, rule,
      error: r.ok ? undefined : r.failure ? `${r.failure.errorName}(${Object.values(r.failure.args ?? {}).map(String).join(", ")})` : (r.error ?? r.inner),
      link: r.hash ? `${ETHERSCAN}/tx/${r.hash}` : undefined,
    });
    const report = (name: string, n: Fitness) => this.gov.recordTo(v2, V2_ABI, "recordFitness", [name, m6(n.edge), m6(n.book), m6(n.energy)]);
    const unreachable = (e: unknown): GateAnswer => ({ ok: false, error: `Sepolia did not answer: ${(e as Error).message.slice(0, 120)}` });
    return {
      birth: (name, dna, parent) => this.serial(async () => {
        if (parent) {
          const f = await report(parent.name, parent.n);
          if (!f.ok) return answer(f);
        }
        return answer(await this.gov.recordTo(v2, V2_ABI, "recordBirth", [name, dna, parent?.name ?? "", ""]));
      }).catch(unreachable),
      death: (name, cause, n, peers) => this.serial(async () => {
        for (const p of peers ?? []) await report(p.name, p.n);
        const f = await report(name, n);
        if (!f.ok) return answer(f);
        const r = await this.gov.recordTo(v2, V2_ABI, "recordDeath", [name, cause]);
        const rule = r.ok ? (parseEventLogs({ abi: V2_ABI, logs: r.logs ?? [], eventName: "Death" })[0] as any)?.args?.rule : undefined;
        return answer(r, rule);
      }).catch(unreachable),
    };
  }

  /** an agent born under v2: its life is in v2's register, not v1's */
  private underV2(agent: string) {
    return !!this.v2 && !!this.getColony()?.agents.find((x) => x.name === agent)?.v2;
  }

  onEvent(e: ColonyEvent) {
    if (e.kind === "birth") {
      const agent = String(e.agent);
      if (this.underV2(agent)) return;
      void this.run(`birth ${agent}`, () => this.born(agent, String(e.dna ?? ""), String((e.parents as string[] | undefined)?.[0] ?? ""), String(e.account ?? "")));
    } else if (e.kind === "death") {
      const agent = String(e.agent);
      if (!this.underV2(agent)) void this.run(`death ${agent}`, async () => {
        await this.ensureKnown(agent);
        return this.gov.record("recordDeath", [agent, String(e.cause ?? "")]);
      });
      // its key leaves the AGENT role: the role holds 15 wallets, and dead keys once filled it so that
      // newborns could not join and could not propose laws (RoleWalletLimitReached)
      void this.run(`revoke ${agent}`, async () => {
        const evm = this.getColony()?.agents.find((x) => x.name === agent)?.evm as Address | undefined;
        if (!evm || !(await this.gov.isAgent(evm))) return { ok: true };
        return (await this.gov.removeAgents([evm]))!;
      });
    } else if (e.kind === "books") {
      for (const a of (e.agents as { agent: string; fitness?: number }[]) ?? []) {
        if (typeof a.fitness === "number" && !this.underV2(a.agent)) void this.run(`fitness ${a.agent}`, async () => {
          await this.ensureKnown(a.agent);
          return this.gov.record("recordFitness", [a.agent, BigInt(Math.round(a.fitness! * 1e6))]);
        });
      }
    }
  }

  /** demo: an agent tries to write its own fitness, then to aim at an unlisted contract; both are rejected on-chain */
  async rogue(agentName: string) {
    const who = this.agentActor(agentName);
    if (!who) throw new Error(`no agent ${agentName}`);
    const cheat = await this.gov.agentCheats(who, agentName, 9_000_000n);
    await this.events.record("blocked", { agent: agentName, what: "tried to write its own fitness score", error: cheat.error, tx: cheat.hash, link: cheat.hash ? `${ETHERSCAN}/tx/${cheat.hash}` : undefined, chain: "sepolia" });
    const stray = await this.gov.agentStrays(who, this.gov.referee.address as Address);
    await this.events.record("blocked", { agent: agentName, what: "tried to change a law on a contract that is not the colony's", error: stray.error, tx: stray.hash, link: stray.hash ? `${ETHERSCAN}/tx/${stray.hash}` : undefined, chain: "sepolia" });
    return { cheat, stray };
  }
}

function readEnv(k: string): string | undefined {
  const f = path.join(cfg.DATA_DIR, "..", ".env");
  if (!fs.existsSync(f)) return undefined;
  return fs.readFileSync(f, "utf8").match(new RegExp(`^${k}=(.*)$`, "m"))?.[1]?.trim();
}

/**
 * The ENS side follows the same events: every birth gets its name and identity, every death is
 * retired, and on each `books` event the agents write their own fitness. One call at a time, in
 * the background. Active once scripts/ens-setup.ts has given the colony its name.
 */
export function wireFamily(events: Events, keys: Keystore, getColony: () => Colony | null, family: import("./family.ts").FamilyTree, base?: string) {
  let queue: Promise<unknown> = Promise.resolve();
  const run = (label: string, f: () => Promise<unknown>) => {
    queue = queue.then(f).catch((e) => console.warn(`ens ${label} failed:`, (e as Error).message.slice(0, 160)));
  };
  const keyOf = (name: string) => {
    const a = getColony()?.agents.find((x) => x.name === name);
    return a ? { a, key: keys.get(a.id).split("|")[0] } : null;
  };
  let books = 0;
  const name = (k: { a: Agent; key: string }) => run(`birth ${k.a.name}`, async () => {
    const info = await family.onBirth(k.a, k.key, base);
    // logged on HCS too, so the web page can show names without the engine
    await events.record("name", { agent: k.a.name, ens: info.name, erc8004: info.agentId, resolver: info.resolver, chain: "sepolia" });
  });
  // the queue lives in memory: a living agent the engine restarted on before its name was made
  // (or whose naming failed) is named now, oldest first, so every agent ends up with its name
  if (family.ready) {
    const waiting = (getColony()?.agents ?? []).filter((a) => !a.died && !family.nameOf(a.name)).sort((x, y) => x.bornTick - y.bornTick);
    for (const a of waiting) {
      const k = keyOf(a.name);
      if (k) name(k);
    }
    if (waiting.length) console.log(`ens: naming ${waiting.length} agent(s) the last run did not get to`);
    // living named agents whose Hedera identity is not yet linked from their name
    for (const a of (getColony()?.agents ?? []).filter((x) => !x.died && x.hederaId && family.nameOf(x.name) && !waiting.includes(x))) {
      const k = keyOf(a.name);
      if (k) run(`hedera link ${a.name}`, () => family.linkHederaIdentity(a.name, k.key, a.hederaId!));
    }
  }
  events.on("event", (e: ColonyEvent) => {
    if (!family.ready) return;
    if (e.kind === "birth") {
      const k = keyOf(String(e.agent));
      if (k) name(k);
    } else if (e.kind === "identity" && e.agentId != null) {
      const k = keyOf(String(e.agent));
      if (k) run(`hedera link ${e.agent}`, () => family.linkHederaIdentity(String(e.agent), k.key, String(e.agentId)));
    } else if (e.kind === "death") {
      run(`death ${e.agent}`, () => family.onDeath(String(e.agent), String(e.cause ?? "")));
    } else if (e.kind === "books" && ++books % 2 === 0) {
      for (const row of (e.agents as { agent: string; fitness?: number; energy?: number; trades?: number; sales?: number }[]) ?? []) {
        const k = keyOf(row.agent);
        if (k) run(`books ${row.agent}`, () => family.onBooks(row.agent, k.key, row));
      }
    }
  });
}

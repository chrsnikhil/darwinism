import fs from "node:fs";
import path from "node:path";
import { createPublicClient, createWalletClient, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import official from "@bloxchain/contracts/official-deployed-addresses.json" with { type: "json" };
import { cfg } from "../config.ts";
import { Governance, type Actor } from "./governance.ts";
import type { Events, ColonyEvent } from "../events.ts";
import type { Colony } from "../colony/state.ts";
import type { Keystore } from "../colony/state.ts";

const ETHERSCAN = "https://sepolia.etherscan.io";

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

  onEvent(e: ColonyEvent) {
    if (e.kind === "birth") {
      const agent = String(e.agent);
      void this.run(`birth ${agent}`, () => this.born(agent, String(e.dna ?? ""), String((e.parents as string[] | undefined)?.[0] ?? ""), String(e.account ?? "")));
    } else if (e.kind === "death") {
      const agent = String(e.agent);
      void this.run(`death ${agent}`, async () => {
        await this.ensureKnown(agent);
        return this.gov.record("recordDeath", [agent, String(e.cause ?? "")]);
      });
    } else if (e.kind === "books") {
      for (const a of (e.agents as { agent: string; fitness?: number }[]) ?? []) {
        if (typeof a.fitness === "number") void this.run(`fitness ${a.agent}`, async () => {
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
  events.on("event", (e: ColonyEvent) => {
    if (!family.ready) return;
    if (e.kind === "birth") {
      const k = keyOf(String(e.agent));
      if (k) run(`birth ${e.agent}`, async () => {
        const info = await family.onBirth(k.a, k.key, base);
        // logged on HCS too, so the web page can show names without the engine
        await events.record("name", { agent: k.a.name, ens: info.name, erc8004: info.agentId, resolver: info.resolver, chain: "sepolia" });
      });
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

import fs from "node:fs";
import path from "node:path";
import type { Address, Hex } from "viem";
import { cfg } from "../config.ts";
import { SAUCER } from "../hedera/saucer.ts";
import { longZero } from "../hedera/net.ts";
import { dnaString } from "../genome.ts";
import type { Agent } from "../colony/state.ts";
import {
  registerColonyName, createAgentName, setAgentRecords, retireAgentName, fundAgentGas, signAccountsConsent, erc7930,
  type ColonyName, type NameInfo,
} from "./ens.ts";
import { registerAgentIdentity, agentRegistrationFile } from "./erc8004.ts";

const FILE = path.join(cfg.DATA_DIR, "ens.json");
const HEDERA_CHAIN = cfg.NETWORK === "mainnet" ? 295 : 296;
/** enough Sepolia ETH for an agent to sign its own record updates (gas is ~0.0004 gwei) */
const AGENT_GAS = { min: 100_000_000_000_000n, target: 300_000_000_000_000n };

type Saved = { colony?: ColonyName; names: Record<string, NameInfo & { agentId?: string }> };

const ROLE: Record<string, string> = {
  watcher: "watches HBAR prices and gaps between markets, and trades on them",
  reader: "reads crypto news and sells its read of what it means for HBAR (x402, 0.05 HBAR)",
  swapper: "trades HBAR and USDC on SaucerSwap, careful about fees",
};

/**
 * The colony's family tree as ENS: the colony's name, one subname per agent under its parent, an
 * ERC-8004 identity each (owned by the agent's own key), the agent's signed consent for its
 * Hedera account (ENSIP-28), payment preferences (ENSIP-31), and fitness records the agent writes
 * itself. Persisted in data/ens.json; every call is idempotent.
 */
export class FamilyTree {
  s: Saved;
  constructor() {
    this.s = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { names: {} };
  }
  get ready() {
    return !!this.s.colony;
  }
  private save() {
    fs.writeFileSync(FILE, JSON.stringify(this.s, null, 2));
  }
  nameOf(agent: string) {
    return this.s.names[agent];
  }

  async setupColony(label: string) {
    this.s.colony = (await registerColonyName(label, 1, { records: { context: "Agent OS: a colony of evolving AI trading agents living on Hedera. Each agent's name is a subname of its parent's.", status: "alive" } })) as ColonyName;
    this.save();
    return this.s.colony;
  }

  /** a newborn's name, identity, consent and records; `keyHex` is the agent's own secp256k1 key */
  async onBirth(a: Agent, keyHex: string, base?: string): Promise<NameInfo & { agentId?: string }> {
    if (!this.s.colony) throw new Error("the colony has no ENS name yet (scripts/ens-setup.ts)");
    if (this.s.names[a.name]?.agentId) return this.s.names[a.name];
    const parent = a.parents[0] ? this.s.names[a.parents[0]] : undefined;
    const evm = a.evm as Address;
    const endpoints = base ? { web: `${base}/agents/${a.name}/card.json`, a2a: `${base}/agents/${a.name}/card.json` } : undefined;
    const consent = await signAccountsConsent(keyHex, `${a.name}.${parent?.name ?? this.s.colony.name}`, HEDERA_CHAIN, evm);
    const r = await createAgentName(this.s.colony, {
      label: a.name,
      agentEvm: evm,
      parent,
      records: {
        context: `${a.name}, generation ${a.gen}, ${ROLE[a.species] ?? "trades"}. Lives in the Agent OS colony on Hedera (account ${a.id}); its genes are in the dna record.`,
        endpoints,
        species: a.species,
        dna: dnaString(a.genes),
        generation: a.gen,
        parents: a.parents.map((p) => this.s.names[p]?.name ?? p),
        hedera: a.id,
        accounts: [consent],
        // ENSIP-31: pay me in HBAR, or in USDC, on Hedera
        paymentPreference: [erc7930(HEDERA_CHAIN), erc7930(HEDERA_CHAIN, longZero(SAUCER.usdc) as Address)],
      },
    });
    if (r.parent && a.parents[0]) this.s.names[a.parents[0]] = { ...this.s.names[a.parents[0]], ...r.parent };
    const info: NameInfo & { agentId?: string } = { ...r.info };
    this.s.names[a.name] = info;
    this.save();

    // ERC-8004 identity, handed to the agent's own key, linked from the name (ENSIP-25)
    const uri = base ? `${base}/agents/${a.name}/registration.json` : agentRegistrationFile({ name: a.name, description: `Agent OS colony agent (${a.species})`, ens: info.name, x402: a.species === "reader" });
    const id = await registerAgentIdentity(undefined, uri, { transferTo: evm });
    info.agentId = id.agentId.toString();
    await setAgentRecords(info, { agentId: id.agentId });
    await fundAgentGas(evm, AGENT_GAS);
    this.save();
    return info;
  }

  async onDeath(agent: string, cause: string) {
    const info = this.s.names[agent];
    if (info) await retireAgentName(info, cause);
  }

  /** the agent writes its own fitness and books with its own key (it holds text roles on its resolver) */
  async onBooks(agent: string, keyHex: string, b: { fitness?: number; energy?: number; trades?: number; sales?: number }) {
    const info = this.s.names[agent];
    if (!info) return;
    await setAgentRecords(info, { texts: { fitness: String(b.fitness ?? ""), books: JSON.stringify({ energy: b.energy, trades: b.trades, sales: b.sales, at: new Date().toISOString() }) } }, keyHex);
  }

  /** for the API: agent name -> { ens, erc8004 } */
  summary(): Record<string, { ens: string; erc8004?: string }> {
    return Object.fromEntries(Object.entries(this.s.names).map(([k, v]) => [k, { ens: v.name, erc8004: v.agentId }]));
  }
}

export type { Hex };

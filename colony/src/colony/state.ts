import fs from "node:fs";
import path from "node:path";
import type { Genes, Species } from "../genome.ts";
import type { Laws } from "./laws.ts";
import { DEFAULT_LAWS } from "./laws.ts";

export type Books = {
  /** energy (HBAR) at birth: the endowment */
  born: number;
  rentPaid: number;
  thoughts: number;
  thinkPaid: number;
  trades: number;
  tradeFees: number;
  /** x402 income (USDC) from selling signals */
  sales: number;
  salesFromOutsiders: number;
  /** x402 spending (USDC) on signals */
  dataPaid: number;
};

export type Agent = {
  /** born under ColonyLaws v2: its births and deaths are the contract's to allow */
  v2?: boolean;
  v2Refused?: { cause: string; tick: number };
  v2Dead?: { link?: string; rule?: string };
  name: string;
  species: Species;
  genes: Genes;
  dna: string;
  gen: number;
  parents: string[];
  id: string;
  evm: string;
  born: string;
  bornTick: number;
  died?: string;
  /** its ERC-8004 agentId on Hedera's own IdentityRegistry (hedera/identity.ts) */
  hederaId?: string;
  cause?: string;
  /** current HBAR position, for the gene policy's stop / take / hold rules */
  entryPrice?: number;
  entryAt?: number;
  books: Books;
  /** its trading at real prices (colony/paper.ts) */
  paper?: import("./paper.ts").PaperBook;
  /** under selection: its book's worth (USD), its lead over holding, and its health (0 death, 1 a child) */
  wealth?: number;
  edge?: number;
  health?: number;
  /** where its book stood when the current season began, and its lead over holding since */
  seasonMark?: import("./paper.ts").SeasonMark;
  seasonEdge?: number;
  /** the tick of its last trade that went through (unset: it never has) */
  lastTradeTick?: number;
  energy?: number;
  fitness?: number;
  last?: { action: string; reason: string; by: string; at: string };
  /** rent mandate (allowance to the treasury) still unspent */
  mandateLeft: number;
  /** filled in by the Sepolia side */
  ens?: string;
  blox?: string;
  erc8004?: string;
};

/** a law change an agent asked for: held by the Bloxchain account's time-lock on Sepolia until the owner decides */
export type LawProposal = {
  /** "law-" + the Bloxchain request's txId */
  id: string;
  key: string;
  from: number;
  to: number;
  /** the agent that asked */
  by: string;
  reason: string;
  status: "pending" | "approved" | "denied";
  txId: string;
  proposeTx?: string;
  decideTx?: string;
  createdAt: string;
  decidedAt?: string;
};

export type Approval = {
  id: string;
  agent: string;
  action: "buy" | "sell";
  hbarValue: number;
  size: number;
  reason: string;
  yes: string[];
  no: string[];
  stake: number;
  scheduleId?: string;
  status: "pending" | "approved" | "denied" | "expired" | "failed";
  createdAt: string;
  decidedAt?: string;
};

export type Colony = {
  v: 1;
  network: string;
  name: string;
  treasury: { id: string; evm: string };
  topics: { colony: string; immune: string };
  /** a founder's or immigrant's endowment, HBAR */
  startEnergy: number;
  laws: Laws;
  agents: Agent[];
  approvals: Approval[];
  lawProposals?: LawProposal[];
  /** the tick the selection rules switched on (every book reopened then) and the last season's end */
  selection?: { since: number; seasonEnded?: number };
  antibodies: { text: string; from: string; at: string }[];
  tick: number;
  createdAt: string;
  nursery?: { ranAt: string; champion: Genes; dna: string; unseenFitness: number; curve: { gen: number; best: number; mean: number; valBest: number }[] };
  sepolia?: { colonyAccount?: string; laws?: string; ensName?: string };
};

export function newColony(o: { name: string; network: string; treasury: { id: string; evm: string }; topics: { colony: string; immune: string }; startEnergy: number; laws?: Partial<Laws> }): Colony {
  return { v: 1, ...o, laws: { ...DEFAULT_LAWS, ...o.laws }, agents: [], approvals: [], antibodies: [], tick: 0, createdAt: new Date().toISOString() };
}

export const alive = (c: Colony) => c.agents.filter((a) => !a.died);

export function emptyBooks(born: number): Books {
  return { born, rentPaid: 0, thoughts: 0, thinkPaid: 0, trades: 0, tradeFees: 0, sales: 0, salesFromOutsiders: 0, dataPaid: 0 };
}

/** persistence: state in data/state.json, written atomically */
export class Store {
  constructor(private dir: string) {
    fs.mkdirSync(dir, { recursive: true });
  }
  get file() {
    return path.join(this.dir, "state.json");
  }
  load(): Colony | null {
    return fs.existsSync(this.file) ? (JSON.parse(fs.readFileSync(this.file, "utf8")) as Colony) : null;
  }
  save(c: Colony) {
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(c, null, 2));
    fs.renameSync(tmp, this.file);
  }
}

/** agent keys live apart from the state, in data/keys.json (never committed, never served) */
export class Keystore {
  private keys: Record<string, string>;
  constructor(private file: string) {
    this.keys = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  }
  get(id: string): string {
    const k = this.keys[id];
    if (!k) throw new Error(`no key for ${id}`);
    return k;
  }
  put(id: string, key: string) {
    this.keys[id] = key;
    fs.writeFileSync(this.file, JSON.stringify(this.keys, null, 2), { mode: 0o600 });
  }
}

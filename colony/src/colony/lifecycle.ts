import { crossover, dnaHash, dnaString, mutate, type Genes, type Species } from "../genome.ts";
import type { Rng } from "../rng.ts";
import type { Chain } from "../chain.ts";
import type { Events } from "../events.ts";
import { alive, emptyBooks, type Agent, type Colony } from "./state.ts";

/** the numbers ColonyLaws v2's rules read: lead over holding, book against its start (1 = level), HBAR to live on */
export type Fitness = { edge: number; book: number; energy: number };
export type GateAnswer = { ok: boolean; rule?: string; error?: string; link?: string };
/**
 * ColonyLaws v2 on Sepolia, behind the Bloxchain account: the engine asks before every birth and
 * death of an agent born under it, and acts only on a yes (LAWS_V2=1).
 */
export type Gate = {
  birth(name: string, dna: string, parent: { name: string; n: Fitness } | null): Promise<GateAnswer>;
  death(name: string, cause: string, n: Fitness, peers?: { name: string; n: Fitness }[]): Promise<GateAnswer>;
};
export type LifeDeps = { chain: Chain; events: Events; rng: Rng; gate?: Gate };

/** an agent's numbers as the referee reports them: under selection, its paper book */
export const fitnessOf = (a: Agent, o: Partial<Fitness> = {}): Fitness => ({ edge: a.edge ?? 0, book: 1 + (a.fitness ?? 0), energy: a.energy ?? 0, ...o });

/** the on-chain HBAR a founder gets (BODY_HBAR, to spare testnet HBAR; selection reads the paper book, scaled by startEnergy) */
const bodyOf = (c: Colony) => Number(process.env.BODY_HBAR ?? c.startEnergy);

/** what an agent is worth in HBAR, its USDC valued at `usdcPerHbar` (the venue's price) */
export async function energyOf(chain: Chain, a: Agent, usdcPerHbar: number): Promise<{ hbar: number; usdc: number; energy: number }> {
  const b = await chain.balances(a.id);
  return { ...b, energy: b.hbar + b.usdc / usdcPerHbar };
}

/**
 * A birth. Founders and immigrants are funded by the treasury with the starting energy; a child
 * takes half of its parent's HBAR and USDC. Genes come from the parent (or a crossover with a
 * mate) with mutations. Every newborn signs the colony a capped rent mandate.
 */
export async function birth(c: Colony, d: LifeDeps, o: { parent?: Agent; mate?: Agent; genes?: Genes; species?: Species; reason?: string; bodyFromTreasury?: boolean; report?: Partial<Fitness> }): Promise<Agent | null> {
  if (alive(c).length >= c.laws.maxPop) return null;
  const p = o.parent;
  if (p && (p as any).lastBirthTick === c.tick) return null; // one child per parent per tick

  const base = p ? (o.mate ? crossover(p.genes, o.mate.genes, d.rng) : p.genes) : o.genes;
  if (!base) throw new Error("a founder needs genes");
  const genes = mutate(base, c.laws.mutation, d.rng);
  const species: Species = p?.species ?? o.species ?? "watcher";
  const dna = dnaHash(genes);
  let name = `${species}-${dna.slice(0, 4)}`;
  while (c.agents.some((a) => a.name === name)) name = `${species}-${dna.slice(0, 4)}${Math.floor(d.rng() * 10)}`;

  // ColonyLaws v2 first: no yes, no account. A parent born before v2 is not in its register, so its child is not either
  let v2: GateAnswer | undefined;
  if (d.gate && (!p || p.v2)) {
    // v2's yes is written at once, so ask only when the body can be paid for: a yes for an account
    // the treasury cannot fund would leave the register a life that never was
    if (!p || o.bodyFromTreasury) {
      const need = (p ? bodyOf(c) / 2 : bodyOf(c)) + 1;
      if ((await d.chain.balances(c.treasury.id)).hbar < need) throw new Error(`the treasury is short of the ${need} HBAR a body needs`);
    }
    v2 = await d.gate.birth(name, dna, p ? { name: p.name, n: fitnessOf(p, o.report) } : null);
    if (!v2.ok) {
      await d.events.record("blocked", { agent: p?.name ?? name, what: p ? `asked for a child (${o.reason ?? "surplus"}); ColonyLaws v2 refused` : "a founder's birth; ColonyLaws v2 refused", error: v2.error, tx: v2.link?.split("/").pop(), link: v2.link, by: "ColonyLaws v2", chain: "sepolia" });
      return null;
    }
  }

  let hbar = bodyOf(c), usdc = 0;
  // under selection the child's inheritance is half its parent's book (paper.ts); its on-chain body
  // (the HBAR that pays its transactions) comes from the treasury, so a parent short of HBAR can breed
  const fromTreasury = !p || o.bodyFromTreasury;
  if (p && o.bodyFromTreasury) hbar = bodyOf(c) / 2;
  else if (p) {
    const b = await d.chain.balances(p.id);
    hbar = Math.floor((b.hbar / 2) * 1e6) / 1e6;
    usdc = Math.floor((b.usdc / 2) * 1e6) / 1e6;
  }
  const acct = await d.chain.createAgent(fromTreasury ? c.treasury.id : p!.id, hbar, `agent-os ${name}`);
  if (p) (p as any).lastBirthTick = c.tick;
  // the colony tracks the child from the moment its account exists, so nothing funded is ever lost
  const agent: Agent = {
    name, species, genes, dna,
    gen: p ? p.gen + 1 : 0,
    parents: [p?.name, o.mate?.name].filter(Boolean) as string[],
    id: acct.id, evm: acct.evm,
    born: new Date().toISOString(), bornTick: c.tick,
    books: emptyBooks(hbar), // re-valued at the first tick
    mandateLeft: 0,
    ...(v2 ? { v2: true } : {}),
  };
  c.agents.push(agent);
  if (usdc > 0 && p && !o.bodyFromTreasury) await d.chain.sendUsdc(p.id, acct.id, usdc).catch(() => { usdc = 0; });
  // founders and immigrants start with both assets, like the nursery's starting mix
  if (!p) {
    const r = await d.chain.swap(acct.id, "HBAR", +(hbar * 0.4).toFixed(4)).catch(() => null);
    if (r?.ok) usdc = r.out;
  }
  try {
    await d.chain.signMandate(acct.id, c.laws.mandate);
    agent.mandateLeft = c.laws.mandate;
  } catch { /* signed at its first rent */ }
  await d.events.record("birth", {
    agent: name, account: acct.id, evm: acct.evm, species, gen: agent.gen, parents: agent.parents,
    dna, genes: dnaString(genes), endowment: { hbar, usdc }, reason: o.reason ?? (p ? "surplus energy" : "founder"),
    ...(v2 ? { v2: v2.link } : {}),
  });
  return agent;
}

/** Apoptosis: the account is deleted and everything it holds goes home to the treasury. */
export async function death(c: Colony, d: LifeDeps, a: Agent, cause: string, o: { report?: Partial<Fitness>; peers?: { name: string; n: Fitness }[] } = {}): Promise<boolean> {
  if (a.died) return true;
  // an agent born under ColonyLaws v2 dies only if v2 says a rule condemns it. A refusal is not asked
  // again for the same reason within a season, so one disagreement is one transaction, not one a tick
  let v2: GateAnswer | undefined;
  // (once v2 has said yes, a kill that failed on Hedera is retried without asking again)
  if (d.gate && a.v2 && !a.v2Dead) {
    const why = cause.split(" (")[0];
    if (a.v2Refused?.cause === why && c.tick - a.v2Refused.tick < Math.max(1, c.laws.season)) return false;
    v2 = await d.gate.death(a.name, cause, fitnessOf(a, o.report), o.peers);
    if (!v2.ok) {
      a.v2Refused = { cause: why, tick: c.tick };
      await d.events.record("blocked", { agent: a.name, what: `the engine asked for its death (${cause}); ColonyLaws v2 refused, it lives`, error: v2.error, tx: v2.link?.split("/").pop(), link: v2.link, by: "ColonyLaws v2", chain: "sepolia" });
      return false;
    }
    a.v2Dead = { link: v2.link, rule: v2.rule };
  }
  let steps: string[] = [];
  try {
    steps = await d.chain.kill(a.id);
  } catch (e) {
    // not dead until its account is gone and its money is home; the referee tries again next tick
    console.warn(`${a.name}: could not be retired yet:`, (e as Error).message.slice(0, 120));
    return false;
  }
  a.died = new Date().toISOString();
  a.cause = cause;
  await d.events.record("death", { agent: a.name, account: a.id, cause, steps, energy: a.energy, fitness: a.fitness, gen: a.gen, ...(a.v2Dead ? { v2: a.v2Dead.link, rule: a.v2Dead.rule } : {}) });
  return true;
}

/**
 * Metabolism: the colony collects rent plus the price of this tick's thoughts under the agent's
 * mandate. Returns false when the agent cannot pay (it starves).
 */
export async function metabolize(c: Colony, d: LifeDeps, a: Agent, thoughts: number): Promise<boolean> {
  const due = +(c.laws.rent + thoughts * c.laws.thinkFee).toFixed(8);
  if (due <= 0) return true;
  try {
    if (a.mandateLeft < due) {
      // the agent signs a fresh mandate; it is still capped
      await d.chain.signMandate(a.id, c.laws.mandate);
      a.mandateLeft = c.laws.mandate;
    }
    try {
      await d.chain.collect(a.id, due, `rent ${a.name}`);
    } catch {
      // the bookkeeping can drift from the allowance on-chain (a restart mid-tick): re-sign, try once more
      await d.chain.signMandate(a.id, c.laws.mandate);
      a.mandateLeft = c.laws.mandate;
      await d.chain.collect(a.id, due, `rent ${a.name}`);
    }
    a.mandateLeft -= due;
    a.books.rentPaid += c.laws.rent;
    a.books.thinkPaid += thoughts * c.laws.thinkFee;
    a.books.thoughts += thoughts;
    return true;
  } catch {
    // starving means it really cannot pay; any other failure skips this rent
    const b = await d.chain.balances(a.id).catch(() => null);
    return !b || b.hbar >= due;
  }
}

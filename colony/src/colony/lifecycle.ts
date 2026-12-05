import { crossover, dnaHash, dnaString, mutate, type Genes, type Species } from "../genome.ts";
import type { Rng } from "../rng.ts";
import type { Chain } from "../chain.ts";
import type { Events } from "../events.ts";
import { alive, emptyBooks, type Agent, type Colony } from "./state.ts";

export type LifeDeps = { chain: Chain; events: Events; rng: Rng };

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
export async function birth(c: Colony, d: LifeDeps, o: { parent?: Agent; mate?: Agent; genes?: Genes; species?: Species; reason?: string; bodyFromTreasury?: boolean }): Promise<Agent | null> {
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

  let hbar = c.startEnergy, usdc = 0;
  // under selection the child's inheritance is half its parent's book (paper.ts); its on-chain body
  // (the HBAR that pays its transactions) comes from the treasury, so a parent short of HBAR can breed
  const fromTreasury = !p || o.bodyFromTreasury;
  if (p && o.bodyFromTreasury) hbar = c.startEnergy / 2;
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
  });
  return agent;
}

/** Apoptosis: the account is deleted and everything it holds goes home to the treasury. */
export async function death(c: Colony, d: LifeDeps, a: Agent, cause: string): Promise<boolean> {
  if (a.died) return true;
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
  await d.events.record("death", { agent: a.name, account: a.id, cause, steps, energy: a.energy, fitness: a.fitness, gen: a.gen });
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

import { z } from "zod";
import { describeGenes, type Genes, type Species } from "./genome.ts";
import type { Position, Proposal } from "./policy.ts";
import type { LLM } from "./llm.ts";

export type Decision = {
  action: "buy" | "sell" | "hold";
  /** fraction of the side being sold (USD for a buy, HBAR for a sell) */
  size: number;
  confidence: number;
  reason: string;
  /** the agent wants the colony's and the owner's approval */
  escalate: boolean;
  by: "llm" | "genes";
};

export type BrainContext = {
  name: string;
  species: Species;
  genes: Genes;
  proposal: Proposal;
  news: { score: number; why: string };
  position: Position;
  price: number;
  antibodies: string[];
  books?: { energy: number; start: number; earned: number; spent: number };
  /** big moves think harder */
  effort?: "low" | "high";
};

const DecisionSchema = z.object({
  action: z.enum(["buy", "sell", "hold"]),
  size: z.number(),
  confidence: z.number(),
  reason: z.string(),
  escalate: z.boolean(),
});

const ROLE: Record<Species, string> = {
  watcher: "You are a Watcher: you watch prices and gaps between markets.",
  reader: "You are a News Reader: you read the news and sell your read of it to other agents.",
  swapper: "You are a Swapper: you execute trades cleanly and care about fees.",
};

/** who the agent is, from its genes, for the system prompt */
export function persona(c: BrainContext): string {
  return [
    `You are ${c.name}, an AI trading agent living in a colony on Hedera. ${ROLE[c.species]}`,
    "You hold HBAR and USDC in your own account. You pay rent and pay for every thought, so you",
    "must earn more than you burn or you die. Your genes describe your temperament:",
    ...describeGenes(c.genes).map((l) => `- ${l}`),
    "Your genes proposed a trade. You may confirm it, make it smaller, or veto it (hold); you may",
    "not trade the other way. Be concrete about why in one or two short sentences. Set escalate to",
    "true only for a move you think needs the colony's and your owner's approval.",
  ].join("\n");
}

function prompt(c: BrainContext): string {
  const v = c.position.hbar * c.price + c.position.usd;
  return [
    `HBAR price: $${c.price.toFixed(5)}.`,
    `You hold ${c.position.hbar.toFixed(2)} HBAR and ${c.position.usd.toFixed(2)} USDC (worth $${v.toFixed(2)}).`,
    c.position.entryPrice ? `Your HBAR position was opened at $${c.position.entryPrice.toFixed(5)}.` : "You have no open HBAR position.",
    c.books ? `Your energy is ${c.books.energy.toFixed(2)} (you were born with ${c.books.start.toFixed(2)}).` : "",
    `News Reader's signal: ${c.news.score.toFixed(2)} on a -1..1 scale (${c.news.why}).`,
    `Your genes propose: ${c.proposal.action}${c.proposal.action === "hold" ? "" : ` ${(c.proposal.size * 100).toFixed(0)}%`} because ${c.proposal.why}.`,
    c.antibodies.length ? `Lessons the colony learned the hard way:\n${c.antibodies.map((a) => `- ${a}`).join("\n")}` : "",
    "Reply with action (buy, sell or hold), size (fraction 0-1 of the side you sell), confidence (0-1), reason, escalate.",
  ].filter(Boolean).join("\n");
}

/**
 * The model picks, code decides: whatever comes back is clamped to the genes and the balance.
 * With no brain, or a brain that fails, the gene proposal stands (or the agent holds).
 */
export async function decide(llm: LLM | null, c: BrainContext): Promise<Decision> {
  const genes: Decision = { action: c.proposal.action, size: c.proposal.size, confidence: 0.5, reason: c.proposal.why, escalate: false, by: "genes" };
  // The genes decide whether there is a trade at all (that is what evolution selects); the brain
  // is asked only when they propose one, to confirm it, make it smaller or veto it, and say why.
  // Its trades against the genes were a coin flip that still paid the costs.
  if (!llm || c.proposal.action === "hold") return clamp(genes, c);
  let d: Decision;
  try {
    const out = await llm.json({ system: persona(c), user: prompt(c), schema: DecisionSchema, effort: c.effort ?? "low" });
    d = { ...out, reason: out.reason.slice(0, 280), by: "llm" };
  } catch (e) {
    // a brain that fails (a rate limit, bad JSON) leaves the genes' proposal standing
    d = { ...genes, reason: `${c.proposal.why} (brain unavailable: ${(e as Error).message})`.slice(0, 280) };
  }
  return clamp(d, c);
}

function clamp(d: Decision, c: BrainContext): Decision {
  const value = c.position.hbar * c.price + c.position.usd;
  const canBuy = value > 0 && c.position.usd > 0.01 * value;
  const canSell = value > 0 && c.position.hbar * c.price > 0.01 * value;
  if ((d.action === "buy" && !canBuy) || (d.action === "sell" && !canSell)) {
    return { ...d, action: "hold", size: 0, reason: `${d.reason} (nothing to ${d.action} with)` };
  }
  if (d.action === "hold") return { ...d, size: 0 };
  // the brain may not open a trade the genes did not propose, nor turn one around: that is a veto
  if (d.action !== c.proposal.action) return { ...d, action: "hold", size: 0, reason: `vetoed: ${d.reason}`.slice(0, 280) };
  // exits proposed by the genes (stop loss, take profit) may sell everything; nothing else may
  // trade more than the genes allow
  const cap = c.proposal.action === d.action ? Math.max(c.genes.size, c.proposal.size) : c.genes.size;
  return {
    ...d,
    size: Math.min(cap, Math.max(0.01, Number.isFinite(d.size) ? d.size : 0)),
    confidence: Math.min(1, Math.max(0, Number.isFinite(d.confidence) ? d.confidence : 0)),
  };
}

const NewsSchema = z.object({ score: z.number(), why: z.string() });

/** News Reader's read of the headlines: -1 (bad for HBAR) to 1 (good), with a short reason. */
export async function scoreNews(llm: LLM | null, headlines: string[]): Promise<{ score: number; why: string; by: "llm" | "none" }> {
  if (!headlines.length) return { score: 0, why: "no headlines", by: "none" };
  if (!llm) return { score: 0, why: "no brain to read the news", by: "none" };
  // a model sometimes leaves a field out: one more try before giving up on this read
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = await llm.json({
        system: "You are News Reader, an agent that reads crypto headlines and says what they mean for the HBAR price over the next few hours. Be calibrated: most news means little.",
        user: `Headlines, newest first:\n${headlines.slice(0, 15).map((h) => `- ${h}`).join("\n")}\n\nReply with JSON: {"score": a number from -1 (bad for HBAR) to 1 (good), "why": one sentence naming the headline that matters}.`,
        schema: NewsSchema,
        effort: "low",
      });
      return { score: Math.max(-1, Math.min(1, out.score)), why: out.why.slice(0, 200), by: "llm" };
    } catch (e) {
      last = e;
    }
  }
  return { score: 0, why: `news unreadable: ${(last as Error).message}`.slice(0, 200), by: "none" };
}

const LessonSchema = z.object({ lesson: z.string() });

/** After a painful loss, the colony writes down one lesson (an antibody) for every agent. */
export async function learnLesson(llm: LLM | null, t: { agent: string; reason: string; lossPct: number; news: string }): Promise<string> {
  const fallback = `${t.agent} lost ${t.lossPct.toFixed(1)}% after acting on: ${t.reason}`.slice(0, 160);
  if (!llm) return fallback;
  try {
    const out = await llm.json({
      system: "You are the colony's immune memory. Turn a losing trade into one short, general rule other trading agents can follow. Under 20 words.",
      user: `Agent ${t.agent} lost ${t.lossPct.toFixed(1)}%. It acted because: ${t.reason}. The news at the time: ${t.news}.`,
      schema: LessonSchema,
      effort: "high",
    });
    return out.lesson.slice(0, 160);
  } catch {
    return fallback;
  }
}

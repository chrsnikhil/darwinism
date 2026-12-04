import type { Genes } from "./genome.ts";
import type { Candle } from "./market/prices.ts";

/** What the agent holds. `entryPrice`/`entryAt` describe its current HBAR position. */
export type Position = { hbar: number; usd: number; entryPrice?: number; entryAt?: number };

/** `size` is the fraction of the side being sold: USD for a buy, HBAR for a sell. */
export type Proposal = { action: "buy" | "sell" | "hold"; size: number; why: string };

/**
 * The gene policy: what the genes alone would do. The nursery trades on it directly; live, it is
 * the proposal the brain starts from. `news` is News Reader's score, -1 (bad for HBAR) to 1.
 */
export function propose(g: Genes, candles: Candle[], pos: Position, news: number): Proposal {
  const last = candles[candles.length - 1];
  if (!last) return { action: "hold", size: 0, why: "no prices" };
  const price = last.c;
  const hbarValue = pos.hbar * price;
  const total = hbarValue + pos.usd;
  const holdsHbar = total > 0 && hbarValue > 0.01 * total;
  const holdsUsd = total > 0 && pos.usd > 0.01 * total;

  if (holdsHbar && pos.entryPrice) {
    const pnl = (price / pos.entryPrice - 1) * 100;
    if (pnl <= -g.stop) return { action: "sell", size: 1, why: `stop loss: down ${(-pnl).toFixed(2)}% since entry` };
    if (pnl >= g.take) return { action: "sell", size: 1, why: `take profit: up ${pnl.toFixed(2)}% since entry` };
    if (pos.entryAt !== undefined && (last.t - pos.entryAt) / 3600 >= g.hold) {
      return { action: "sell", size: g.size, why: `held ${Math.round((last.t - pos.entryAt) / 3600)}h, longer than planned` };
    }
  }

  const lb = Math.max(1, Math.round(g.lookback));
  if (candles.length <= lb) return { action: "hold", size: 0, why: "not enough history yet" };
  const momentum = (price / candles[candles.length - 1 - lb].c - 1) * 100;
  const signal = g.trend * momentum + g.newsTrust * news * 2;
  const why = `${lb}h move ${momentum.toFixed(2)}%, news ${news.toFixed(2)}, signal ${signal.toFixed(2)} vs trigger ${g.trigger.toFixed(2)}`;
  if (signal >= g.trigger && holdsUsd) return { action: "buy", size: g.size, why };
  if (signal <= -g.trigger && holdsHbar) return { action: "sell", size: g.size, why };
  return { action: "hold", size: 0, why };
}

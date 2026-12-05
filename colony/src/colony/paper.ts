/**
 * The paper book: an agent's trading, measured at real prices.
 *
 * The colony trades on Hedera testnet, where the SaucerSwap pool's price is made up (about 2 USDC
 * per HBAR against a real ~0.045), so a testnet swap proves the agent really acts on-chain but says
 * nothing about whether the trade was any good. Every swap an agent makes is therefore also filled
 * here, on paper money (PAPER_USD, $1,000 by default), at the real HBAR price its decision saw (the
 * live mainnet SaucerSwap pool, or the replayed history in time-lapse), paying the mainnet pool's
 * fee and the gas its swap really cost. Its score is that book against simply holding.
 *
 * Gas is the same number of HBAR on both networks (they share one exchange rate), so the testnet
 * swap's fee is the mainnet cost. On $1,000 it is a rounding error; on a 20-HBAR testnet account it
 * would starve the agent, which is why the colony gives testnet agents their swap gas back.
 */
export type PaperBook = {
  /** what it holds now */
  hbar: number;
  usd: number;
  /** what it opened with, and the same left untouched (the "just holding" benchmark) */
  startUsd: number;
  startPrice: number;
  holdHbar: number;
  holdUsd: number;
  trades: number;
  gasHbar: number;
  feeUsd: number;
};

export const PAPER_USD = Number(process.env.PAPER_USD ?? 1000);
/** the mainnet WHBAR/USDC pool's fee (SaucerSwap V2 pool 9: 0.15%) */
export const POOL_FEE = 0.0015;

/** a new book, half HBAR and half USD at `price` (USD per HBAR), as a new agent holds both */
export function openPaper(price: number, usd = PAPER_USD): PaperBook {
  const hbar = usd / 2 / price;
  return { hbar, usd: usd / 2, startUsd: usd, startPrice: price, holdHbar: hbar, holdUsd: usd / 2, trades: 0, gasHbar: 0, feeUsd: 0 };
}

/**
 * Fill a trade of `fraction` of the side it sells (HBAR in: sells HBAR for USD), at `price` (USD
 * per HBAR) less the pool fee, then pay `gasHbar`. Returns what went in and what came out.
 */
export function fillPaper(p: PaperBook, from: "HBAR" | "USDC", fraction: number, price: number, gasHbar: number) {
  const f = Math.max(0, Math.min(1, fraction));
  let spent: number, got: number;
  if (from === "HBAR") {
    spent = p.hbar * f;
    got = spent * price * (1 - POOL_FEE);
    p.hbar -= spent;
    p.usd += got;
    p.feeUsd += spent * price * POOL_FEE;
  } else {
    spent = p.usd * f;
    got = (spent / price) * (1 - POOL_FEE);
    p.usd -= spent;
    p.hbar += got;
    p.feeUsd += spent * POOL_FEE;
  }
  const gas = Math.min(Math.max(0, gasHbar), p.hbar);
  p.hbar -= gas;
  p.gasHbar += gas;
  p.trades += 1;
  return { spent, got, gas };
}

/** what the book is worth at `price`: in USD, its growth since it opened, and its lead over just holding */
export function paperScore(p: PaperBook, price: number) {
  const usd = p.hbar * price + p.usd;
  const hold = p.holdHbar * price + p.holdUsd;
  return { usd: +usd.toFixed(2), pnl: +(usd / p.startUsd - 1).toFixed(6), vsHold: +(usd / hold - 1).toFixed(6), trades: p.trades };
}

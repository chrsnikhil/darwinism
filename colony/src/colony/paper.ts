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
  /** costs paid (rent, thoughts, signals) and income earned (signal sales) out of and into the book:
   * set aside when judging how well it trades */
  costUsd?: number;
  incomeUsd?: number;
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

/**
 * What the book is worth at `price`: in USD, its growth since it opened (everything counted), and
 * its trading lead over just holding: its worth with its costs added back and its income taken out,
 * against the untouched opening book, so rent, signals bought and signals sold don't decide who
 * trades best. Trading fees and gas do count: they are part of trading.
 */
export function paperScore(p: PaperBook, price: number) {
  const usd = p.hbar * price + p.usd;
  const hold = p.holdHbar * price + p.holdUsd;
  const traded = usd + (p.costUsd ?? 0) - (p.incomeUsd ?? 0);
  return { usd: +usd.toFixed(2), pnl: +(usd / p.startUsd - 1).toFixed(6), vsHold: +(traded / hold - 1).toFixed(6), trades: p.trades };
}

/** a cost paid from the book in USD: from its dollars first, then by selling HBAR at `price` */
export function chargePaper(p: PaperBook, usd: number, price: number) {
  p.costUsd = (p.costUsd ?? 0) + usd;
  const fromUsd = Math.min(p.usd, usd);
  p.usd -= fromUsd;
  const rest = usd - fromUsd;
  if (rest > 0 && price > 0) p.hbar = Math.max(0, p.hbar - rest / price);
}

/** income into the book, in USD */
export function creditPaper(p: PaperBook, usd: number) {
  p.usd += usd;
  p.incomeUsd = (p.incomeUsd ?? 0) + usd;
}

/**
 * A birth divides the book like a cell: the child takes half of each side and opens its own
 * "just holding" benchmark at `price`; the parent keeps half, with its opening and benchmark halved
 * too, so its growth and its lead over holding carry on unchanged.
 */
export function splitPaper(p: PaperBook, price: number): PaperBook {
  const hbar = p.hbar / 2, usd = p.usd / 2;
  p.hbar -= hbar;
  p.usd -= usd;
  p.startUsd /= 2;
  p.holdHbar /= 2;
  p.holdUsd /= 2;
  p.costUsd = (p.costUsd ?? 0) / 2;
  p.incomeUsd = (p.incomeUsd ?? 0) / 2;
  // the child inherits the parent's position, but its lazy twin is what every agent's is: its
  // starting money held half in HBAR, half in dollars, from its birth. (Benchmarked against its
  // inherited position instead, a child of a parent sitting in cash could never lead when HBAR
  // fell, while its parent, in the same cash, did: children were judged unfairly.)
  const startUsd = hbar * price + usd;
  return { hbar, usd, startUsd, startPrice: price, holdHbar: startUsd / 2 / price, holdUsd: startUsd / 2, trades: 0, gasHbar: 0, feeUsd: 0, costUsd: 0, incomeUsd: 0 };
}

/**
 * Where a book stood when a season began: its trading (costs added back, income taken out, as in
 * `paperScore`) and its "just holding" benchmark, both at the price then.
 */
export type SeasonMark = { traded: number; hold: number };

export function markPaper(p: PaperBook, price: number): SeasonMark {
  const usd = p.hbar * price + p.usd;
  return { traded: usd + (p.costUsd ?? 0) - (p.incomeUsd ?? 0), hold: p.holdHbar * price + p.holdUsd };
}

/**
 * The lead over holding gained this season alone: how much its trading grew against how much
 * holding grew since `m`. A lead banked seasons ago and sat on since scores nothing.
 */
export function seasonEdge(p: PaperBook, m: SeasonMark, price: number) {
  const now = markPaper(p, price);
  if (!(m.traded > 0 && m.hold > 0 && now.hold > 0)) return 0;
  return now.traded / m.traded / (now.hold / m.hold) - 1;
}

/** the selection rules' view of a book: growth since it opened, edge over holding, and health between death and a child */
export function vitality(p: PaperBook, price: number, laws: { birthAt: number; dieAt: number; dieEdge: number }) {
  const s = paperScore(p, price);
  const growth = s.usd / p.startUsd;
  const byGrowth = (growth - laws.dieAt) / (laws.birthAt - laws.dieAt);
  const byEdge = (s.vsHold + laws.dieEdge) / (2 * laws.dieEdge);
  return { wealth: s.usd, growth, edge: s.vsHold, health: Math.max(0, Math.min(1, Math.min(byGrowth, byEdge))) };
}

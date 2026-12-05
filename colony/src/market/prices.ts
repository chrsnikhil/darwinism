import fs from "node:fs";
import path from "node:path";
import { getJson } from "../retry.ts";

/** one hour of HBAR/USD; `t` is unix seconds at the start of the hour */
export type Candle = { t: number; o: number; h: number; l: number; c: number };

const CACHE = path.resolve(import.meta.dirname, "../../data/history.json");

/**
 * Real HBAR/USD hourly history: Kraken's last 720 hourly candles, extended back with CoinGecko's
 * hourly prices. Cached for an hour in data/history.json.
 */
export async function fetchHistory(days = 90, o: { cache?: boolean } = {}): Promise<Candle[]> {
  if (o.cache !== false && fs.existsSync(CACHE)) {
    const c = JSON.parse(fs.readFileSync(CACHE, "utf8"));
    if (Date.now() - c.fetchedAt < 3600_000 && c.days >= days) return c.candles.slice(-days * 24);
  }
  const byHour = new Map<number, Candle>();
  try {
    const cg = await getJson<{ prices: [number, number][] }>(
      `https://api.coingecko.com/api/v3/coins/hedera-hashgraph/market_chart?vs_currency=usd&days=${Math.min(days, 90)}`,
    );
    for (const [ms, p] of cg.prices) {
      const t = Math.floor(ms / 3600_000) * 3600;
      byHour.set(t, { t, o: p, h: p, l: p, c: p });
    }
  } catch (e) {
    console.warn("coingecko history unavailable:", (e as Error).message);
  }
  const kr = await getJson<{ error: string[]; result: Record<string, (string | number)[][]> }>(
    "https://api.kraken.com/0/public/OHLC?pair=HBARUSD&interval=60",
  );
  const rows = Object.entries(kr.result).find(([k]) => k !== "last")?.[1] ?? [];
  for (const r of rows) {
    const t = Number(r[0]);
    byHour.set(t, { t, o: +r[1], h: +r[2], l: +r[3], c: +r[4] });
  }
  const candles = [...byHour.values()].sort((a, b) => a.t - b.t);
  fs.mkdirSync(path.dirname(CACHE), { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify({ fetchedAt: Date.now(), days, candles }));
  return candles.slice(-days * 24);
}

/**
 * The live HBAR price in USD from SaucerSwap's mainnet USDC/HBAR pool (pool 9), falling back to
 * Kraken. Mainnet prices are used on both networks: testnet pools are not priced by a real market.
 */
export async function livePrice(): Promise<{ usd: number; source: string }> {
  try {
    const pools = await getJson<any[]>("https://api.saucerswap.finance/v2/pools");
    const p = pools.find((x) => x.id === 9);
    const s = Number(BigInt(p.sqrtRatioX96)) / 2 ** 96;
    const bPerA = (s * s * 10 ** p.tokenA.decimals) / 10 ** p.tokenB.decimals;
    const hbarPerUsdc = p.tokenA.symbol === "USDC" ? bPerA : 1 / bPerA;
    return { usd: 1 / hbarPerUsdc, source: "saucerswap" };
  } catch {
    const k = await getJson<any>("https://api.kraken.com/0/public/Ticker?pair=HBARUSD");
    const v = Object.values(k.result)[0] as any;
    return { usd: Number(v.c[0]), source: "kraken" };
  }
}

/**
 * The most dramatic stretch of history, for a time-lapse: the start index of the `hours`-long
 * window whose price swung the most (its high over its low), leaving `lead` candles before it for
 * the agents' look-back.
 */
export function mostDramatic(candles: Candle[], hours = 72, lead = 48): number {
  let best = lead, swing = -1;
  for (let i = lead; i + hours <= candles.length; i++) {
    let hi = -Infinity, lo = Infinity;
    for (let j = i; j < i + hours; j++) {
      hi = Math.max(hi, candles[j].h, candles[j].c);
      lo = Math.min(lo, candles[j].l, candles[j].c);
    }
    if (hi / lo > swing) { swing = hi / lo; best = i; }
  }
  return best;
}

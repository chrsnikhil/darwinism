import { gauss, type Rng } from "./rng.ts";

/** An agent's DNA: ten numbers that shape how it trades and how much it thinks. */
export type Genes = {
  /** fraction of the available side traded at once */
  size: number;
  /** -1 buys dips and sells rips, +1 follows momentum */
  trend: number;
  /** hours of price history behind the momentum signal */
  lookback: number;
  /** percent move needed before it acts */
  trigger: number;
  /** weight of News Reader's signal, 0 ignores the news */
  newsTrust: number;
  /** hours it means to hold a position */
  hold: number;
  /** stop loss, percent */
  stop: number;
  /** take profit, percent */
  take: number;
  /** decisions per day; every decision costs energy */
  thinkRate: number;
  /** how readily it asks the colony and you before acting, 0 bold to 1 careful */
  caution: number;
};

export type Species = "watcher" | "reader" | "swapper";

export const GENE_SPECS: Record<keyof Genes, { min: number; max: number; sigma: number }> = {
  size: { min: 0.05, max: 0.5, sigma: 0.05 },
  trend: { min: -1, max: 1, sigma: 0.25 },
  lookback: { min: 1, max: 24, sigma: 3 },
  trigger: { min: 0.2, max: 4, sigma: 0.4 },
  newsTrust: { min: 0, max: 1, sigma: 0.15 },
  hold: { min: 1, max: 48, sigma: 6 },
  stop: { min: 1, max: 10, sigma: 1 },
  take: { min: 1, max: 15, sigma: 1.5 },
  thinkRate: { min: 4, max: 96, sigma: 10 },
  caution: { min: 0, max: 1, sigma: 0.15 },
};

export const GENE_KEYS = Object.keys(GENE_SPECS) as (keyof Genes)[];

const clamp = (k: keyof Genes, v: number) => Math.min(GENE_SPECS[k].max, Math.max(GENE_SPECS[k].min, v));

export function randomGenes(r: Rng): Genes {
  const g = {} as Genes;
  for (const k of GENE_KEYS) g[k] = GENE_SPECS[k].min + r() * (GENE_SPECS[k].max - GENE_SPECS[k].min);
  return g;
}

/** Each gene mutates with probability `rate`; at least one gene always changes. */
export function mutate(g: Genes, rate: number, r: Rng): Genes {
  const out = { ...g };
  let changed = false;
  for (const k of GENE_KEYS) {
    if (r() < rate) {
      out[k] = clamp(k, out[k] + gauss(r) * GENE_SPECS[k].sigma);
      changed ||= out[k] !== g[k];
    }
  }
  while (!changed) {
    const k = GENE_KEYS[Math.floor(r() * GENE_KEYS.length)];
    out[k] = clamp(k, out[k] + gauss(r) * GENE_SPECS[k].sigma);
    changed = out[k] !== g[k];
  }
  return out;
}

/** uniform crossover: every gene comes whole from one parent */
export function crossover(a: Genes, b: Genes, r: Rng): Genes {
  const out = {} as Genes;
  for (const k of GENE_KEYS) out[k] = r() < 0.5 ? a[k] : b[k];
  return out;
}

/** 8 hex characters: FNV-1a over the genes rounded to 3 decimals */
export function dnaHash(g: Genes): string {
  const s = GENE_KEYS.map((k) => g[k].toFixed(3)).join("|");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** the genome as short text, for the ENS `dna` record and the HCS birth message */
export function dnaString(g: Genes): string {
  return GENE_KEYS.map((k) => `${k}=${+g[k].toFixed(3)}`).join(";");
}

export function parseDna(s: string): Genes {
  const g = {} as Genes;
  for (const part of s.split(";")) {
    const [k, v] = part.split("=");
    if (k in GENE_SPECS) g[k as keyof Genes] = clamp(k as keyof Genes, Number(v));
  }
  for (const k of GENE_KEYS) if (!Number.isFinite(g[k])) throw new Error(`dna is missing ${k}`);
  return g;
}

/** The genes in plain words: the persona the brain is given. */
export function describeGenes(g: Genes): string[] {
  const pct = (v: number) => `${v.toFixed(1)}%`;
  return [
    g.trend > 0.3 ? "you follow momentum" : g.trend < -0.3 ? "you buy dips and sell rallies" : "you have no strong view on momentum",
    `you look back ${Math.round(g.lookback)} hours and act on moves of about ${pct(g.trigger)}`,
    `you trade about ${Math.round(g.size * 100)}% of what you hold at a time`,
    g.newsTrust > 0.6 ? "you trust the news a lot" : g.newsTrust < 0.25 ? "you mostly ignore the news" : "you weigh the news a little",
    `you plan to hold for about ${Math.round(g.hold)} hours, cut losses at ${pct(g.stop)} and take profit at ${pct(g.take)}`,
    g.caution > 0.6 ? "you are careful and ask before big moves" : g.caution < 0.3 ? "you are bold" : "you are moderately careful",
  ];
}

const BASE_HUE: Record<Species, number> = { watcher: 215, reader: 30, swapper: 140 };

/** body colour: the species hue, shifted by `trend`, lighter for small traders */
export function tint(g: Genes, species: Species): [number, number, number] {
  const h = (BASE_HUE[species] + g.trend * 22 + 360) % 360;
  const s = 0.55 + 0.3 * g.caution;
  const l = 0.62 - 0.22 * ((g.size - GENE_SPECS.size.min) / (GENE_SPECS.size.max - GENE_SPECS.size.min));
  return hslToRgb(h, s, l);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255)) as [number, number, number];
}

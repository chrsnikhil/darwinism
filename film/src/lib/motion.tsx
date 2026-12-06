import React from "react";
import { AbsoluteFill } from "remotion";
import { clamp, rand, useTwos } from "./twos";

/**
 * Motion, the way a 1960s animator would time it: every move anticipates (a small wind-up the
 * other way), overshoots, and settles, all on twos. Nothing here draws anything; it only moves
 * what is already drawn, so the look stays exactly as it is.
 */

/** anticipate, overshoot, settle: 0 -> (dip) -> (past 1) -> 1 over u in [0, 1] */
export function ao(u: number, wind = 0.12, over = 0.12) {
  u = clamp(u);
  if (u < 0.25) return -wind * Math.sin((u / 0.25) * Math.PI);
  if (u < 0.75) {
    const k = (u - 0.25) / 0.5;
    return (1 + over) * (1 - (1 - k) ** 3);
  }
  const k = (u - 0.75) / 0.25;
  return 1 + over * (1 - k);
}

/** the drawing number (0, 1, 2...) `t` frames after `at`, on twos whatever the parity of `at` */
export const drawing = (t: number, at: number) => Math.floor((t - at) / 2);

/**
 * A value that moves between poses: `keys` are [frame, value]; at each key it travels from where
 * it was with anticipation and overshoot over `len` frames (len / 2 drawings, each held two
 * frames), then holds. The in-betweens are sampled per drawing, so every move reads the same
 * whatever frame its key lands on: wind-up, the big drawing, past it, settle.
 */
export function keyed(t: number, keys: [number, number][], len = 10, wind = 0.12, over = 0.12): number {
  const n = Math.max(2, Math.round(len / 2));
  const at = (i: number, time: number): number => {
    if (i === 0) return keys[0][1];
    const [f, target] = keys[i];
    const from = at(i - 1, f);
    const d = drawing(time, f);
    if (d >= n) return target;
    return from + (target - from) * ao((d + 0.5) / n, wind, over);
  };
  let i = 0;
  while (i + 1 < keys.length && t >= keys[i + 1][0]) i++;
  return at(i, t);
}

/** a wave: a 4-drawing arm cycle (up, out, up, in), each pose held 4 frames; `phase` offsets it */
export function wave(t: number, phase = 0, hi = -80, lo = -38) {
  const cycle = [hi, (hi + lo) / 2, lo, (hi + lo) / 2];
  return cycle[Math.floor((t + phase) / 4) % 4];
}

/**
 * Seeds for idle cycles (blinks, antenna sway), so characters don't blink in step. They must be
 * the same on every render of a frame (Remotion renders frames in several tabs at once, so
 * React's useId, a mount-order counter on the client, won't do): each placement (an SG, a tile)
 * mixes its own numbers into the seed it hands down, and a character adds its own salt.
 */
export const SeedCtx = React.createContext(1);

export function mix(...n: number[]) {
  let h = 7;
  for (const v of n) h = (h * 31 + Math.round(v * 13)) % 9973;
  return Math.abs(h);
}

export function strSeed(s: string) {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return h;
}

/** the seed for this spot in the film, salted for one character */
export function useSeed(salt = 0) {
  return mix(React.useContext(SeedCtx), salt);
}

/** hands a fresh seed down to whatever is inside (use it where look-alike characters share a shot) */
export const Seeded: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => {
  const base = React.useContext(SeedCtx);
  return <SeedCtx.Provider value={mix(base, n, 3)}>{children}</SeedCtx.Provider>;
};

/** true for the 4 frames (two drawings) of a blink, every 2.5 to 4.5 seconds */
export function blinking(t: number, seed: number) {
  const period = 60 + Math.floor(rand(seed) * 48);
  return (t + Math.floor(rand(seed * 3) * period)) % period < 4;
}

/** squash and stretch on landing, anchored at the feet: [scaleX, scaleY] for k frames since landing; `amt` scales it */
export function landing(k: number, amt = 1): [number, number] {
  const table: [number, number][] = [[1.18, 0.8], [0.92, 1.1], [1.04, 0.97]];
  const d = Math.floor(k / 2);
  const [x, y] = k >= 0 && d < table.length ? table[d] : [1, 1];
  return [1 + (x - 1) * amt, 1 + (y - 1) * amt];
}

/**
 * Entrances, drawing by drawing: `y` is the height above the mark (as a share of the drop), `sx`
 * and `sy` the squash and stretch about the feet. A character falls stretched, lands on drawing
 * 2 squashed, rebounds and settles; a prop (gravestone, sign, piggy bank) is stiffer.
 */
const HOP = [
  { y: -1, sx: 0.84, sy: 1.2 },
  { y: -0.36, sx: 0.88, sy: 1.15 },
  { y: 0, sx: 1.2, sy: 0.8 },
  { y: 0, sx: 0.93, sy: 1.09 },
  { y: 0, sx: 1.03, sy: 0.98 },
];
const DROP = [
  { y: -1, sx: 0.97, sy: 1.05 },
  { y: -0.38, sx: 0.98, sy: 1.04 },
  { y: 0, sx: 1.1, sy: 0.9 },
  { y: -0.05, sx: 0.97, sy: 1.03 },
  { y: 0, sx: 1.01, sy: 0.99 },
];
/** the drawings land on the third, so an entrance keyed to land at `at` starts 4 frames earlier */
export const LAND = 4;

export function entrance(t: number, at: number, mode: "hop" | "drop") {
  const table = mode === "hop" ? HOP : DROP;
  const d = drawing(t, at - LAND);
  if (d < 0) return null;
  return d < table.length ? table[d] : { y: 0, sx: 1, sy: 1 };
}

/**
 * A jump on the spot, drawing by drawing from `at`: crouch, take off stretched, the top, fall,
 * land squashed on drawing 4 (frame `at + 8`), rebound, settle. `y` is a share of the height.
 */
const JUMP = [
  { y: 0, sx: 1.08, sy: 0.9 },
  { y: -0.7, sx: 0.92, sy: 1.12 },
  { y: -1, sx: 0.97, sy: 1.04 },
  { y: -0.55, sx: 0.94, sy: 1.08 },
  { y: 0, sx: 1.14, sy: 0.87 },
  { y: 0, sx: 0.96, sy: 1.05 },
  { y: 0, sx: 1.01, sy: 0.99 },
];
export const JUMP_LAND = 8;

/** the transform for a jump of `height` units started at `at` (about the feet at 0, 0); "" when still */
export function jump(t: number, at: number, height = 60) {
  const d = drawing(t, at);
  const j = d >= 0 ? JUMP[d] : undefined;
  return j ? `translate(0 ${j.y * height}) scale(${j.sx} ${j.sy})` : "";
}

/**
 * The frame something last landed or was hit, handed down to the characters inside so their
 * loose parts (antennas) can whip and settle after it. -1e9 = nothing has happened.
 */
export const Jolt = React.createContext<number>(-1e9);

/** an antenna's swing in degrees, `k` frames after an impact: trails up in the fall, whips over, springs back */
export function whip(k: number) {
  if (k < -LAND) return 0;
  if (k < 0) return -10;
  const table = [26, -15, 9, -5, 2];
  const d = Math.floor(k / 2);
  return d < table.length ? table[d] : 0;
}

/** a short screen shake after each hit, a new offset every drawing */
export function shake(t: number, hits: number[], amp = 14): [number, number] {
  for (const h of hits) {
    const k = t - h;
    if (k >= 0 && k < 10) {
      const a = amp * (1 - k / 10);
      const d = Math.floor(k / 2);
      return [(rand(h * 7 + d) - 0.5) * 2 * a, (rand(h * 13 + d * 5) - 0.5) * 2 * a];
    }
  }
  return [0, 0];
}

/**
 * The camera: a slow push toward `focus`, stepped on threes as in the reference, plus a shake on
 * each of `hits`. Wrap a scene's drawings and type in it; leave the section label outside.
 */
export const Cam: React.FC<{ dur: number; push?: number; focus?: [number, number]; hits?: number[]; amp?: number; from?: number; children: React.ReactNode }> = ({
  dur, push = 0.04, focus = [960, 540], hits = [], amp = 14, from = 0, children,
}) => {
  const t = useTwos(3);
  const u = clamp((t - from) / Math.max(1, dur - from));
  const s = 1 + push * (u * u * (3 - 2 * u));
  const [sx, sy] = shake(useTwos(), hits, amp);
  return (
    <AbsoluteFill style={{ transformOrigin: `${focus[0]}px ${focus[1]}px`, transform: `translate(${sx}px, ${sy}px) scale(${s})` }}>
      {children}
    </AbsoluteFill>
  );
};

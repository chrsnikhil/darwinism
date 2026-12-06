import { useCurrentFrame } from "remotion";

/**
 * The reference films are animated "on twos": every drawing, even the paper grain, holds for two
 * frames (12 drawings a second at 24 fps); camera moves step "on threes". Every animation here
 * reads the stepped frame, never the raw one.
 */
export function useTwos(step = 2) {
  const f = useCurrentFrame();
  return Math.floor(f / step) * step;
}

/** a deterministic random number in [0, 1) for a seed (the same every render) */
export function rand(seed: number) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

/** 0 before `start`, 1 after `start + len`, eased between (cubic out) */
export function ease(t: number, start: number, len: number) {
  const u = clamp((t - start) / Math.max(1, len));
  return 1 - (1 - u) ** 3;
}

/**
 * A slam: nothing before `at`, then the full thing in one frame, overshooting and settling back
 * in two or three drawings (the measured bounce of the reference's words).
 */
export function slam(t: number, at: number) {
  if (t < at) return { on: false, scale: 0, rot: 0 };
  const k = t - at;
  const scale = k < 2 ? 1.14 : k < 4 ? 0.96 : k < 6 ? 1.02 : 1;
  const rot = k < 2 ? -1.5 : k < 4 ? 0.8 : 0;
  return { on: true, scale, rot };
}

/** a pose index that changes every `hold` frames: pose-to-pose limited animation */
export function pose(t: number, poses: number, hold = 12, offset = 0) {
  return Math.floor((t + offset) / hold) % poses;
}

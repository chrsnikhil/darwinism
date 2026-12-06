import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { C } from "../style";
import { rand, useTwos } from "./twos";
import { EdgeDefs } from "./ink";

/**
 * The film stock every shot sits on: mottled paper (two turbulence layers), grain that boils on
 * twos, dust and the odd scratch, a vignette, and a slight gate weave. `tone` picks the paper's
 * colour (olive, teal, mint, mustard...).
 */
/** set by the film for segments that show a real recording: the print keeps its paper, but drops
 * its softening blur and most of its grain, so the recording's small text stays sharp */
export const Sharp = React.createContext(false);

export const Paper: React.FC<{ tone?: string; blotch?: string; children?: React.ReactNode; weave?: boolean }> = ({ tone = C.paper, blotch = C.paperDark, children, weave = true }) => {
  const t = useTwos();
  const { width, height } = useVideoConfig();
  const sharp = React.useContext(Sharp);
  const seed = Math.floor(t / 2);
  // gate weave: the whole print shifts a pixel or two, a new position every other drawing
  const wx = weave ? (rand(seed * 3.1) - 0.5) * 3 : 0;
  const wy = weave ? (rand(seed * 7.7) - 0.5) * 2 : 0;
  // the print breathes: its exposure drifts a percent or so either way, a new value every drawing
  // (measured on the reference: about 1.5% peak to peak over a second)
  const breathe = 0.65 * Math.sin(seed * 0.37) + 0.35 * Math.sin(seed * 1.31 + 2) + 0.25 * (rand(seed * 3.3) - 0.5);
  return (
    <AbsoluteFill style={{ backgroundColor: tone, overflow: "hidden" }}>
      <EdgeDefs />
      <AbsoluteFill style={{ transform: `translate(${wx}px, ${wy}px)` }}>
        <Mottle color={blotch} width={width} height={height} />
        <AbsoluteFill style={{ filter: sharp ? "none" : "blur(0.6px)" }}>{children}</AbsoluteFill>
      </AbsoluteFill>
      <Print width={width} height={height} />
      <Grain seed={seed} opacity={sharp ? 0.08 : 0.22} />
      <AbsoluteFill style={{ background: breathe > 0 ? "#FFF6DA" : "#1E1A08", opacity: Math.abs(breathe) * 0.012, pointerEvents: "none" }} />
      <Dust seed={seed} width={width} height={height} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 60%, rgba(40,30,0,0.22) 100%)", pointerEvents: "none" }} />
    </AbsoluteFill>
  );
};

/**
 * The aged card stock: soft clouds of a darker paper colour, and over them the reference's
 * sponged blotches (sharper-edged, a little taller than wide), plus fine specks. Fixed, not boiling.
 */
const Mottle: React.FC<{ color: string; width: number; height: number }> = ({ color, width, height }) => (
  <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
    <filter id="mottle" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.0035 0.005" numOctaves="3" seed="7" />
      <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.2 0 0 0 -0.85" />
    </filter>
    <filter id="sponge" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.024 0.015" numOctaves="3" seed="19" />
      <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  6 0 0 0 -3.1" />
      <feGaussianBlur stdDeviation="1.6" />
    </filter>
    <filter id="specks" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="3" seed="3" />
      <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3 0 0 0 -1.45" />
    </filter>
    <rect width="100%" height="100%" fill={color} filter="url(#mottle)" opacity={0.22} />
    <rect width="100%" height="100%" fill={color} filter="url(#sponge)" opacity={0.1} />
    <rect width="100%" height="100%" fill={color} filter="url(#specks)" opacity={0.1} />
    {/* the stock's fibres: short curled strands pressed into the card, light and dark, fixed */}
    {FIBRES.map((f, i) => (
      <path key={i} d={`M ${f.x * width} ${f.y * height} q ${f.cx} ${f.cy} ${f.dx} ${f.dy}`} stroke={f.light ? "#E4E3B8" : "#6E7238"} strokeWidth={f.w} fill="none" strokeLinecap="round" opacity={f.light ? 0.32 : 0.2} />
    ))}
  </svg>
);

const FIBRES = Array.from({ length: 90 }, (_, i) => {
  const a = rand(i * 7.3) * Math.PI * 2;
  const len = 9 + rand(i * 3.1) * 22;
  const bend = (rand(i * 5.9) - 0.5) * len * 0.9;
  return {
    x: rand(i * 1.7 + 0.3), y: rand(i * 2.9 + 0.7),
    dx: Math.cos(a) * len, dy: Math.sin(a) * len,
    cx: Math.cos(a) * len * 0.5 - Math.sin(a) * bend, cy: Math.sin(a) * len * 0.5 + Math.cos(a) * bend,
    w: 0.8 + rand(i * 4.4) * 0.9, light: rand(i * 6.1) > 0.45,
  };
});

/**
 * The print over everything, cels included: the paint and paper are never quite even. A soft,
 * patchy unevenness and a fine paper tooth, both soft-light (neutral on average, so the palette
 * stays where it is). Fixed to the print, like the stock's own texture.
 */
const Print: React.FC<{ width: number; height: number }> = ({ width, height }) => (
  <>
    <svg width={width} height={height} style={{ position: "absolute", inset: 0, mixBlendMode: "soft-light", opacity: 0.2, pointerEvents: "none" }}>
      <filter id="print-patch" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.009" numOctaves="2" seed="41" />
        <feColorMatrix type="matrix" values="1.4 0 0 0 -0.2  1.4 0 0 0 -0.2  1.4 0 0 0 -0.2  0 0 0 0 1" />
      </filter>
      <rect width="100%" height="100%" filter="url(#print-patch)" />
    </svg>
    <svg width={width} height={height} style={{ position: "absolute", inset: 0, mixBlendMode: "soft-light", opacity: 0.2, pointerEvents: "none" }}>
      <filter id="print-tooth" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.42" numOctaves="2" seed="5" />
        <feColorMatrix type="matrix" values="2.2 0 0 0 -0.6  2.2 0 0 0 -0.6  2.2 0 0 0 -0.6  0 0 0 0 1" />
      </filter>
      <rect width="100%" height="100%" filter="url(#print-tooth)" />
    </svg>
  </>
);

/** film grain, a new pattern every other frame */
const Grain: React.FC<{ seed: number; opacity?: number }> = ({ seed, opacity = 0.22 }) => (
  <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, mixBlendMode: "multiply", opacity, pointerEvents: "none" }}>
    <filter id={`grain${seed % 8}`}>
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed={seed % 97} />
      <feColorMatrix type="saturate" values="0" />
    </filter>
    <rect width="100%" height="100%" filter={`url(#grain${seed % 8})`} />
  </svg>
);

/** a few dark specks and, now and then, a hairline scratch */
const Dust: React.FC<{ seed: number; width: number; height: number }> = ({ seed, width, height }) => {
  const specks = Array.from({ length: 5 }, (_, i) => ({ x: rand(seed * 13 + i) * width, y: rand(seed * 29 + i * 3) * height, r: 1 + rand(seed + i * 7) * 2.2 }));
  const scratch = rand(seed * 5.3) > 0.82;
  const hair = rand(seed * 8.9) > 0.94;
  // dirt on the negative prints light: now and then a pale fleck among the dark ones
  const pale = rand(seed * 11.3) > 0.55 ? { x: rand(seed * 17.9) * width, y: rand(seed * 19.1) * height, r: 1.4 + rand(seed * 23.7) * 2 } : null;
  const hx = rand(seed * 4.1) * width;
  const hy = rand(seed * 6.7) * height;
  const sx = rand(seed * 2.2) * width;
  return (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {specks.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#2a2410" opacity={0.45} />)}
      {pale && <circle cx={pale.x} cy={pale.y} r={pale.r} fill="#FBF3DC" opacity={0.55} />}
      {hair && <path d={`M ${hx} ${hy} c 14 -10 30 4 22 16 s -26 10 -14 26 s 30 6 34 -8`} stroke="#2a2410" strokeWidth={1.4} fill="none" opacity={0.4} />}
      {scratch && <path d={`M ${sx} 0 q ${(rand(seed) - 0.5) * 40} ${height / 2} ${(rand(seed * 9) - 0.5) * 30} ${height}`} stroke="#2a2410" strokeWidth={1.2} fill="none" opacity={0.35} />}
    </svg>
  );
};

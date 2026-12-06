import React from "react";
import { C, F } from "../style";
import { useTwos } from "../lib/twos";

export type Sponsor = "hedera" | "ens" | "bloxchain";

/**
 * An embroidered sponsor patch, as if sewn onto the film: a twill base, an overlocked (merrowed)
 * edge, the logo and the lettering in satin stitch (thread sheen running one way), a running-stitch
 * outline round each shape, a little thread fuzz, and the shadow of a patch that sits proud of the
 * paper. Lettering in the film's own faces (Bungee, Bebas Neue).
 */
const SPEC: Record<Sponsor, { name: string; tag: string; base: string; edge: string; thread: string; thread2: string; text: string; nameSize: number }> = {
  hedera: { name: "HEDERA", tag: "AGENTS · HCS · X402", base: "#1C1C22", edge: "#ECEAE4", thread: "#F5F4F0", thread2: "#C9C6BE", text: "#F5F4F0", nameSize: 40 },
  ens: { name: "ENS", tag: "NAMES · IDENTITY", base: "#F3F6FF", edge: "#3D7BF6", thread: "#5A9BFF", thread2: "#2F66E0", text: "#1F4FC2", nameSize: 50 },
  bloxchain: { name: "BLOXCHAIN", tag: "GOVERNED ON-CHAIN", base: "#211B3D", edge: "#E2B13C", thread: "#9C8CFF", thread2: "#6B58E8", text: "#F2E6C2", nameSize: 30 },
};

/** a satin-stitch fill: thread laid at an angle, with a sheen line and a shadow line per stitch */
const Satin: React.FC<{ id: string; color: string; angle?: number }> = ({ id, color, angle = -35 }) => (
  <pattern id={id} width={3.2} height={3.2} patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle})`}>
    <rect width={3.2} height={3.2} fill={color} />
    <rect width={1} height={3.2} fill="rgba(255,255,255,0.32)" />
    <rect x={2.2} width={1} height={3.2} fill="rgba(0,0,0,0.2)" />
  </pattern>
);

/** the sponsor's mark, drawn as stitched shapes (fills reference the satin patterns by id) */
const Logo: React.FC<{ sponsor: Sponsor; k: string }> = ({ sponsor, k }) => {
  const stitch = { stroke: "rgba(0,0,0,0.45)", strokeWidth: 1.6, strokeDasharray: "4 3" };
  if (sponsor === "hedera") {
    // Hedera's mark: two uprights and two crossbars
    return (
      <g>
        <rect x={-30} y={-42} width={14} height={84} rx={2} fill={`url(#${k}-satin)`} {...stitch} />
        <rect x={16} y={-42} width={14} height={84} rx={2} fill={`url(#${k}-satin)`} {...stitch} />
        <rect x={-17} y={-19} width={34} height={10} fill={`url(#${k}-satin-h)`} {...stitch} />
        <rect x={-17} y={9} width={34} height={10} fill={`url(#${k}-satin-h)`} {...stitch} />
      </g>
    );
  }
  if (sponsor === "ens") {
    // ENS's mark: a diamond split into two offset shards
    return (
      <g>
        <path d="M -4 -54 L -36 -2 L -4 20 Z" fill={`url(#${k}-satin)`} {...stitch} />
        <path d="M 4 -20 L 36 2 L 4 54 Z" fill={`url(#${k}-satin2)`} {...stitch} />
      </g>
    );
  }
  // Bloxchain: a governed block, an isometric cube with a smaller linked block beside it
  const cube = (cx: number, cy: number, s: number) => (
    <g transform={`translate(${cx} ${cy}) scale(${s})`}>
      <path d="M 0 -30 L 26 -15 L 0 0 L -26 -15 Z" fill={`url(#${k}-satin)`} {...stitch} />
      <path d="M -26 -15 L 0 0 L 0 30 L -26 15 Z" fill={`url(#${k}-satin2)`} {...stitch} />
      <path d="M 26 -15 L 0 0 L 0 30 L 26 15 Z" fill={`url(#${k}-satin-dk)`} {...stitch} />
    </g>
  );
  return (
    <g>
      {cube(-10, 4, 1.25)}
      {cube(32, 26, 0.62)}
      <path d="M 14 14 Q 20 6 24 16" fill="none" stroke={SPEC.bloxchain.text} strokeWidth={3.5} strokeLinecap="round" />
    </g>
  );
};

export const Patch: React.FC<{ sponsor: Sponsor; size?: number }> = ({ sponsor, size = 240 }) => {
  const s = SPEC[sponsor];
  const k = `patch-${sponsor}`;
  return (
    <svg width={size} height={size} viewBox="-160 -160 320 320" style={{ overflow: "visible" }}>
      <defs>
        <pattern id={`${k}-twill`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={6} height={6} fill={s.base} />
          <rect width={2} height={6} fill="rgba(255,255,255,0.07)" />
          <rect x={3} width={1} height={6} fill="rgba(0,0,0,0.16)" />
        </pattern>
        <Satin id={`${k}-satin`} color={s.thread} />
        <Satin id={`${k}-satin-h`} color={s.thread} angle={35} />
        <Satin id={`${k}-satin2`} color={s.thread2} angle={30} />
        <Satin id={`${k}-satin-dk`} color={sponsor === "bloxchain" ? "#4A3AC4" : s.thread2} angle={-60} />
        <Satin id={`${k}-text`} color={s.text} angle={70} />
        <Satin id={`${k}-edge`} color={s.edge} angle={0} />
        <path id={`${k}-arc-top`} d="M -102 0 A 102 102 0 0 1 102 0" />
        <path id={`${k}-arc-bot`} d="M -112 0 A 112 112 0 0 0 112 0" />
        {/* thread fuzz on every edge, then the patch's shadow on the paper */}
        <filter id={`${k}-sewn`} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={3} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale={1.8} xChannelSelector="R" yChannelSelector="G" result="d" />
          <feDropShadow in="d" dx={5} dy={7} stdDeviation={3} floodColor={C.ink} floodOpacity={0.5} />
        </filter>
      </defs>
      <g filter={`url(#${k}-sewn)`}>
        {/* the twill base */}
        <circle r={146} fill={`url(#${k}-twill)`} />
        {/* the merrowed edge: a thick overlock, each wrap a short radial stitch */}
        <circle r={140} fill="none" stroke={`url(#${k}-edge)`} strokeWidth={22} />
        <circle r={140} fill="none" stroke="rgba(0,0,0,0.32)" strokeWidth={22} strokeDasharray="1.3 2.7" />
        <circle r={151.5} fill="none" stroke="rgba(0,0,0,0.4)" strokeWidth={1.4} />
        <circle r={128.5} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={1.4} />
        {/* an inner running stitch */}
        <circle r={118} fill="none" stroke={s.text} strokeOpacity={0.75} strokeWidth={2.4} strokeDasharray="6 5" />
        {/* the lettering, in satin stitch */}
        <text fontFamily={F.block} fontSize={s.nameSize} fill={`url(#${k}-text)`} stroke="rgba(0,0,0,0.35)" strokeWidth={1} letterSpacing={2}>
          <textPath href={`#${k}-arc-top`} startOffset="50%" textAnchor="middle">{s.name}</textPath>
        </text>
        <text fontFamily={F.title} fontSize={24} fill={`url(#${k}-text)`} stroke="rgba(0,0,0,0.25)" strokeWidth={0.6} letterSpacing={3} dominantBaseline="hanging">
          <textPath href={`#${k}-arc-bot`} startOffset="50%" textAnchor="middle">{s.tag}</textPath>
        </text>
        {/* the mark */}
        <g transform="translate(0 6) scale(0.95)">
          <Logo sponsor={sponsor} k={k} />
        </g>
      </g>
    </svg>
  );
};

/**
 * The patch on screen while the narration talks about its sponsor: in the top right corner, it is
 * slapped on (big and tilted, then down with an overshoot, on twos like the rest of the film). A
 * patch that carries on from the segment before simply stays.
 */
export const SponsorPatch: React.FC<{ sponsor: Sponsor; carry?: boolean; at?: number }> = ({ sponsor, carry = false, at = 6 }) => {
  const t = useTwos() - (carry ? -999 : at);
  if (t < 0) return null;
  const settle = Math.exp(-t / 3.2);
  const scale = 1 + 0.55 * settle * Math.cos(t * 0.95);
  const rot = -7 + 16 * settle * Math.cos(t * 0.8);
  return (
    <div style={{ position: "absolute", right: 14, top: 6, width: 206, height: 206, transform: `rotate(${rot}deg) scale(${scale})`, transformOrigin: "50% 50%", pointerEvents: "none", zIndex: 5 }}>
      <Patch sponsor={sponsor} size={206} />
    </div>
  );
};

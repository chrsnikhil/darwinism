import React from "react";
import { C, F } from "../style";
import { useTwos } from "../lib/twos";
import { MARKS } from "./logos";

export type Sponsor = "hedera" | "ens" | "bloxchain";

/**
 * An embroidered sponsor patch, as if sewn onto the film: a twill base, an overlocked (merrowed)
 * edge, the sponsor's official mark (./logos, shapes unchanged) and the lettering in satin stitch
 * (thread sheen running one way), a running-stitch outline round each shape, raised thread, a little
 * fuzz, and the shadow of a patch that sits proud of the paper. Colours are each sponsor's own;
 * lettering in the film's own faces (Bungee, Bebas Neue).
 */
const SPEC: Record<Sponsor, { name: string; tag: string; base: string; edge: string; text: string; nameSize: number }> = {
  hedera: { name: "HEDERA", tag: "AGENTS · HCS · X402", base: "#1C1C22", edge: "#ECEAE4", text: "#F5F4F0", nameSize: 40 },
  ens: { name: "ENS", tag: "NAMES · IDENTITY", base: "#F4F9FC", edge: "#0080BC", text: "#011A25", nameSize: 40 },
  bloxchain: { name: "BLOXCHAIN", tag: "GOVERNED ON-CHAIN", base: "#0F1115", edge: "#9723AC", text: "#FAFAFA", nameSize: 30 },
};

/** a satin-stitch fill: thread laid at an angle, with a sheen line and a shadow line per stitch */
const Satin: React.FC<{ id: string; color: string; angle?: number; unit?: number }> = ({ id, color, angle = -35, unit = 1 }) => (
  <pattern id={id} width={3.2 * unit} height={3.2 * unit} patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle})`}>
    <rect width={3.2 * unit} height={3.2 * unit} fill={color} />
    <rect width={1 * unit} height={3.2 * unit} fill="rgba(255,255,255,0.32)" />
    <rect x={2.2 * unit} width={1 * unit} height={3.2 * unit} fill="rgba(0,0,0,0.2)" />
  </pattern>
);

/** the mark's box on the patch, in patch units */
const BOX = 116;
const markScale = (sponsor: Sponsor) => {
  const [, , w, h] = MARKS[sponsor].viewBox;
  return Math.min(BOX / w, BOX / h);
};

/**
 * The sponsor's official mark in satin stitch: each shape as published, filled with thread (the
 * stitch direction alternating between shapes), a running stitch round its edges, raised by `-puff`.
 */
const Logo: React.FC<{ sponsor: Sponsor; k: string }> = ({ sponsor, k }) => {
  const m = MARKS[sponsor];
  const [x, y, w, h] = m.viewBox;
  const sc = markScale(sponsor);
  return (
    <g filter={`url(#${k}-puff)`}>
      <g transform={`scale(${sc}) translate(${-x - w / 2} ${-y - h / 2})`}>
        {m.paths.map((d, i) => (
          <path key={i} d={d} fill={`url(#${k}-satin${i % 2 ? "-b" : ""})`} stroke="rgba(0,0,0,0.42)" strokeWidth={1.3 / sc} strokeDasharray={`${3.6 / sc} ${2.6 / sc}`} />
        ))}
      </g>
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
        <Satin id={`${k}-satin`} color={MARKS[sponsor].color} unit={1 / markScale(sponsor)} />
        <Satin id={`${k}-satin-b`} color={MARKS[sponsor].color} angle={40} unit={1 / markScale(sponsor)} />
        {/* raised thread: a soft bump from the mark's own outline, lit from the top left */}
        <filter id={`${k}-puff`} x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur in="SourceAlpha" stdDeviation={2.2} result="b" />
          <feSpecularLighting in="b" surfaceScale={3} specularConstant={0.6} specularExponent={16} lightingColor="#ffffff" result="sp">
            <fePointLight x={-140} y={-220} z={170} />
          </feSpecularLighting>
          <feComposite in="sp" in2="SourceAlpha" operator="in" result="spIn" />
          <feComposite in="SourceGraphic" in2="spIn" operator="arithmetic" k1={0} k2={1} k3={0.55} k4={0} result="lit" />
          <feDropShadow in="lit" dx={0.9} dy={1.5} stdDeviation={0.9} floodColor="#000000" floodOpacity={0.5} />
        </filter>
        <Satin id={`${k}-text`} color={s.text} angle={70} />
        <Satin id={`${k}-edge`} color={s.edge} angle={0} />
        <path id={`${k}-arc-top`} d="M -93 0 A 93 93 0 0 1 93 0" />
        <path id={`${k}-arc-bot`} d="M -95 0 A 95 95 0 0 0 95 0" />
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
        <circle r={122} fill="none" stroke={s.text} strokeOpacity={0.75} strokeWidth={2.4} strokeDasharray="6 5" />
        {/* the lettering, in satin stitch */}
        <text fontFamily={F.block} fontSize={s.nameSize} fill={`url(#${k}-text)`} stroke="rgba(0,0,0,0.35)" strokeWidth={1} letterSpacing={2}>
          <textPath href={`#${k}-arc-top`} startOffset="50%" textAnchor="middle">{s.name}</textPath>
        </text>
        <text fontFamily={F.title} fontSize={24} fill={`url(#${k}-text)`} stroke="rgba(0,0,0,0.25)" strokeWidth={0.6} letterSpacing={3} dominantBaseline="hanging">
          <textPath href={`#${k}-arc-bot`} startOffset="50%" textAnchor="middle">{s.tag}</textPath>
        </text>
        {/* the mark */}
        <g transform="translate(0 4)">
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

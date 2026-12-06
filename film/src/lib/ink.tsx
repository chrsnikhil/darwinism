import React from "react";
import { C, F } from "../style";
import { slam, useTwos } from "./twos";
import { entrance, Jolt, mix, SeedCtx } from "./motion";

/** path helpers, so every shape can be inked the same way */
export const ell = (cx: number, cy: number, rx: number, ry = rx) =>
  `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${2 * rx} 0 a ${rx} ${ry} 0 1 0 ${-2 * rx} 0 Z`;
export const rrect = (x: number, y: number, w: number, h: number, r: number) =>
  `M ${x + r} ${y} h ${w - 2 * r} a ${r} ${r} 0 0 1 ${r} ${r} v ${h - 2 * r} a ${r} ${r} 0 0 1 ${-r} ${r} h ${-(w - 2 * r)} a ${r} ${r} 0 0 1 ${-r} ${-r} v ${-(h - 2 * r)} a ${r} ${r} 0 0 1 ${r} ${-r} Z`;
export const poly = (pts: [number, number][]) => `M ${pts.map((p) => p.join(" ")).join(" L ")} Z`;

/**
 * Misregistration is the press's, not the drawing's: the colour plate slips the same few pixels
 * on the screen whatever size a thing is drawn. A drawing blown up (a close-up) wraps itself in
 * <Reg k={1 / its scale}> so its fills slip by the same amount as everyone else's.
 */
export const RegCtx = React.createContext(1);
export const Reg: React.FC<{ k: number; children: React.ReactNode }> = ({ k, children }) => <RegCtx.Provider value={k}>{children}</RegCtx.Provider>;

/**
 * A shape the way the reference prints it: a flat fill knocked a few pixels off its outline
 * (misregistered), and the outline in deep teal ink, never black.
 */
export const Ink: React.FC<{ d: string; fill?: string; sw?: number; off?: [number, number]; stroke?: string; opacity?: number; dash?: string }> = ({
  d, fill = C.cream, sw = 5, off = [5, 4], stroke = C.ink, opacity = 1, dash,
}) => {
  // one press, one slip: a big shape's fill slips no further than a small one's (at most 9 px)
  const k0 = React.useContext(RegCtx);
  const k = Math.min(k0, 9 / Math.max(1, Math.hypot(off[0], off[1])));
  return (
    <g opacity={opacity}>
      {fill !== "none" && <path d={d} fill={fill} transform={`translate(${off[0] * k} ${off[1] * k})`} />}
      {sw > 0 && <path d={d} fill="none" stroke={stroke} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={dash} />}
    </g>
  );
};

/** a plain inked stroke (arms, legs, motion lines) */
export const Line: React.FC<{ d: string; sw?: number; stroke?: string; opacity?: number; dash?: string }> = ({ d, sw = 6, stroke = C.ink, opacity = 1, dash }) => (
  <path d={d} fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" opacity={opacity} strokeDasharray={dash} />
);

/** a filled tube with an ink edge: sleeves, trouser legs, thick limbs */
export const Tube: React.FC<{ d: string; w: number; fill: string; sw?: number }> = ({ d, w, fill, sw = 5 }) => (
  <g>
    <path d={d} fill="none" stroke={C.ink} strokeWidth={w + sw * 2} strokeLinecap="round" strokeLinejoin="round" />
    <path d={d} fill="none" stroke={fill} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" transform="translate(2 2)" />
  </g>
);

/**
 * Line boil: drawings in the reference are retraced every two frames, so their edges crawl a
 * little. A displacement filter re-seeded on a 3-drawing cycle does the same to any SVG group.
 */
export const BoilDefs: React.FC<{ id: string; amount?: number; pad?: number }> = ({ id, amount = 3.2, pad = 5 }) => {
  const t = useTwos();
  const k = (Math.floor(t / 2) % 3) + 1;
  return (
    <defs>
      <filter id={id} x={`-${pad}%`} y={`-${pad * 2}%`} width={`${100 + pad * 2}%`} height={`${100 + pad * 4}%`}>
        <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="1" seed={k * 11} result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale={amount} xChannelSelector="R" yChannelSelector="G" result="d" />
        {/* the displacement samples without smoothing, so it leaves stair-steps on every edge; a hair of blur makes them a soft printed edge */}
        <feGaussianBlur in="d" stdDeviation="0.55" />
      </filter>
    </defs>
  );
};

/**
 * The same boil for the flat panels that are laid out as boxes rather than drawn (the handbook
 * card, plaques, word panels, the exhibit page): `filter: EDGE` on a panel's background makes its
 * edges a printed, retraced line like everything drawn. Defined once per shot (in Paper).
 */
export const EDGE = "url(#panel-edge)";
export const EdgeDefs: React.FC = () => (
  <svg width={0} height={0} style={{ position: "absolute" }}>
    <BoilDefs id="panel-edge" amount={2.6} pad={12} />
  </svg>
);

/** an SVG sheet whose drawings boil: everything inside is redrawn on twos */
export const Sheet: React.FC<{ w: number; h: number; id: string; children: React.ReactNode; style?: React.CSSProperties; boil?: number }> = ({ w, h, id, children, style, boil = 3.2 }) => (
  <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", ...style }}>
    <BoilDefs id={id} amount={boil} />
    <g filter={`url(#${id})`}>{children}</g>
  </svg>
);

/** a word or line that slams on at frame `at` (one frame, a bounce, settled) */
export const Slam: React.FC<{
  at: number; x: number; y: number; children: React.ReactNode; font?: string; size?: number; color?: string; shadow?: string;
  rot?: number; panel?: string; panelRot?: number; anchor?: "left" | "center" | "right"; weight?: number; spacing?: number; style?: React.CSSProperties;
}> = ({ at, x, y, children, font = F.title, size = 120, color = C.cream, shadow = C.orange, rot = 0, panel, panelRot = -3, anchor = "center", weight = 400, spacing = 1, style }) => {
  const t = useTwos();
  const s = slam(t, at);
  if (!s.on) return null;
  const tx = anchor === "center" ? "-50%" : anchor === "right" ? "-100%" : "0";
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(${tx}, -50%) rotate(${rot + s.rot}deg) scale(${s.scale})`, transformOrigin: "center", whiteSpace: "nowrap" }}>
      {/* the panel is padded from the cap-height box in pixels, nudged half the drop shadow so text and shadow sit centred */}
      {panel && (
        <div style={{
          position: "absolute", top: -size * 0.2, bottom: -size * 0.2, left: -size * 0.24, right: -size * 0.24,
          translate: shadow ? `${size * 0.022}px ${size * 0.02}px` : undefined,
          background: panel, transform: `rotate(${panelRot}deg)`, border: `5px solid ${C.ink}`, boxShadow: `7px 6px 0 ${C.ink}`, filter: EDGE,
        }} />
      )}
      <div style={{
        position: "relative", fontFamily: font, fontSize: size, color, lineHeight: 1, letterSpacing: spacing, marginRight: -spacing, fontWeight: weight,
        // trim the line box to the capitals, so "centred" means the letters, not the font's ascender and descender
        textBox: "trim-both cap alphabetic",
        textShadow: shadow ? `${size * 0.045}px ${size * 0.04}px 0 ${shadow}` : undefined, ...style,
      } as React.CSSProperties}>
        {children}
      </div>
    </div>
  );
};

/** typewriter text: one character more every frame from `at` */
export const TypeOn: React.FC<{ at: number; text: string; style?: React.CSSProperties; cps?: number }> = ({ at, text, style, cps = 24 }) => {
  const t = useTwos();
  const n = Math.max(0, Math.floor(((t - at) / 24) * cps));
  if (t < at) return null;
  return <span style={style}>{text.slice(0, n)}</span>;
};

/**
 * An SVG group that arrives at `at`. Type and stamps slam on (the default); characters `hop` in,
 * falling stretched and landing squashed on `at` about their feet; props `drop` in stiffer, about
 * `anchor` (the local y of their base). `h` is the drop in local units.
 */
export const SG: React.FC<{
  at: number; x?: number; y?: number; s?: number; rot?: number; children: React.ReactNode; until?: number;
  mode?: "slam" | "hop" | "drop"; h?: number; anchor?: number;
}> = ({ at, x = 0, y = 0, s = 1, rot = 0, children, until, mode = "slam", h, anchor = 0 }) => {
  const t = useTwos();
  const seed = mix(React.useContext(SeedCtx), x, y, at);
  if (until !== undefined && t >= until) return null;
  if (mode === "slam") {
    const k = slam(t, at);
    if (!k.on) return null;
    return (
      <SeedCtx.Provider value={seed}>
        <Jolt.Provider value={at}><g transform={`translate(${x} ${y}) rotate(${rot + k.rot}) scale(${s * k.scale})`}>{children}</g></Jolt.Provider>
      </SeedCtx.Provider>
    );
  }
  const e = entrance(t, at, mode);
  if (!e) return null;
  const drop = (h ?? (mode === "hop" ? 240 : 300)) * s;
  return (
    <SeedCtx.Provider value={seed}>
      <Jolt.Provider value={at}>
        <g transform={`translate(${x} ${y + e.y * drop}) rotate(${rot}) scale(${s}) translate(0 ${anchor}) scale(${e.sx} ${e.sy}) translate(0 ${-anchor})`}>{children}</g>
      </Jolt.Provider>
    </SeedCtx.Provider>
  );
};

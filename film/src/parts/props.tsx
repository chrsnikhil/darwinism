import React from "react";
import { C, F } from "../style";
import { ell, Ink, Line, poly, rrect } from "../lib/ink";
import { rand, useTwos } from "../lib/twos";
import { Jolt, strSeed, whip } from "../lib/motion";
import { MARK } from "../script";

/** a fat brown wallet with a dollar on its flap */
export const Wallet: React.FC<{ s?: number }> = ({ s = 1 }) => (
  <g transform={`scale(${s})`}>
    <Ink d={rrect(-48, -34, 96, 66, 10)} fill={C.brown} sw={5} />
    <Ink d={rrect(-48, -34, 96, 28, 8)} fill="#7A4A26" sw={5} off={[3, 2]} />
    <text x={0} y={22} textAnchor="middle" fontFamily={F.block} fontSize={30} fill={C.mustard}>$</text>
  </g>
);

export const Coin: React.FC<{ s?: number; label?: string }> = ({ s = 1, label = "$" }) => (
  <g transform={`scale(${s})`}>
    <Ink d={ell(0, 0, 26)} fill={C.mustard} sw={5} off={[3, 3]} />
    <circle r={17} fill="none" stroke={C.ink} strokeWidth={2.5} opacity={0.6} />
    <text y={10} textAnchor="middle" fontFamily={F.block} fontSize={label.length > 1 ? 14 : 26} fill={C.ink}>{label}</text>
  </g>
);

/** a piggy bank with its balance painted on its side */
export const Piggy: React.FC<{ label?: string; s?: number; wag?: number }> = ({ label = "$1,000", s = 1, wag = 0 }) => (
  <g transform={`scale(${s})`}>
    <Ink d="M -120 -40 L -126 0 L -96 0 L -92 -30 Z" fill="#E59A8A" sw={5} />
    <Ink d="M 70 -40 L 74 0 L 104 0 L 100 -30 Z" fill="#E59A8A" sw={5} />
    <Ink d={ell(0, -110, 160, 100)} fill="#EFA898" sw={6} off={[8, 5]} />
    <Ink d="M 80 -190 L 120 -240 L 128 -170 Z" fill="#E59A8A" sw={5} />
    <Ink d={ell(160, -118, 30, 36)} fill="#E59A8A" sw={5} />
    <circle cx={152} cy={-124} r={6} fill={C.ink} />
    <circle cx={168} cy={-110} r={6} fill={C.ink} />
    <circle cx={100} cy={-150} r={10} fill={C.ink} />
    <g transform={`rotate(${wag} -158 -120)`}><Line d="M -160 -120 q -40 -10 -30 -40 q 10 -20 24 0" sw={6} /></g>
    <Ink d={rrect(-40, -214, 80, 14, 7)} fill={C.ink} sw={0} off={[0, 0]} />
    <path d={rrect(-40, -214, 80, 14, 7)} fill={C.ink} />
    <text x={-10} y={-84} textAnchor="middle" fontFamily={F.title} fontSize={78} fill={C.ink}>{label}</text>
  </g>
);

/** a rubber stamp's impression: double border, block capitals, slightly ragged */
export const Stamp: React.FC<{ text: string; color?: string; w?: number; size?: number; rot?: number }> = ({ text, color = C.red, w, size = 64, rot = -8 }) => {
  // "|" breaks the impression into lines, each centred
  const lines = text.split("|");
  const width = w ?? Math.max(...lines.map((l) => l.length)) * size * 0.72 + 50;
  const lead = size * 1.1;
  const h = size * 1.45 + (lines.length - 1) * lead;
  // the impression: a rubber stamp never inks evenly, so specks and patches of the paper show
  // through (a noise mask, the same for a given stamp every frame)
  const id = `stamp${strSeed(text + color + size)}`;
  const inset = Math.min(12, size * 0.17);
  const box = { x: -width / 2 - 10, y: -h / 2 - 10, width: width + 20, height: h + 20 };
  return (
    <g transform={`rotate(${rot})`} opacity={0.92}>
      <defs>
        <filter id={`${id}f`} x="0" y="0" width="100%" height="100%" filterUnits="objectBoundingBox">
          <feTurbulence type="fractalNoise" baseFrequency={Math.min(0.05, Math.max(0.012, 1.8 / size))} numOctaves="3" seed={strSeed(text) % 50} />
          {/* worn patches where the noise peaks; a small stamp loses less, so its words still read */}
          <feColorMatrix type="matrix" values={`0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -12 0 0 0 ${size < 40 ? 9.9 : 8.9}`} />
        </filter>
        <mask id={id} maskUnits="userSpaceOnUse" {...box}><rect {...box} fill="#fff" filter={`url(#${id}f)`} /></mask>
      </defs>
      <g mask={`url(#${id})`}>
        <rect x={-width / 2} y={-h / 2} width={width} height={h} rx={10} fill="none" stroke={color} strokeWidth={8} />
        {/* the inner rule's inset follows the stamp's size, so a small stamp's words sit clear of it */}
        <rect x={-width / 2 + inset} y={-h / 2 + inset} width={width - 2 * inset} height={h - 2 * inset} rx={6} fill="none" stroke={color} strokeWidth={3} />
        {lines.map((l, i) => {
          // a margin inside the inner rule: a line that would run into it is set a touch condensed
          const inner = width - 2 * inset - size * 0.55;
          const est = l.replace(/ /g, "").length * (size * 0.74 + 2) + (l.split(" ").length - 1) * size * 0.3;
          const fit = est > inner ? { textLength: inner, lengthAdjust: "spacingAndGlyphs" as const } : {};
          return <text key={i} y={size * 0.36 + (i - (lines.length - 1) / 2) * lead} textAnchor="middle" fontFamily={F.block} fontSize={size} fill={color} letterSpacing={2} {...fit}>{l}</text>;
        })}
      </g>
    </g>
  );
};

/** a signboard on a post */
export const Sign: React.FC<{ lines: string[]; w?: number }> = ({ lines, w = 620 }) => {
  const h = 70 + lines.length * 92;
  return (
    <g>
      <Ink d={rrect(-16, -40, 32, 460, 6)} fill={C.brown} sw={5} />
      <Ink d={rrect(-w / 2, -h - 10, w, h, 16)} fill={C.cream} sw={7} off={[10, 8]} />
      <rect x={-w / 2 + 16} y={-h + 6} width={w - 32} height={h - 32} rx={8} fill="none" stroke={C.orange} strokeWidth={6} />
      {lines.map((l, i) => (
        <text key={i} y={-h + 100 + i * 92} textAnchor="middle" fontFamily={F.title} fontSize={92} fill={C.ink} letterSpacing={2}>{l}</text>
      ))}
    </g>
  );
};

/** a double helix, `n` rungs, drawn upright; `twist` animates it */
export const Helix: React.FC<{ h?: number; twist?: number }> = ({ h = 460, twist = 0 }) => {
  const n = 9;
  const pts = (ph: number) => Array.from({ length: 40 }, (_, i) => {
    const y = (i / 39) * h;
    return `${Math.sin((y / h) * Math.PI * 2.4 + ph + twist) * 60} ${y}`;
  });
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const y = ((i + 0.5) / n) * h;
        const a = Math.sin((y / h) * Math.PI * 2.4 + twist) * 60;
        const b = Math.sin((y / h) * Math.PI * 2.4 + Math.PI + twist) * 60;
        return <Line key={i} d={`M ${a} ${y} L ${b} ${y}`} sw={6} stroke={[C.orange, C.teal, C.mustard][i % 3]} />;
      })}
      <Line d={`M ${pts(0).join(" L ")}`} sw={9} />
      <Line d={`M ${pts(Math.PI).join(" L ")}`} sw={9} />
    </g>
  );
};

/** the AI brain: a cream cloud of folds with a little lamp on top */
export const Brain: React.FC<{ s?: number; lit?: boolean; flick?: boolean }> = ({ s = 1, lit = false, flick = false }) => (
  <g transform={`scale(${s})`}>
    <Ink d="M -110 0 C -150 -10 -150 -80 -110 -90 C -120 -150 -50 -170 -20 -140 C 0 -180 80 -170 80 -120 C 140 -130 160 -50 120 -30 C 140 10 90 40 60 20 C 30 50 -40 50 -60 20 C -90 40 -130 30 -110 0 Z" fill="#F4B7B0" sw={6} off={[7, 5]} />
    <Line d="M -80 -60 q 20 -30 50 -10 q 20 15 40 -10 M -60 0 q 30 -20 60 0 q 30 20 60 -10 M 20 -120 q -10 30 20 40" sw={5} />
    <Line d="M 0 -170 L 0 -200" sw={5} />
    <Ink d={ell(0, -214, 16)} fill={lit ? C.mustard : C.cream} sw={5} off={[2, 2]} />
    {lit && <Line d={flick ? "M -42 -244 L -24 -230 M 42 -244 L 24 -230 M 0 -262 L 0 -240" : "M -34 -238 L -24 -230 M 34 -238 L 24 -230 M 0 -252 L 0 -240"} sw={5} stroke={flick ? C.orange : C.ink} />}
  </g>
);

/** a speech bubble with a tail pointing down-left; text wraps to `w` */
export const Bubble: React.FC<{ w: number; h: number; children?: React.ReactNode; fill?: string; tail?: "left" | "right" }> = ({ w, h, children, fill = C.cream, tail = "left" }) => {
  const tx = tail === "left" ? 40 : w - 40;
  const tip = tail === "left" ? -10 : w + 10;
  return (
    <g>
      <Ink d={`M 20 0 H ${w - 20} Q ${w} 0 ${w} 20 V ${h - 20} Q ${w} ${h} ${w - 20} ${h} H ${tx + 30} L ${tip} ${h + 50} L ${tx} ${h} H 20 Q 0 ${h} 0 ${h - 20} V 20 Q 0 0 20 0 Z`} fill={fill} sw={6} off={[7, 6]} />
      {children}
    </g>
  );
};

/** a round wall clock; `turns` spins the minute hand */
export const Clock: React.FC<{ turns?: number; s?: number }> = ({ turns = 0, s = 1 }) => (
  <g transform={`scale(${s})`}>
    <Ink d={ell(0, 0, 70)} fill={C.cream} sw={7} off={[6, 5]} />
    {Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return <Line key={i} d={`M ${Math.sin(a) * 52} ${-Math.cos(a) * 52} L ${Math.sin(a) * 60} ${-Math.cos(a) * 60}`} sw={5} />;
    })}
    <Line d={`M 0 0 L ${Math.sin(turns * Math.PI * 2) * 48} ${-Math.cos(turns * Math.PI * 2) * 48}`} sw={7} stroke={C.orange} />
    <Line d={`M 0 0 L ${Math.sin(turns * Math.PI / 6) * 30} ${-Math.cos(turns * Math.PI / 6) * 30}`} sw={8} />
    <circle r={7} fill={C.ink} />
  </g>
);

export const Trophy: React.FC<{ s?: number }> = ({ s = 1 }) => (
  <g transform={`scale(${s})`}>
    <Ink d="M -30 -10 L 30 -10 L 24 -40 L -24 -40 Z" fill={C.brown} sw={5} />
    <Ink d="M -12 -40 L 12 -40 L 8 -70 L -8 -70 Z" fill={C.mustard} sw={5} />
    <Line d="M -40 -150 q -36 10 -26 40 q 10 24 36 14 M 40 -150 q 36 10 26 40 q -10 24 -36 14" sw={7} />
    <Ink d="M -46 -160 L 46 -160 C 46 -100 30 -70 0 -70 C -30 -70 -46 -100 -46 -160 Z" fill={C.mustard} sw={6} off={[5, 4]} />
    <text y={-108} textAnchor="middle" fontFamily={F.title} fontSize={34} fill={C.ink}>1st</text>
  </g>
);

/** a judge's gavel, its handle along `angle` (the holding arm's angle, so it carries on the arm's line) */
export const Gavel: React.FC<{ angle?: number }> = ({ angle = -90 }) => (
  <g transform={`rotate(${angle + 90})`}>
    <Line d="M 0 6 L 0 -58" sw={10} stroke={C.brown} />
    <Ink d={rrect(-34, -84, 68, 30, 8)} fill="#7A4A26" sw={5} off={[3, 3]} />
    <Line d="M -22 -84 L -22 -54 M 22 -84 L 22 -54" sw={3} opacity={0.6} />
  </g>
);

/** a lectern with a microphone */
export const Podium: React.FC<{ label?: string }> = ({ label }) => (
  <g>
    <Ink d="M -130 0 L -100 -260 L 100 -260 L 130 0 Z" fill={C.teal} sw={6} off={[8, 6]} />
    <Ink d="M -150 -260 L 150 -260 L 140 -300 L -140 -300 Z" fill={C.tealDeep} sw={6} off={[5, 4]} />
    <Line d="M 60 -300 L 40 -380" sw={6} />
    <Ink d={ell(36, -392, 14, 20)} fill={C.ink} sw={0} off={[0, 0]} />
    <path d={ell(36, -392, 14, 20)} fill={C.ink} />
    {label && <text y={-118} textAnchor="middle" fontFamily={F.title} fontSize={44} fill={C.cream} letterSpacing={1}>{label}</text>}
  </g>
);

/** an unrolled scroll with lines of text */
export const Scroll: React.FC<{ lines: string[]; w?: number; size?: number; open?: number }> = ({ lines, w = 420, size = 44, open = 1 }) => {
  const h = (lines.length * size * 1.25 + 60) * open;
  return (
    <g>
      <Ink d={rrect(-w / 2, 0, w, Math.max(10, h), 6)} fill={C.cream} sw={6} off={[7, 5]} />
      <Ink d={rrect(-w / 2 - 20, -18, w + 40, 36, 18)} fill={C.tan} sw={6} off={[4, 3]} />
      <Ink d={rrect(-w / 2 - 20, h - 18, w + 40, 36, 18)} fill={C.tan} sw={6} off={[4, 3]} />
      {open > 0.95 && lines.map((l, i) => (
        <text key={i} y={50 + i * size * 1.25 + size * 0.4} textAnchor="middle" fontFamily={F.type} fontSize={size} fill={C.ink}>{l}</text>
      ))}
    </g>
  );
};

/** a till receipt with a torn bottom edge */
export const Receipt: React.FC<{ title: string; lines?: string[]; w?: number }> = ({ title, lines = [], w = 220 }) => {
  const h = 90 + lines.length * 34;
  const teeth = Array.from({ length: 11 }, (_, i) => `L ${(-w / 2) + ((i + 0.5) / 11) * w} ${h + 12} L ${(-w / 2) + ((i + 1) / 11) * w} ${h}`).join(" ");
  return (
    <g>
      <path d={`M ${-w / 2} 0 L ${w / 2} 0 L ${w / 2} ${h} L ${-w / 2} ${h} Z`} fill={C.paperDark} transform="translate(8 7)" />
      <path d={`M ${-w / 2} 0 L ${w / 2} 0 L ${w / 2} ${h} L ${-w / 2} ${h} Z`} fill="#FBF6EC" />
      <path d={`M ${-w / 2} ${h} ${teeth}`} fill="#FBF6EC" stroke="none" />
      <path d={`M ${-w / 2} ${h} L ${-w / 2} 0 L ${w / 2} 0 L ${w / 2} ${h} M ${-w / 2} ${h} ${teeth}`} fill="none" stroke={C.ink} strokeWidth={5} strokeLinejoin="round" />
      <text y={52} textAnchor="middle" fontFamily={F.title} fontSize={44} fill={C.ink} letterSpacing={2}>{title}</text>
      <Line d={`M ${-w / 2 + 18} 68 L ${w / 2 - 18} 68`} sw={3} dash="6 6" />
      {lines.map((l, i) => <text key={i} y={102 + i * 34} textAnchor="middle" fontFamily={F.type} fontSize={22} fill={C.ink}>{l}</text>)}
    </g>
  );
};

/** the old-fashioned pointing hand (a manicule); points right */
export const Manicule: React.FC<{ s?: number }> = ({ s = 1 }) => (
  <g transform={`scale(${s})`}>
    <Ink d="M -150 -30 L -60 -30 L -60 30 L -150 30 Z" fill={C.cream} sw={6} off={[5, 4]} />
    <Ink d="M -70 -40 C -40 -50 -10 -46 20 -34 L 120 -34 C 140 -34 140 -10 120 -10 L 40 -10 C 50 0 50 14 40 20 C 50 26 50 40 36 44 C 44 52 40 64 26 66 L -40 66 C -60 66 -70 50 -70 30 Z" fill={C.cream} sw={6} off={[6, 5]} />
    <Line d="M 40 -10 L 10 -10 M 40 20 L 14 20 M 36 44 L 14 44" sw={5} />
    <Ink d="M -160 -40 L -140 -40 L -140 40 L -160 40 Z" fill={C.orange} sw={5} off={[3, 3]} />
  </g>
);

/** a hand-drawn tick mark (no glyphs, no emoji) */
export const Tick: React.FC<{ s?: number; color?: string }> = ({ s = 1, color = C.teal }) => (
  <g transform={`scale(${s})`}>
    <path d="M -22 2 L -6 18 L 26 -20" fill="none" stroke={color} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
  </g>
);

/** radiating rays behind a title, alternating two paper tones */
export const Sunburst: React.FC<{ cx: number; cy: number; r?: number; n?: number; color?: string; spin?: number; opacity?: number }> = ({ cx, cy, r = 1600, n = 24, color = C.paperLight, spin = 0, opacity = 0.7 }) => (
  <g transform={`translate(${cx} ${cy}) rotate(${spin})`} opacity={opacity}>
    {Array.from({ length: n }, (_, i) => {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 0.5) / n) * Math.PI * 2;
      return <path key={i} d={`M 0 0 L ${Math.cos(a0) * r} ${Math.sin(a0) * r} L ${Math.cos(a1) * r} ${Math.sin(a1) * r} Z`} fill={color} />;
    })}
  </g>
);

/** a wavy ribbon banner (the reference logo's ribbon), `text` along it */
export const Ribbon: React.FC<{ w?: number; text?: string; fill?: string; size?: number; wave?: number; at?: number[] }> = ({ w = 900, text, fill = C.orange, size = 56, wave = 0, at = [50] }) => {
  const pid = `ribbonPath${w}`;
  const h = size * 1.35;
  const k = 26 + wave * 6;
  const top = `M ${-w / 2} 0 C ${-w / 4} ${-k} ${w / 4} ${k} ${w / 2} 0`;
  const bot = `L ${w / 2} ${h} C ${w / 4} ${h + k} ${-w / 4} ${h - k} ${-w / 2} ${h} Z`;
  return (
    <g>
      <Ink d={`M ${-w / 2 - 70} ${20} L ${-w / 2 + 10} ${20} L ${-w / 2 + 10} ${h + 20} L ${-w / 2 - 70} ${h + 20} L ${-w / 2 - 40} ${h / 2 + 20} Z`} fill={C.orangeDeep} sw={5} />
      <Ink d={`M ${w / 2 + 70} ${20} L ${w / 2 - 10} ${20} L ${w / 2 - 10} ${h + 20} L ${w / 2 + 70} ${h + 20} L ${w / 2 + 40} ${h / 2 + 20} Z`} fill={C.orangeDeep} sw={5} />
      <Ink d={`${top} ${bot}`} fill={fill} sw={6} off={[6, 5]} />
      {text && (
        <>
          <defs><path id={pid} d={`M ${-w / 2 + 30} ${h * 0.68} C ${-w / 4} ${h * 0.68 - k} ${w / 4} ${h * 0.68 + k} ${w / 2 - 30} ${h * 0.68}`} /></defs>
          {/* `text` split at "|" sits at the offsets in `at` (percent along the ribbon), so a mark can stand in the middle */}
          {text.split("|").map((part, i) => (
            <text key={i} fontFamily={F.title} fontSize={size} fill={C.cream} letterSpacing={6}>
              <textPath href={`#${pid}`} startOffset={`${at[i] ?? 50}%`} textAnchor="middle">{part.trim()}</textPath>
            </text>
          ))}
        </>
      )}
    </g>
  );
};

/** the project's mark: a teal roundel, its name on two lines (MARK in script.ts), an orange antenna ball like the agents' (it whips after the mark lands) */
export const Mark: React.FC<{ s?: number; hits?: number[] }> = ({ s = 1, hits = [] }) => {
  const t = useTwos();
  // the last thing that landed: its own arrival, or a word slammed on beside it
  const last = [React.useContext(Jolt), ...hits].filter((h) => h <= t).reduce((a, b) => Math.max(a, b), -1e9);
  const sway = whip(t - last) + 3 * Math.sin(t / 9);
  return (
  <g transform={`scale(${s})`}>
    <g transform={`rotate(${sway * 0.8} 0 -170)`}>
      <Line d="M 0 -170 Q -6 -210 20 -238" sw={9} />
      <Ink d={ell(24, -248, 24)} fill={C.orange} sw={7} off={[5, 4]} />
    </g>
    <Ink d={ell(0, 0, 175)} fill={C.teal} sw={9} off={[10, 8]} />
    <circle r={148} fill="none" stroke={C.cream} strokeWidth={6} />
    {/* the top line sits inside the cream ring (5 letters at 92 ran onto it): longer words get smaller */}
    <text y={-12} textAnchor="middle" fontFamily={F.block} fontSize={Math.min(80, 400 / Math.max(1, MARK[0].length))} fill={C.cream} style={{ paintOrder: "stroke" }} stroke={C.ink} strokeWidth={6}>{MARK[0]}</text>
    <text y={92} textAnchor="middle" fontFamily={F.block} fontSize={Math.min(104, 420 / Math.max(1, MARK[1].length))} fill={C.orange} style={{ paintOrder: "stroke" }} stroke={C.ink} strokeWidth={6}>{MARK[1]}</text>
  </g>
  );
};

/** confetti in the palette; `t` frames since it burst */
export const Confetti: React.FC<{ t: number; n?: number; spread?: number; seed?: number }> = ({ t, n = 40, spread = 500, seed = 1 }) => (
  <g>
    {Array.from({ length: n }, (_, i) => {
      const a = rand(seed * 31 + i) * Math.PI * 2;
      const v = 0.4 + rand(seed * 7 + i * 3);
      const x = Math.cos(a) * spread * v * Math.min(1, t / 14);
      const y = Math.sin(a) * spread * 0.6 * v * Math.min(1, t / 14) + t * t * 0.18;
      const col = [C.orange, C.teal, C.mustard, C.cream, C.mint][i % 5];
      return <rect key={i} x={x} y={y} width={16} height={9} fill={col} stroke={C.ink} strokeWidth={2} transform={`rotate(${(i * 47 + t * 20) % 360} ${x + 8} ${y + 4})`} />;
    })}
  </g>
);

/** a little armchair, for the lazy twin */
export const Armchair: React.FC = () => (
  <g>
    <Ink d={rrect(-150, -260, 300, 210, 40)} fill={C.mint} sw={6} off={[8, 6]} />
    <Ink d={rrect(-190, -170, 70, 170, 26)} fill={C.mint} sw={6} off={[6, 5]} />
    <Ink d={rrect(120, -170, 70, 170, 26)} fill={C.mint} sw={6} off={[6, 5]} />
    <Ink d={rrect(-130, -100, 260, 80, 20)} fill="#7FC092" sw={6} off={[5, 4]} />
    <Line d="M -150 0 L -150 30 M 150 0 L 150 30" sw={10} />
  </g>
);

/** a newspaper held open */
export const Paperback: React.FC<{ headline?: string }> = ({ headline = "HBAR!" }) => (
  <g>
    <Ink d={poly([[-90, -70], [90, -80], [96, 60], [-84, 70]])} fill="#F3EEDD" sw={5} off={[5, 4]} />
    <text x={4} y={-34} textAnchor="middle" fontFamily={F.title} fontSize={40} fill={C.ink} transform="rotate(-3)">{headline}</text>
    <Line d="M -66 -10 L 70 -14 M -66 12 L 70 8 M -64 34 L 20 32" sw={4} opacity={0.6} />
  </g>
);

/** a dollar bill with wings, flying off */
export const FlyingBill: React.FC<{ flap: number }> = ({ flap }) => (
  <g>
    <Ink d={`M -40 -10 Q -100 ${-60 - flap * 30} -150 ${-20 - flap * 20} Q -100 ${-10 - flap * 10} -40 0 Z`} fill={C.cream} sw={5} />
    <Ink d={`M 40 -10 Q 100 ${-60 - flap * 30} 150 ${-20 - flap * 20} Q 100 ${-10 - flap * 10} 40 0 Z`} fill={C.cream} sw={5} />
    <Ink d={rrect(-70, -30, 140, 66, 8)} fill="#9FCB8E" sw={5} />
    <text y={16} textAnchor="middle" fontFamily={F.block} fontSize={36} fill={C.ink}>$</text>
  </g>
);

/** a bindle on a stick, for the agent who makes room */
export const Bindle: React.FC = () => (
  <g>
    <Line d="M 0 0 L 90 -110" sw={7} stroke={C.brown} />
    <Ink d={ell(100, -120, 34, 28)} fill={C.red} sw={5} />
    <circle cx={90} cy={-126} r={4} fill={C.cream} />
    <circle cx={110} cy={-112} r={4} fill={C.cream} />
  </g>
);

/** the 1859 first edition: green cloth, gilt title */
export const Origin: React.FC<{ s?: number }> = ({ s = 1 }) => (
  <g transform={`scale(${s})`}>
    <Ink d={rrect(-90, -130, 180, 250, 8)} fill="#2E6B45" sw={6} off={[8, 6]} />
    <Line d="M -76 -130 L -76 120" sw={4} opacity={0.5} />
    <rect x={-62} y={-104} width={136} height={110} fill="none" stroke={C.mustard} strokeWidth={3} />
    {["ON THE", "ORIGIN", "OF", "SPECIES"].map((w, i) => (
      <text key={w} x={6} y={-76 + i * 26} textAnchor="middle" fontFamily={F.title} fontSize={i === 1 || i === 3 ? 30 : 20} fill={C.mustard}>{w}</text>
    ))}
    <text x={6} y={60} textAnchor="middle" fontFamily={F.type} fontSize={18} fill={C.mustard}>DARWIN</text>
    <text x={6} y={96} textAnchor="middle" fontFamily={F.type} fontSize={18} fill={C.mustard}>1859</text>
  </g>
);

/** Darwin's 1837 notebook sketch of a tree of life, with its "I think" */
export const ThinkTree: React.FC<{ color?: string; opacity?: number }> = ({ color = C.cream, opacity = 0.35 }) => (
  <g opacity={opacity} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round">
    <text x={-50} y={-30} fontFamily={F.type} fontSize={44} fill={color} stroke="none" letterSpacing={2}>I think</text>
    <path d="M 0 0 L 0 60 M 0 60 L -20 110 L -60 140 M -20 110 L 0 170 L -30 230 M 0 170 L 40 210 L 70 260 M 40 210 L 90 200 M 0 60 L 50 90 L 110 100 L 170 80 M 110 100 L 150 150 L 200 170 M 150 150 L 170 220 M 50 90 L 60 140 L 30 160" />
    <text x={-78} y={150} fontFamily={F.type} fontSize={28} fill={color} stroke="none">A</text>
    <text x={180} y={70} fontFamily={F.type} fontSize={28} fill={color} stroke="none">B</text>
    <text x={210} y={190} fontFamily={F.type} fontSize={28} fill={color} stroke="none">C</text>
    <text x={70} y={290} fontFamily={F.type} fontSize={28} fill={color} stroke="none">D</text>
  </g>
);

/**
 * The set: the reference stages its people in a room (a wall, a skirting board, a floor in a
 * darker paper), never on a bare page. `floor` is the y of the skirting; the floor runs off the
 * frame's edges so a camera push or a shake never shows its end. `rail` adds a chair rail.
 */
export const Room: React.FC<{ floor: number; rail?: number; fill?: string; vp?: number; outdoor?: boolean }> = ({ floor, rail, fill = C.paperDark, vp = 960, outdoor = false }) => outdoor ? (
  <g>
    {/* out of doors: the ground in the darker paper, a horizon line, a few tufts */}
    <rect x={-300} y={floor} width={2520} height={1500 - floor} fill={fill} opacity={0.82} />
    <Line d={`M -300 ${floor} L 2220 ${floor}`} sw={5} />
    {[120, 700, 1340, 1620].map((x, i) => (
      <Line key={x} d={`M ${x} ${floor + 70 + i * 22} l -10 -26 M ${x + 10} ${floor + 70 + i * 22} l 2 -32 M ${x + 20} ${floor + 70 + i * 22} l 12 -24`} sw={4} opacity={0.6} />
    ))}
  </g>
) : (
  <g>
    {rail !== undefined && (
      <g>
        {/* the wainscot: below the rail the wall is a shade darker, as in the reference's offices */}
        <rect x={-300} y={rail + 12} width={2520} height={floor - 18 - rail - 12} fill={C.paperDark} opacity={0.32} />
        {/* the wainscot's paint goes on in long dry-brush strokes, as the reference's lower walls do */}
        <defs>
          <filter id={`streak${rail}`} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.0016 0.07" numOctaves="3" seed={rail % 23} />
            <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3 0 0 0 -1.45" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
        </defs>
        <rect x={-300} y={rail + 12} width={2520} height={floor - 18 - rail - 12} fill={C.paperDark} filter={`url(#streak${rail})`} opacity={0.1} />
        <rect x={-300} y={rail} width={2520} height={12} fill={C.paperLight} opacity={0.75} />
        <Line d={`M -300 ${rail} L 2220 ${rail}`} sw={4} opacity={0.55} />
        <Line d={`M -300 ${rail + 12} L 2220 ${rail + 12}`} sw={3} opacity={0.4} />
      </g>
    )}
    <rect x={-300} y={floor} width={2520} height={1500 - floor} fill={fill} opacity={0.82} />
    {/* dry-brushed: light flecks sponged over the floor paint, as the reference's floors are */}
    <defs>
      <filter id={`fleck${floor}`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.13 0.085" numOctaves="2" seed={floor % 17} />
        <feColorMatrix type="matrix" values="0 0 0 0 0.86  0 0 0 0 0.86  0 0 0 0 0.66  9 0 0 0 -4.95" />
      </filter>
    </defs>
    <rect x={-300} y={floor + 6} width={2520} height={1500 - floor} fill={C.paperLight} filter={`url(#fleck${floor})`} opacity={0.42} />
    {/* floorboards running away from us, to a point high on the wall */}
    {Array.from({ length: 15 }, (_, i) => {
      const xb = -1100 + i * 300;
      const k = (1400 - floor) / (1400 - floor + 900);
      return <Line key={i} d={`M ${vp + (xb - vp) * (1 - k)} ${floor + 18} L ${xb} 1400`} sw={3} opacity={0.16} />;
    })}
    <rect x={-300} y={floor - 18} width={2520} height={18} fill={C.tealDeep} />
    <Line d={`M -300 ${floor - 18} L 2220 ${floor - 18}`} sw={4} />
    <Line d={`M -300 ${floor} L 2220 ${floor}`} sw={5} />
  </g>
);

/** a snake plant in a tapered pot on three splayed legs: the mid-century office's one living thing */
export const Plant: React.FC<{ s?: number }> = ({ s = 1 }) => {
  // tall pointed leaves: [base x, tip x, tip y, half width, fill]
  const leaves: [number, number, number, number, string][] = [
    [-30, -96, -330, 20, C.swapper], [34, 104, -350, 20, C.swapper], [-8, -34, -420, 22, C.mint],
    [14, 40, -400, 21, C.swapper], [0, 4, -470, 23, C.mint], [-40, -128, -250, 17, C.mint], [44, 130, -262, 17, C.mint],
  ];
  return (
    <g transform={`scale(${s})`}>
      <Line d="M -40 -40 L -62 0 M 40 -40 L 62 0 M 0 -40 L 0 0" sw={6} />
      {leaves.map(([bx, tx, ty, w, f], i) => (
        <g key={i}>
          <Ink d={`M ${bx - w} -150 Q ${(bx + tx) / 2 - w} ${(ty - 150) / 2} ${tx} ${ty} Q ${(bx + tx) / 2 + w} ${(ty - 150) / 2} ${bx + w} -150 Z`} fill={f} sw={5} off={[4, 3]} />
          <Line d={`M ${bx} -160 Q ${(bx + tx) / 2} ${(ty - 150) / 2} ${tx} ${ty + 30}`} sw={2.5} opacity={0.45} />
        </g>
      ))}
      <Ink d="M -74 -160 L 74 -160 L 50 -36 L -50 -36 Z" fill={C.orange} sw={6} off={[6, 5]} />
      <Line d="M -66 -124 L 66 -124" sw={4} opacity={0.6} />
    </g>
  );
};

/** a framed picture on the wall: a mat and a simple drawing inside */
export const Frame: React.FC<{ w: number; h: number; children?: React.ReactNode }> = ({ w, h, children }) => (
  <g>
    <Line d={`M ${-w * 0.3} ${-h / 2} L 0 ${-h / 2 - 50} L ${w * 0.3} ${-h / 2}`} sw={3} opacity={0.6} />
    <Ink d={rrect(-w / 2, -h / 2, w, h, 4)} fill={C.brown} sw={5} off={[6, 5]} />
    <Ink d={rrect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28, 2)} fill={C.cream} sw={3} off={[0, 0]} />
    {children}
  </g>
);

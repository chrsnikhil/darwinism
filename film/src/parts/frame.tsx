import React from "react";
import { AbsoluteFill, getStaticFiles, OffthreadVideo, staticFile } from "remotion";
import { C, F } from "../style";
import { EDGE, ell, Ink, Line, rrect, SG, Sheet, Slam } from "../lib/ink";
import { Paper } from "../lib/paper";
import { rand, slam, useTwos } from "../lib/twos";
import { drawing, Jolt, keyed, shake } from "../lib/motion";
import { NAME } from "../script";
import type { Live } from "../script";
import { Bot } from "./cast";
import { Manicule, Stamp, Tick } from "./props";

/* ------------------------------------------------------------------ the live footage */

/** the clip for a slot if Chris has dropped it into public/live/, else null */
export function liveSrc(id: string) {
  const names = new Set(getStaticFiles().map((f) => f.name.replace(/\\/g, "/")));
  for (const ext of ["mp4", "mov", "webm", "m4v"]) {
    if (names.has(`live/${id}.${ext}`)) return staticFile(`live/${id}.${ext}`);
  }
  return null;
}

/**
 * One gap in the film for a real recording. With public/live/<id>.mp4 present it plays that clip
 * (muted, ungraded: transaction proofs and small app text must stay readable); without it, a 1960s
 * test card says exactly what goes here.
 */
export const LiveSlot: React.FC<{ live: Live; w: number; h: number; radius?: number }> = ({ live, w, h, radius = 0 }) => {
  const src = liveSrc(live.id);
  return (
    <div style={{ position: "absolute", inset: 0, width: w, height: h, borderRadius: radius, overflow: "hidden", background: "#10302C" }}>
      {src ? (
        <OffthreadVideo src={src} muted trimBefore={Math.round((live.trim ?? 0) * 24)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      ) : (
        <TestCard live={live} w={w} h={h} />
      )}
      {/* the glass: dark corners like a picture tube, and no sheen over a real recording */}
      <div style={{ position: "absolute", inset: 0, borderRadius: radius, boxShadow: src ? "inset 0 0 24px rgba(0,20,18,0.3)" : "inset 0 0 60px rgba(0,20,18,0.55)", background: src ? "none" : "linear-gradient(125deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0) 38%)" }} />
    </div>
  );
};

const BARS = [C.cream, C.mustard, C.mint, C.teal, C.orange, C.red, C.watcher];

/** the placeholder: colour bars in the palette, a target, and the slot's instructions */
export const TestCard: React.FC<{ live: Live; w: number; h: number }> = ({ live, w, h }) => {
  const t = useTwos();
  const roll = ((t * 3) % (h + 80)) - 40;
  const k = w / 800;
  return (
    <div style={{ position: "absolute", inset: 0, background: C.tealDeep }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: h * 0.2, display: "flex" }}>
        {BARS.map((b) => <div key={b} style={{ flex: 1, background: b, opacity: 0.85 }} />)}
      </div>
      <svg width={w} height={h} style={{ position: "absolute", inset: 0 }}>
        <circle cx={w / 2} cy={h * 0.56} r={h * 0.27} fill="none" stroke={C.cream} strokeWidth={3} opacity={0.35} />
        <line x1={w / 2} y1={h * 0.22} x2={w / 2} y2={h * 0.9} stroke={C.cream} strokeWidth={2} opacity={0.25} />
        <line x1={w * 0.1} y1={h * 0.56} x2={w * 0.9} y2={h * 0.56} stroke={C.cream} strokeWidth={2} opacity={0.25} />
      </svg>
      <div style={{ position: "absolute", left: 0, right: 0, top: h * 0.27, textAlign: "center", fontFamily: F.type, fontSize: 22 * k, letterSpacing: 6, color: C.cream, opacity: 0.8 }}>PLEASE STAND BY</div>
      <div style={{ position: "absolute", left: 0, right: 0, top: h * 0.35, textAlign: "center", fontFamily: F.block, fontSize: 92 * k, color: C.cream, textShadow: `4px 4px 0 ${C.orange}` }}>INSERT {live.id}</div>
      <div style={{ position: "absolute", left: w * 0.08, right: w * 0.08, top: h * 0.6, textAlign: "center", fontFamily: F.type, fontSize: 25 * k, lineHeight: 1.3, color: C.cream }}>{live.what}</div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: h * 0.06, textAlign: "center", fontFamily: F.type, fontSize: 18 * k, letterSpacing: 2, color: C.mustard }}>
        LANDSCAPE · {live.secs.toFixed(1)} S · public/live/{live.id}.mp4
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: roll, height: 40, background: "rgba(255,255,255,0.05)" }} />
    </div>
  );
};

/**
 * A picture tube warming up, drawing by drawing from `on`: a bright line across a dark screen,
 * the line opening to the full picture, a flash of over-bright, then the picture as it is.
 */
const TUBE = [
  { open: 0, line: 0.4, glow: 1 },
  { open: 0, line: 1, glow: 1 },
  { open: 0.16, line: 0, glow: 1.6 },
  { open: 0.62, line: 0, glow: 1.35 },
  { open: 1, line: 0, glow: 1.12 },
];

/** a 1960s television cabinet with the live slot as its picture; `on` = the frame it is switched on */
export const TV: React.FC<{ live: Live; x: number; y: number; sw?: number; on?: number }> = ({ live, x, y, sw = 800, on }) => {
  const t = useTwos();
  const d = on === undefined ? TUBE.length : drawing(t, on);
  const tube = d < 0 ? { open: 0, line: 0, glow: 1 } : TUBE[d] ?? null;
  const sh = Math.round((sw * 9) / 16);
  const cw = sw + 26 + 110;
  const ch = sh + 52;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: cw, height: ch + 50 }}>
      <Sheet w={cw + 20} h={ch + 60} id={`tv-${live.id}`} boil={2}>
        <Line d={`M ${cw * 0.72} 0 L ${cw * 0.64} -56 M ${cw * 0.72} 0 L ${cw * 0.84} -62`} sw={6} />
        <Line d={`M 70 ${ch} L 50 ${ch + 40} M ${cw - 70} ${ch} L ${cw - 50} ${ch + 40}`} sw={10} />
        <Ink d={rrect(0, 0, cw, ch, 30)} fill={C.tan} sw={7} off={[12, 10]} />
        {/* the cabinet is wood: a few long grain lines down the control panel, behind the knobs */}
        {[cw - 104, cw - 90, cw - 66, cw - 40, cw - 22].map((gx, i) => (
          <path key={gx} d={`M ${gx} 34 q ${i % 2 ? 7 : -6} ${ch * 0.25} ${i % 2 ? -2 : 3} ${ch * 0.45} t ${i % 2 ? 4 : -3} ${ch * 0.45}`} fill="none" stroke={C.brown} strokeWidth={2} opacity={0.22} strokeLinecap="round" />
        ))}
        <Ink d={rrect(10, 12, sw + 32, sh + 28, 34)} fill={C.cream} sw={5} off={[0, 0]} />
        <Ink d={ell(cw - 56, 90, 26)} fill={C.cream} sw={6} off={[4, 3]} />
        {/* the power knob clicks over as the set is switched on (it points off until then) */}
        <g transform={`rotate(${on !== undefined && d < 1 ? -75 : 0} ${cw - 56} 90)`}><Line d={`M ${cw - 56} 90 L ${cw - 44} 72`} sw={6} /></g>
        <Ink d={ell(cw - 56, 170, 26)} fill={C.cream} sw={6} off={[4, 3]} />
        <Line d={`M ${cw - 56} 170 L ${cw - 72} 156`} sw={6} />
        {Array.from({ length: 6 }, (_, i) => <Line key={i} d={`M ${cw - 84} ${240 + i * 22} L ${cw - 28} ${240 + i * 22}`} sw={5} />)}
        <path d={ell(cw * 0.72, -2, 16, 9)} fill={C.ink} />
      </Sheet>
      <div style={{ position: "absolute", left: 26, top: 26, width: sw, height: sh, borderRadius: 26, overflow: "hidden", border: "5px solid #10302C", background: tube ? "#10302C" : undefined }}>
        {tube ? (
          <>
            {tube.open > 0 && (
              <div style={{ position: "absolute", inset: 0, clipPath: `inset(${((1 - tube.open) * 50).toFixed(1)}% 0)`, filter: `brightness(${tube.glow})` }}>
                <LiveSlot live={live} w={sw} h={sh} radius={22} />
              </div>
            )}
            {tube.line > 0 && (
              <div style={{ position: "absolute", left: `${(1 - tube.line) * 50}%`, width: `${tube.line * 100}%`, top: sh / 2 - 4, height: 8, borderRadius: 4, background: C.cream, boxShadow: "0 0 22px 8px rgba(248,227,210,0.55)" }} />
            )}
          </>
        ) : (
          <LiveSlot live={live} w={sw} h={sh} radius={22} />
        )}
      </div>
      {/* the screen's ink surround, drawn over the picture's edge and boiling like the cabinet (the picture itself stays still) */}
      <div style={{ position: "absolute", left: 26, top: 26, width: sw + 10, height: sh + 10, borderRadius: 26, border: `5px solid ${C.ink}`, boxSizing: "border-box", filter: EDGE, pointerEvents: "none" }} />
    </div>
  );
};

/* ------------------------------------------------------------------ type on the page */

/** the small section label, top left, as in the reference demo */
export const Label: React.FC<{ text: string; color?: string }> = ({ text, color = C.ink }) => (
  <div style={{ position: "absolute", left: 70, top: 46, display: "flex", alignItems: "center", gap: 16, fontFamily: F.type, fontSize: 30, letterSpacing: 4, color }}>
    <div style={{ width: 18, height: 18, background: C.orange, border: `3px solid ${C.ink}` }} />
    {text}
  </div>
);

/** the narrator's line, bottom centre */
export const Caption: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ position: "absolute", left: 0, right: 0, bottom: 44, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
    <div style={{ maxWidth: 1500, padding: "8px 26px 10px", background: "rgba(248,227,210,0.88)", border: `3px solid ${C.ink}`, borderRadius: 10, fontFamily: F.body, fontWeight: 600, fontSize: 44, lineHeight: 1.15, color: C.ink, textAlign: "center", boxShadow: `5px 5px 0 ${C.tealDeep}` }}>
      <span style={{ color: C.orangeDeep, fontWeight: 700 }}>Narrator: </span>
      {text}
    </div>
  </div>
);

/** the plaque under a live panel: what we are looking at */
export const Plaque: React.FC<{ text: string; x: number; y: number; w: number }> = ({ text, x, y, w }) => (
  <div style={{ position: "absolute", left: x, top: y, width: w, padding: "19px 24px 13px 40px", fontFamily: F.type, fontSize: 26, letterSpacing: 2.5, color: C.cream, textTransform: "uppercase" }}>
    {/* the plate itself, printed (its edges boil); the lettering sits on it, crisp */}
    <div style={{ position: "absolute", inset: 0, background: C.tealDeep, border: `4px solid ${C.ink}`, borderLeftWidth: 14, borderLeftColor: C.orange, boxShadow: `6px 6px 0 ${C.ink}`, filter: EDGE }} />
    <div style={{ position: "relative" }}>{text}</div>
  </div>
);

/* ------------------------------------------------------------------ the layouts */

/** the drawn half of a split: a cream card in the handbook, `children` drawn in an 840 x 680 box */
export const HandbookCard: React.FC<{ children: React.ReactNode; x?: number; y?: number; title?: string; scale?: number }> = ({ children, x = 64, y = 152, title = "THE HANDBOOK'S VERSION", scale = 1 }) => (
  <>
    {/* the heading sits on the section label's left margin (x 70); the card's frame hangs just outside it */}
    <div style={{ position: "absolute", left: x + 14, top: y - 44, fontFamily: F.type, fontSize: 26, letterSpacing: 4, color: C.ink }}>{title}</div>
    {/* the card, printed (its edges boil like the drawings); the drawing sits inside it, unfiltered */}
    <div style={{ position: "absolute", left: x, top: y, width: 840 * scale + 12, height: 680 * scale + 12, background: C.cream, border: `6px solid ${C.ink}`, borderRadius: 14, boxShadow: `12px 10px 0 ${C.tealDeep}`, boxSizing: "border-box", filter: EDGE }} />
    <div style={{ position: "absolute", left: x + 6, top: y + 6, width: 840 * scale, height: 680 * scale, borderRadius: 9, overflow: "hidden" }}>
      {/* the drawing is made in an 840 x 680 box and scaled to the card, so a smaller card changes nothing inside it */}
      <div style={{ position: "absolute", left: 0, top: 0, width: 840, height: 680, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(0deg, rgba(14,148,139,0.07) 0 2px, transparent 2px 34px)" }} />
        {children}
      </div>
    </div>
  </>
);

/**
 * The split's proportions: the TV's picture is the hero (988 px wide, about 60% more picture than
 * an even split), the handbook card is drawn at 78% beside it, centred on the screen.
 */
const SPLIT = { card: 0.78, cardX: 56, cardY: 189, tvX: 755, tvY: 150, sw: 988, plaqueY: 812 };

/**
 * The reference demo's split screen, in the training-film look: the handbook's drawing on the
 * left, the real thing on a TV on the right, a plaque under it naming what we are looking at.
 */
export const Split: React.FC<{ live: Live; plaque: string; label: string; children: React.ReactNode; liveTitle?: string; powerOn?: boolean; hits?: number[]; fig?: string }> = ({
  live, plaque, label, children, liveTitle = "LIVE ON THE DESK", powerOn = false, hits = [], fig,
}) => {
  const t = useTwos();
  const blink = Math.floor(t / 12) % 2 === 0;
  // a hit on the card jolts the card alone; the television stays where it is
  const [sx, sy] = shake(t, hits, 10);
  return (
    <Paper>
      <Label text={label} />
      <div style={{ position: "absolute", inset: 0, transform: `translate(${sx}px, ${sy}px)` }}>
        <HandbookCard x={SPLIT.cardX} y={SPLIT.cardY} scale={SPLIT.card}>{children}</HandbookCard>
        {/* the figure's caption, as the handbook prints it under each drawing; it balances the TV's plaque */}
        {fig && (
          <div style={{ position: "absolute", left: SPLIT.cardX + 14, top: SPLIT.cardY + 680 * SPLIT.card + 32, width: 840 * SPLIT.card - 10, display: "flex", gap: 16, alignItems: "center", fontFamily: F.type, fontSize: 29, letterSpacing: 2.5, color: C.ink }}>
            <span style={{ position: "relative", padding: "5px 10px 1px 12px", color: C.cream, whiteSpace: "nowrap", fontSize: 26 }}>
              <span style={{ position: "absolute", inset: 0, background: C.orangeDeep, border: `3px solid ${C.ink}`, boxShadow: `3px 3px 0 ${C.ink}`, filter: EDGE }} />
              <span style={{ position: "relative" }}>{fig.split("|")[0]}</span>
            </span>
            <span>{fig.split("|")[1]}</span>
          </div>
        )}
      </div>
      <div style={{ position: "absolute", left: SPLIT.tvX + 8, top: SPLIT.tvY - 48, display: "flex", alignItems: "center", gap: 12, fontFamily: F.type, fontSize: 26, letterSpacing: 4, color: C.ink }}>
        <div style={{ width: 16, height: 16, borderRadius: 8, background: C.red, opacity: blink ? 1 : 0.35, border: `2px solid ${C.ink}` }} />
        {liveTitle}
      </div>
      <TV live={live} x={SPLIT.tvX} y={SPLIT.tvY} sw={SPLIT.sw} on={powerOn ? 0 : undefined} />
      <Plaque text={plaque} x={SPLIT.tvX} y={SPLIT.plaqueY} w={1000} />
    </Paper>
  );
};

/** a recording on its own, full frame on a cream mat */
export const LiveFull: React.FC<{ live: Live; label: string; plaque?: string; hits?: number[] }> = ({ live, label, plaque, hits = [] }) => {
  const [sx, sy] = shake(useTwos(), hits, 9);
  return (
  <Paper>
    <Label text={label} />
    <div style={{ position: "absolute", left: 238, top: 108, width: 1456, height: 824, transform: `translate(${sx}px, ${sy}px)` }}>
      <div style={{ position: "absolute", inset: 0, background: C.cream, border: `6px solid ${C.ink}`, borderRadius: 16, boxShadow: `14px 12px 0 ${C.tealDeep}`, filter: EDGE }} />
      <div style={{ position: "absolute", left: 24, top: 24, width: 1396, height: 764, overflow: "hidden", borderRadius: 8, border: "4px solid #10302C" }}>
        <LiveSlot live={live} w={1388} h={756} />
      </div>
      <div style={{ position: "absolute", left: 24, top: 24, width: 1404, height: 772, borderRadius: 8, border: `4px solid ${C.ink}`, boxSizing: "border-box", filter: EDGE }} />
    </div>
    {plaque && <Plaque text={plaque} x={300} y={862} w={900} />}
  </Paper>
  );
};

/**
 * Evidence: an explorer page pinned into the handbook as an exhibit, with the points to notice
 * ticked off down the side as the narrator reaches them (`points[i].at` in frames).
 */
/** an exhibit page dropped onto the handbook, drawing by drawing: lifted and tilted, flat, settled */
const PAGE = [
  { s: 1.1, r: -3.6, y: -40, sh: 2 },
  { s: 1.035, r: -2.2, y: -12, sh: 1.4 },
  { s: 0.985, r: 0.2, y: 4, sh: 0.6 },
  { s: 1.006, r: -1.2, y: 0, sh: 1 },
];

export const Proof: React.FC<{ live: Live; label: string; exhibit: string; points: { text: string; at: number }[] }> = ({ live, label, exhibit, points }) => {
  const t = useTwos();
  const pg = PAGE[drawing(t, 0)] ?? { s: 1, r: -0.8, y: 0, sh: 1 };
  const tag = slam(t, 7);
  const jab = [0, 0, 0, 0, 0, -16, -9, -3][Math.floor(t / 2) % 8];
  return (
    <Paper>
      <Label text={label} />
      <div style={{ position: "absolute", left: 70, top: 150, width: 1232, height: 712, transform: `translateY(${pg.y}px) rotate(${pg.r}deg) scale(${pg.s})` }}>
        <div style={{ position: "absolute", inset: 0, background: "#FBF6EC", border: `6px solid ${C.ink}`, boxShadow: `${14 * pg.sh}px ${12 * pg.sh}px 0 ${C.tealDeep}`, filter: EDGE }} />
        <div style={{ position: "absolute", left: 28, top: 28, width: 1164, height: 655, overflow: "hidden", border: "4px solid #10302C" }}>
          <LiveSlot live={live} w={1164} h={655} />
        </div>
        <div style={{ position: "absolute", left: 28, top: 28, width: 1172, height: 663, border: `4px solid ${C.ink}`, boxSizing: "border-box", filter: EDGE }} />
        {tag.on && (
          <div style={{ position: "absolute", left: -12, top: -28, padding: "11px 23px", fontFamily: F.title, fontSize: 44, letterSpacing: 3, color: C.cream, transform: `rotate(${-4 + tag.rot}deg) scale(${tag.scale})` }}>
            <div style={{ position: "absolute", inset: 0, background: C.orange, border: `5px solid ${C.ink}`, boxShadow: `5px 5px 0 ${C.ink}`, filter: EDGE }} />
            <div style={{ position: "relative" }}>{exhibit}</div>
          </div>
        )}
      </div>
      <div style={{ position: "absolute", left: 1340, top: 170, width: 480 }}>
        <div style={{ fontFamily: F.type, fontSize: 28, letterSpacing: 4, color: C.ink, marginBottom: 22 }}>NOTE THAT:</div>
        {points.map((p, i) => t >= p.at && (
          <div key={i} style={{ position: "relative", display: "flex", alignItems: "flex-start", gap: 16, marginBottom: 26, transform: `scale(${slam(t, p.at).scale})`, transformOrigin: "left center" }}>
            <svg width={56} height={56} style={{ flex: "none" }}><g transform="translate(28 25)"><Ink d={ell(0, 0, 24)} fill={C.cream} sw={4} off={[3, 3]} /><Tick s={0.85} /></g></svg>
            <div style={{ fontFamily: F.title, fontSize: 48, lineHeight: 1.02, color: C.ink, letterSpacing: 1 }}>{p.text}</div>
          </div>
        ))}
      </div>
      {/* the exhibit's sign-off: once the last point is ticked, the clerk stamps it */}
      {points.length > 0 && (
        <Sheet w={1920} h={1080} id="proof-stamp" boil={2}>
          <SG at={points[points.length - 1].at + 18} x={1630} y={630}><Stamp text="ON THE RECORD" size={44} rot={-8} color={C.tealDeep} /></SG>
        </Sheet>
      )}
      {points.length > 0 && t >= points[0].at && (
        <svg width={300} height={160} style={{ position: "absolute", left: 1150 + jab, top: 760, overflow: "visible" }}>
          <g transform="translate(150 80) scale(-0.8 0.8) rotate(20)"><Manicule /></g>
        </svg>
      )}
    </Paper>
  );
};

const ORD = ["ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE"];

/**
 * The cartoon's sign-off: an iris closing on (cx, cy) from frame `at`, a new ring every drawing,
 * shut by `at + len`. The outside is the dark of the picture tube, not black.
 */
export const Iris: React.FC<{ at: number; len: number; cx: number; cy: number }> = ({ at, len, cx, cy }) => {
  const t = useTwos();
  if (t < at) return null;
  const u = Math.min(1, (Math.floor((t - at) / 2) * 2) / len);
  const r = 1300 * (1 - u) ** 1.6;
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
      <path fillRule="evenodd" fill="#0A2E2A" d={`M -10 -10 H 1930 V 1090 H -10 Z ${r > 1 ? ell(cx, cy, r) : ""}`} />
      {r > 1 && <circle cx={cx} cy={cy} r={r} fill="none" stroke={C.ink} strokeWidth={6} />}
    </svg>
  );
};

/**
 * A title card's frame, as the period's title cards were ruled: a heavy rule and a hairline inside
 * it, an orange diamond at each corner, and (optionally) the film's name small in the bottom margin.
 */
export const TitleRule: React.FC<{ footer?: string; color?: string }> = ({ footer, color = C.cream }) => (
  <>
    <Sheet w={1920} h={1080} id="title-rule" boil={1.4}>
      <g fill="none" stroke={color} opacity={0.6}>
        <rect x={46} y={42} width={1828} height={996} strokeWidth={5} />
        <rect x={62} y={58} width={1796} height={964} strokeWidth={2} />
      </g>
      {[[46, 42], [1874, 42], [46, 1038], [1874, 1038]].map(([x, y]) => (
        <g key={`${x}${y}`} transform={`translate(${x} ${y}) rotate(45)`}><rect x={-14} y={-14} width={28} height={28} fill={C.orange} stroke={C.ink} strokeWidth={4} /></g>
      ))}
    </Sheet>
    {footer && (
      <div style={{ position: "absolute", left: 100, top: 976, fontFamily: F.type, fontSize: 25, letterSpacing: 6, color, opacity: 0.8 }}>{footer}</div>
    )}
  </>
);

/** a chapter card: teal paper, a huge outlined number, the title slamming on */
/** squash and stretch for the hero popping up: stretched on the way, squashed as it settles */
const POP: [number, number][] = [[1, 1], [0.9, 1.14], [0.95, 1.06], [1.06, 0.94], [0.99, 1.01]];

export const ChapterCard: React.FC<{ n: number; title: string; hero?: React.ReactNode; backdrop?: React.ReactNode }> = ({ n, title, hero, backdrop }) => {
  const t = useTwos();
  const lift = keyed(t, [[0, 0], [8, 1]], 10, 0, 0.06);
  const rise = keyed(t, [[0, 0], [12, 1]], 10, 0.15, 0.2);
  const [px, py] = POP[drawing(t, 12)] ?? [1, 1];
  return (
    <Paper tone={C.teal} blotch={C.tealDeep}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: 14 }, (_, i) => <circle key={i} cx={rand(i * 3) * 1920} cy={rand(i * 7) * 1080} r={4 + rand(i) * 6} fill={C.cream} opacity={0.18} />)}
        {backdrop}
      </svg>
      <TitleRule footer={`${NAME.toUpperCase()} · A HANDY HANDBOOK HOW-TO`} />
      <Slam at={0} x={100} y={520} font={F.outline} size={380} color={C.cream} shadow={C.orange} anchor="left">{String(n).padStart(2, "0")}</Slam>
      <Slam at={6} x={680} y={380} font={F.type} size={52} color={C.cream} shadow="" anchor="left" spacing={14}>CHAPTER {ORD[n]}</Slam>
      <Slam at={12} x={680} y={540} font={F.title} size={Math.min(190, Math.floor(1060 / (title.length * 0.43)))} color={C.cream} shadow={C.orange} anchor="left" spacing={3}>{title}</Slam>
      <div style={{ position: "absolute", left: 680, top: 650, width: 860 * lift, height: 10, background: C.orange, border: `3px solid ${C.ink}`, filter: EDGE }} />
      {hero && (
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          <g transform={`translate(1650 ${1120 - 150 * rise}) scale(${0.9 * px} ${0.9 * py})`}><Jolt.Provider value={18}>{hero}</Jolt.Provider></g>
        </svg>
      )}
    </Paper>
  );
};

/** a default hero for chapter cards: our Watcher, peeking up and waving */
export const PeekingWatcher: React.FC<{ wave: number }> = ({ wave }) => <Bot kind="watcher" armL={60} armR={wave % 2 ? -70 : -40} mouth="grin" badge="$1,000" />;

export { AbsoluteFill };

import React from "react";
import { C, F } from "../style";
import { ell, Ink, Line, Tube, rrect } from "../lib/ink";
import { blinking, Jolt, strSeed, useSeed, whip } from "../lib/motion";
import { useTwos } from "../lib/twos";

export type Kind = "watcher" | "reader" | "swapper" | "baby";
export type Eyes = "open" | "x" | "wink" | "happy" | "closed" | "wide";
export type Mouth = "smile" | "grin" | "o" | "flat" | "frown" | "wobble";

export type BotProps = {
  kind?: Kind;
  color?: string;
  /** arm angles in degrees, 0 = straight out sideways, 90 = down, -90 = up */
  armL?: number;
  armR?: number;
  /** leg swing, -1..1 (a run cycle alternates it) */
  stride?: number;
  eyes?: Eyes;
  mouth?: Mouth;
  /** pupils look this way, -1..1 */
  look?: number;
  brows?: "none" | "up" | "worried" | "cross";
  badge?: string;
  /** badge ring 0..1; its colour follows health */
  health?: number;
  hold?: React.ReactNode;
  holdHand?: "L" | "R";
  grey?: boolean;
  tilt?: number;
  /** extra antenna swing in degrees (a run's bounce), on top of its idle sway */
  antenna?: number;
  /** the frame of an impact the antenna whips after (defaults to the entrance it is in) */
  jolt?: number;
  /** pins the idle cycles (blink, sway) when the automatic per-instance seed won't do */
  seed?: number;
  /** false for a held stare (a fright that must not blink) */
  blinks?: boolean;
};

const BODY: Record<Kind, { d: string; eyeY: number; eyeX: number; shoulder: [number, number, number]; badgeY: number; top: number }> = {
  watcher: {
    d: "M -82 -95 C -98 -225 -62 -335 8 -335 C 84 -335 102 -235 90 -145 C 82 -75 50 -42 0 -42 C -50 -42 -78 -62 -82 -95 Z",
    eyeY: -252, eyeX: 30, shoulder: [-84, 92, -165], badgeY: -138, top: -335,
  },
  reader: {
    d: rrect(-88, -322, 176, 280, 34),
    eyeY: -245, eyeX: 34, shoulder: [-88, 88, -170], badgeY: -128, top: -322,
  },
  swapper: {
    d: "M 0 -350 C 26 -350 112 -95 104 -66 C 98 -44 -98 -44 -104 -66 C -112 -95 -26 -350 0 -350 Z",
    eyeY: -222, eyeX: 24, shoulder: [-80, 80, -150], badgeY: -92, top: -350,
  },
  baby: {
    d: "M -62 -80 C -70 -180 -40 -228 4 -228 C 52 -228 72 -170 66 -110 C 62 -62 36 -42 0 -42 C -38 -42 -58 -55 -62 -80 Z",
    eyeY: -168, eyeX: 24, shoulder: [-62, 66, -120], badgeY: 0, top: -228,
  },
};

export const KIND_COLOR: Record<Kind, string> = { watcher: C.watcher, reader: C.reader, swapper: C.swapper, baby: C.watcher };

function healthColor(h: number) {
  return h > 0.6 ? C.swapper : h > 0.3 ? C.mustard : C.red;
}

/**
 * An agent, drawn the way the training film would: flat body, ink outline, cream eyes, an
 * orange-tipped antenna, the health badge on its chest. Feet at (0, 0), about 390 units tall.
 */
export const Bot: React.FC<BotProps> = ({
  kind = "watcher", color, armL = 70, armR = 70, stride = 0, eyes = "open", mouth = "smile", look = 0,
  brows = "none", badge, health = 1, hold, holdHand = "R", grey = false, tilt = 0, antenna = 0, jolt, seed: pin, blinks = true,
}) => {
  const t = useTwos();
  const auto = useSeed(strSeed(`${kind}${color ?? ""}${grey ? "g" : ""}`));
  const seed = pin ?? auto;
  const hit = React.useContext(Jolt);
  // life: a blink now and then (only when the eyes are open), the antenna swaying on twos and
  // whipping over after a landing or a fright
  const blink = blinks && (eyes === "open" || eyes === "wide") && blinking(t, seed);
  const sway = (grey ? 1.5 : 4) * Math.sin((t + seed * 5) / 8) + whip(t - (jolt ?? hit)) + antenna;
  const b = BODY[kind];
  const fill = grey ? "#9AA39B" : color ?? KIND_COLOR[kind];
  const small = kind === "baby";
  const armLen = small ? 58 : 86;
  const arm = (side: -1 | 1, deg: number) => {
    const sx = side < 0 ? b.shoulder[0] : b.shoulder[1];
    const sy = b.shoulder[2];
    const a = (deg * Math.PI) / 180;
    const ex = sx + side * Math.cos(a) * armLen;
    const ey = sy + Math.sin(a) * armLen;
    const mx = sx + side * Math.cos(a) * armLen * 0.5 + side * 6;
    const my = sy + Math.sin(a) * armLen * 0.5 - 8;
    return { d: `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`, ex, ey };
  };
  const L = arm(-1, armL);
  const R = arm(1, armR);
  const legTop = -46;
  const foot = (side: -1 | 1) => {
    const sw = side * stride * 22;
    const x0 = side * (small ? 20 : 30);
    return { d: `M ${x0} ${legTop} L ${x0 + sw} ${-4 - Math.abs(stride) * (side === 1 ? 10 : 0)}`, fx: x0 + sw + side * 6, fy: -4 - Math.abs(stride) * (side === 1 ? 10 : 0) };
  };
  const fl = foot(-1);
  const fr = foot(1);
  const ex = b.eyeX;
  const ey = b.eyeY;
  const er = small ? 17 : 22;
  const px = look * 7;
  const eye = (cx: number, which: "L" | "R") => {
    if (blink) {
      const r = er * (eyes === "wide" ? 1.18 : 1);
      return <Line key={which} d={`M ${cx - r} ${ey + 2} Q ${cx} ${ey + 12} ${cx + r} ${ey + 2}`} sw={6} />;
    }
    if (eyes === "x") return <g key={which}><Line d={`M ${cx - 13} ${ey - 13} L ${cx + 13} ${ey + 13} M ${cx + 13} ${ey - 13} L ${cx - 13} ${ey + 13}`} sw={6} /></g>;
    if (eyes === "happy" || (eyes === "wink" && which === "R")) return <Line key={which} d={`M ${cx - 15} ${ey + 4} Q ${cx} ${ey - 16} ${cx + 15} ${ey + 4}`} sw={6} />;
    if (eyes === "closed") return <Line key={which} d={`M ${cx - 15} ${ey} Q ${cx} ${ey + 12} ${cx + 15} ${ey}`} sw={6} />;
    const wide = eyes === "wide" ? 1.18 : 1;
    return (
      <g key={which}>
        <Ink d={ell(cx, ey, er * wide, er * 1.18 * wide)} fill={C.cream} sw={5} off={[3, 2]} />
        <circle cx={cx + px} cy={ey + 4} r={small ? 7 : 9} fill={C.ink} />
        <circle cx={cx + px + 3} cy={ey} r={2.6} fill={C.cream} />
      </g>
    );
  };
  const mouthY = ey + (small ? 40 : 52);
  const m = {
    smile: <Line d={`M -24 ${mouthY} Q 2 ${mouthY + 22} 28 ${mouthY}`} sw={6} />,
    grin: <Ink d={`M -30 ${mouthY - 4} Q 2 ${mouthY + 36} 34 ${mouthY - 4} Z`} fill={C.cream} sw={5} off={[2, 2]} />,
    o: <Ink d={ell(2, mouthY + 6, 11, 14)} fill={C.ink} sw={4} off={[0, 0]} />,
    flat: <Line d={`M -18 ${mouthY + 6} L 22 ${mouthY + 6}`} sw={6} />,
    frown: <Line d={`M -22 ${mouthY + 14} Q 2 ${mouthY - 6} 26 ${mouthY + 14}`} sw={6} />,
    wobble: <Line d={`M -24 ${mouthY + 8} q 8 -10 16 0 q 8 10 16 0 q 8 -10 16 0`} sw={5} />,
  }[mouth];
  const brow = brows === "none" ? null : (
    <Line
      sw={5}
      d={
        brows === "up"
          ? `M ${-ex - 16} ${ey - 40} Q ${-ex} ${ey - 50} ${-ex + 14} ${ey - 42} M ${ex - 14} ${ey - 42} Q ${ex} ${ey - 50} ${ex + 16} ${ey - 40}`
          : brows === "worried"
            ? `M ${-ex - 16} ${ey - 30} L ${-ex + 14} ${ey - 42} M ${ex - 14} ${ey - 42} L ${ex + 16} ${ey - 30}`
            : `M ${-ex - 16} ${ey - 44} L ${-ex + 14} ${ey - 32} M ${ex - 14} ${ey - 32} L ${ex + 16} ${ey - 44}`
      }
    />
  );
  const hand = (p: { ex: number; ey: number }) => <Ink d={ell(p.ex, p.ey, small ? 9 : 13)} fill={C.cream} sw={4} off={[2, 2]} />;
  const ring = Math.max(0, Math.min(1, health));
  const br = 37;
  const circ = 2 * Math.PI * (br - 6);
  return (
    <g transform={`rotate(${tilt} 0 ${legTop})`}>
      {/* legs and shoes */}
      <Line d={fl.d} sw={8} />
      <Line d={fr.d} sw={8} />
      <Ink d={ell(fl.fx - 8, fl.fy, 22, 10)} fill={C.ink} sw={0} off={[0, 0]} />
      <path d={ell(fl.fx - 8, fl.fy, 22, 10)} fill={C.ink} />
      <path d={ell(fr.fx + 8, fr.fy, 22, 10)} fill={C.ink} />
      {/* antenna */}
      {!small && (
        <g transform={`rotate(${sway} 6 ${b.top + 3})`}>
          <Line d={`M 6 ${b.top + 3} Q 2 ${b.top - 28} 18 ${b.top - 52}`} sw={5} />
          <Ink d={ell(20, b.top - 58, 12)} fill={grey ? "#C9CEC6" : C.orange} sw={4} off={[3, 2]} />
        </g>
      )}
      {small && <g transform={`rotate(${sway * 0.7} 2 ${b.top + 2})`}><Line d={`M 2 ${b.top + 2} q -16 -26 6 -34 q 18 -4 10 14`} sw={5} /></g>}
      {/* arms behind the body */}
      <Line d={L.d} sw={7} />
      <Line d={R.d} sw={7} />
      {/* body */}
      <Ink d={b.d} fill={fill} sw={6} off={[8, 5]} />
      {kind === "reader" && (
        <g>
          <Line d={`M ${-ex - 24} ${ey} L ${-ex - 50} ${ey - 8} M ${ex + 24} ${ey} L ${ex + 50} ${ey - 8}`} sw={5} />
        </g>
      )}
      {eye(-ex, "L")}
      {eye(ex, "R")}
      {kind === "reader" && (
        <g>
          <path d={ell(-ex, ey, 27, 27)} fill="none" stroke={C.ink} strokeWidth={6} />
          <path d={ell(ex, ey, 27, 27)} fill="none" stroke={C.ink} strokeWidth={6} />
          <Line d={`M ${-ex + 27} ${ey - 4} Q 0 ${ey - 14} ${ex - 27} ${ey - 4}`} sw={5} />
        </g>
      )}
      {brow}
      {m}
      {/* the chest badge: a counter with a health ring, as on the real bots */}
      {!small && badge !== undefined && (
        <g transform={`translate(2 ${b.badgeY})`}>
          <Ink d={ell(0, 0, br)} fill={C.cream} sw={5} off={[3, 3]} />
          <circle r={br - 6} fill="none" stroke={grey ? "#8C948C" : healthColor(ring)} strokeWidth={7} strokeDasharray={`${circ * ring} ${circ}`} transform="rotate(-90)" strokeLinecap="round" />
          {/* the counter fits inside the ring: a size for its length, and a long one ("$1000.00") condensed to the ring's width */}
          {(() => {
            const size = badge.length > 6 ? 19 : badge.length > 4 ? 22 : 28;
            const wide = badge.length * size * 0.42 > 46;
            return <text y={size * 0.33} textAnchor="middle" fontFamily={F.title} fontSize={size} fill={C.ink} textLength={wide ? 46 : undefined} lengthAdjust={wide ? "spacingAndGlyphs" : undefined}>{badge}</text>;
          })()}
        </g>
      )}
      {hand(L)}
      {hand(R)}
      {hold && <g transform={`translate(${(holdHand === "R" ? R : L).ex} ${(holdHand === "R" ? R : L).ey})`}>{hold}</g>}
    </g>
  );
};

/** a white sheet ghost, rising out of a grave */
export const Ghost: React.FC<{ wave?: number }> = ({ wave = 0 }) => (
  <g>
    <Ink d={`M -60 0 C -64 -120 -50 -200 0 -200 C 50 -200 64 -120 60 0 q -15 ${-18 + wave * 8} -30 0 q -15 ${18 - wave * 8} -30 0 q -15 ${-18 + wave * 8} -30 0 q -15 ${18 - wave * 8} -30 0 Z`} fill="#FBF6EC" sw={5} off={[5, 4]} />
    <path d={ell(-20, -130, 9, 13)} fill={C.ink} />
    <path d={ell(20, -130, 9, 13)} fill={C.ink} />
    <Ink d={ell(0, -95, 8, 10)} fill={C.ink} sw={0} off={[0, 0]} />
    <path d={ell(0, -95, 8, 10)} fill={C.ink} />
  </g>
);

/** a gravestone; `text` on its face */
export const Grave: React.FC<{ text?: string; size?: number; name?: string }> = ({ text = "R.I.P.", size = 1, name }) => (
  <g transform={`scale(${size})`}>
    <Ink d="M -80 0 L -80 -150 C -80 -215 80 -215 80 -150 L 80 0 Z" fill="#9FAEA6" sw={6} off={[7, 5]} />
    <Line d="M 52 -176 l -10 20 l 9 12 l -12 22" sw={3} opacity={0.55} />
    <text y={-118} textAnchor="middle" fontFamily={F.title} fontSize={46} fill={C.ink}>{text}</text>
    {name && <text y={-76} textAnchor="middle" fontFamily={F.type} fontSize={20} fill={C.ink}>{name}</text>}
    <Ink d="M -110 0 L 110 0 L 100 18 L -100 18 Z" fill={C.paperDark} sw={5} off={[4, 3]} />
    <Line d="M -96 2 l -7 -18 M -90 2 l 1 -22 M -84 2 l 8 -15 M 86 2 l -5 -15 M 92 2 l 2 -20 M 98 2 l 9 -13" sw={3.5} opacity={0.7} />
  </g>
);

export type OwnerProps = { armL?: number; armR?: number; mouth?: "grin" | "o" | "smile"; look?: number; hold?: React.ReactNode; brows?: "up" | "flat"; stride?: number; suit?: string; hair?: string };

const SKIN = "#F2C7A2";

/**
 * The cheery company man of every 1960s training film: orange suit, teal tie, flat-top, a grin.
 * Feet at (0, 0), about 600 units tall. Arm angles as for the bots (0 out, 90 down, -90 up).
 */
export const Owner: React.FC<OwnerProps> = ({ armL = 80, armR = 80, mouth = "grin", look = 0, hold, brows = "flat", stride = 0, suit = C.orange, hair = C.brown }) => {
  const blink = blinking(useTwos(), useSeed(17));
  const arm = (side: -1 | 1, deg: number) => {
    const sx = side * 92;
    const sy = -395;
    const a = (deg * Math.PI) / 180;
    const ex = sx + side * Math.cos(a) * 150;
    const ey = sy + Math.sin(a) * 150;
    const elbow = { x: sx + side * Math.cos(a) * 75 + side * 10, y: sy + Math.sin(a) * 75 + 10 };
    return { d: `M ${sx} ${sy} Q ${elbow.x} ${elbow.y} ${ex} ${ey}`, ex, ey };
  };
  const L = arm(-1, armL);
  const R = arm(1, armR);
  const px = look * 6;
  return (
    <g>
      {/* trousers and shoes */}
      <Tube d={`M -40 -210 L ${-46 - stride * 20} -12`} w={52} fill={C.tealDeep} />
      <Tube d={`M 40 -210 L ${46 + stride * 20} -12`} w={52} fill={C.tealDeep} />
      <path d={ell(-58 - stride * 20, -8, 40, 15)} fill={C.ink} />
      <path d={ell(58 + stride * 20, -8, 40, 15)} fill={C.ink} />
      {/* the suit */}
      <Tube d={L.d} w={44} fill={suit} />
      <Tube d={R.d} w={44} fill={suit} />
      <Ink d="M -100 -415 C -112 -330 -92 -250 -82 -196 L 82 -196 C 92 -250 112 -330 100 -415 C 60 -440 -60 -440 -100 -415 Z" fill={suit} sw={6} off={[8, 5]} />
      <Ink d="M -34 -430 L 0 -330 L 34 -430 Z" fill={C.cream} sw={5} off={[4, 3]} />
      <Ink d="M -10 -418 L 10 -418 L 15 -340 L 0 -318 L -15 -340 Z" fill={C.teal} sw={4} off={[3, 3]} />
      <Line d="M -34 -430 L -8 -300 M 34 -430 L 8 -300" sw={5} />
      <circle cx={0} cy={-268} r={6} fill={C.ink} />
      <circle cx={0} cy={-232} r={6} fill={C.ink} />
      {/* hands */}
      <Ink d={ell(L.ex, L.ey, 22, 20)} fill={SKIN} sw={5} off={[3, 2]} />
      <Ink d={ell(R.ex, R.ey, 22, 20)} fill={SKIN} sw={5} off={[3, 2]} />
      {/* neck and head: a square jaw, flat-top, big ears */}
      <Ink d="M -22 -452 L -22 -425 L 22 -425 L 22 -452 Z" fill={SKIN} sw={5} off={[3, 2]} />
      <Ink d={ell(-74, -530, 15, 22)} fill={SKIN} sw={5} off={[3, 2]} />
      <Ink d={ell(74, -530, 15, 22)} fill={SKIN} sw={5} off={[3, 2]} />
      <Ink d="M -72 -580 C -76 -500 -68 -455 -30 -445 C -10 -440 10 -440 30 -445 C 68 -455 76 -500 72 -580 C 60 -620 -60 -620 -72 -580 Z" fill={SKIN} sw={6} off={[6, 4]} />
      {/* a crew cut: flat on top with rounded corners, the hairline dipping a touch at the front, bristles combed up */}
      <Ink d="M -76 -568 L -78 -612 Q -78 -630 -60 -630 L 60 -630 Q 78 -630 78 -612 L 76 -568 C 58 -588 24 -580 0 -586 C -24 -580 -58 -588 -76 -568 Z" fill={hair} sw={5} off={[4, 3]} />
      <Line d="M -52 -620 l 2 -8 M -26 -621 l 1 -8 M 0 -621 l 0 -8 M 26 -621 l -1 -8 M 52 -620 l -2 -8" sw={3} opacity={0.5} />
      {/* face */}
      <Line d={brows === "up" ? "M -46 -572 Q -30 -584 -14 -572 M 14 -572 Q 30 -584 46 -572" : "M -46 -566 L -14 -566 M 14 -566 L 46 -566"} sw={6} />
      {blink ? (
        <Line d={`M ${-42 + px} -538 Q ${-30 + px} -532 ${-18 + px} -538 M ${18 + px} -538 Q ${30 + px} -532 ${42 + px} -538`} sw={6} />
      ) : (
        <>
          <Ink d={ell(-30 + px, -540, 8, 11)} fill={C.ink} sw={0} off={[0, 0]} />
          <path d={ell(-30 + px, -540, 8, 11)} fill={C.ink} />
          <path d={ell(30 + px, -540, 8, 11)} fill={C.ink} />
        </>
      )}
      <Line d="M 0 -530 Q 8 -505 -6 -500" sw={5} />
      {mouth === "grin" && <Ink d="M -40 -484 Q 0 -440 40 -484 Z" fill={C.cream} sw={5} off={[2, 2]} />}
      {mouth === "smile" && <Line d="M -30 -482 Q 0 -462 30 -482" sw={6} />}
      {mouth === "o" && <Ink d={ell(0, -474, 12, 15)} fill={C.ink} sw={3} off={[0, 0]} />}
      {hold && <g transform={`translate(${R.ex} ${R.ey})`}>{hold}</g>}
    </g>
  );
};

const BEARD = "#F1EEE4";

/**
 * Charles Darwin as a training film would draw him: bald dome, a cloud of white beard, bushy
 * brows, a long dark frock coat, a magnifying glass. Feet at (0, 0), about 620 units tall.
 */
export const Darwin: React.FC<{ armR?: number; armL?: number; look?: number; glass?: boolean; brows?: "up" | "flat" }> = ({ armR = 20, armL = 85, look = 1, glass = true, brows = "flat" }) => {
  const blink = blinking(useTwos(), useSeed(31));
  const arm = (side: -1 | 1, deg: number) => {
    const sx = side * 88;
    const sy = -400;
    const a = (deg * Math.PI) / 180;
    const ex = sx + side * Math.cos(a) * 140;
    const ey = sy + Math.sin(a) * 140;
    return { d: `M ${sx} ${sy} Q ${sx + side * Math.cos(a) * 70 + side * 10} ${sy + Math.sin(a) * 70 + 12} ${ex} ${ey}`, ex, ey };
  };
  const L = arm(-1, armL);
  const R = arm(1, armR);
  const px = look * 5;
  return (
    <g>
      <Tube d="M -36 -200 L -42 -12" w={46} fill="#5A4636" />
      <Tube d="M 36 -200 L 42 -12" w={46} fill="#5A4636" />
      <path d={ell(-54, -8, 38, 14)} fill={C.ink} />
      <path d={ell(54, -8, 38, 14)} fill={C.ink} />
      {/* the frock coat, long-tailed */}
      <Tube d={L.d} w={42} fill={C.tealDeep} />
      <Ink d="M -96 -420 C -110 -330 -116 -220 -122 -130 L -30 -150 L 0 -300 L 30 -150 L 122 -130 C 116 -220 110 -330 96 -420 C 56 -444 -56 -444 -96 -420 Z" fill={C.tealDeep} sw={6} off={[8, 5]} />
      <Ink d="M -40 -428 L 0 -300 L 40 -428 Z" fill={C.tan} sw={5} off={[4, 3]} />
      <Line d="M -40 -428 L -14 -330 M 40 -428 L 14 -330" sw={5} />
      <circle cx={-2} cy={-270} r={6} fill={C.cream} />
      <circle cx={-2} cy={-235} r={6} fill={C.cream} />
      <Tube d={R.d} w={42} fill={C.tealDeep} />
      <Ink d={ell(L.ex, L.ey, 20, 18)} fill={SKIN} sw={5} off={[3, 2]} />
      {/* the head: a bald dome with a fringe, bushy brows, and the beard */}
      <Ink d={ell(-66, -548, 22, 28)} fill={BEARD} sw={5} off={[3, 2]} />
      <Ink d={ell(66, -548, 22, 28)} fill={BEARD} sw={5} off={[3, 2]} />
      <Ink d="M -64 -560 C -70 -640 -40 -668 0 -668 C 40 -668 70 -640 64 -560 C 60 -520 40 -500 0 -500 C -40 -500 -60 -520 -64 -560 Z" fill={SKIN} sw={6} off={[6, 4]} />
      <Ink d="M -66 -548 C -80 -470 -70 -400 -40 -380 C -20 -366 -10 -380 0 -372 C 10 -380 20 -366 40 -380 C 70 -400 80 -470 66 -548 C 50 -510 30 -526 0 -522 C -30 -526 -50 -510 -66 -548 Z" fill={BEARD} sw={6} off={[6, 5]} />
      <Line d="M -24 -526 Q 0 -540 24 -526" sw={5} />
      <Line d="M -20 -470 q 6 14 0 28 M 14 -460 q 6 14 0 28 M -40 -420 q 4 10 0 20" sw={3} opacity={0.5} />
      {blink ? (
        <Line d={`M ${-33 + px} -565 Q ${-24 + px} -560 ${-15 + px} -565 M ${15 + px} -565 Q ${24 + px} -560 ${33 + px} -565`} sw={5} />
      ) : (
        <>
          <path d={ell(-24 + px, -566, 6, 7)} fill={C.ink} />
          <path d={ell(24 + px, -566, 6, 7)} fill={C.ink} />
        </>
      )}
      <Ink d={brows === "up" ? "M -50 -588 Q -26 -612 -6 -590 Q -26 -596 -50 -588 Z M 50 -588 Q 26 -612 6 -590 Q 26 -596 50 -588 Z" : "M -52 -582 Q -26 -604 -4 -584 Q -26 -590 -52 -582 Z M 52 -582 Q 26 -604 4 -584 Q 26 -590 52 -582 Z"} fill={BEARD} sw={4} off={[2, 2]} />
      <Line d="M 2 -560 Q 12 -536 -4 -530" sw={5} />
      {/* the magnifying glass */}
      {glass && (
        <g transform={`translate(${R.ex} ${R.ey}) rotate(${armR - 20})`}>
          <Line d="M 0 0 L 60 0" sw={14} stroke={C.brown} />
          <Ink d={ell(110, 0, 50)} fill="rgba(142,209,160,0.35)" sw={9} off={[0, 0]} />
          <Line d="M 86 -24 Q 96 -34 110 -34" sw={5} stroke={C.cream} />
        </g>
      )}
      <Ink d={ell(R.ex, R.ey, 20, 18)} fill={SKIN} sw={5} off={[3, 2]} />
    </g>
  );
};

/** a finch on a perch; `beak` is what it is born with */
export const Finch: React.FC<{ beak?: "thick" | "thin" | "long"; grey?: boolean; flip?: boolean; s?: number; eyes?: "open" | "happy"; peck?: number; wing?: number }> = ({ beak = "thick", grey = false, flip = false, s = 1, eyes = "open", peck = 0, wing = 0 }) => {
  const body = grey ? "#B9BFB5" : "#A9774A";
  const belly = grey ? "#D8DCD3" : C.tan;
  const b = { thick: "M 48 -58 L 86 -48 L 48 -30 Z", thin: "M 50 -54 L 92 -46 L 50 -42 Z", long: "M 50 -54 L 112 -40 L 50 -42 Z" }[beak];
  return (
    <g transform={`scale(${flip ? -s : s} ${s})`} opacity={grey ? 0.75 : 1}>
      <Line d="M -6 -4 L -10 10 M 10 -4 L 8 10" sw={4} dash={grey ? "4 4" : undefined} />
      <g transform={`rotate(${peck} 0 -8)`}>
      <Ink d="M -46 -30 L -96 -10 L -86 -36 Z" fill={body} sw={4} off={[3, 2]} dash={grey ? "8 6" : undefined} />
      <Ink d={ell(0, -34, 50, 34)} fill={body} sw={5} off={[4, 3]} dash={grey ? "8 6" : undefined} />
      <Ink d={ell(10, -24, 30, 18)} fill={belly} sw={0} off={[0, 0]} />
      <path d={ell(10, -24, 30, 18)} fill={belly} />
      <Ink d={ell(30, -60, 28)} fill={body} sw={5} off={[3, 3]} dash={grey ? "8 6" : undefined} />
      <Ink d={b} fill={grey ? "#9AA39B" : C.mustard} sw={4} off={[2, 2]} />
      <g transform={`rotate(${wing} 14 -40)`}><Ink d="M -30 -46 Q 0 -66 20 -30 Q -10 -20 -30 -46 Z" fill={grey ? "#A3AAA0" : "#8A5C35"} sw={4} off={[2, 2]} /></g>
      {eyes === "happy" ? <Line d="M 30 -66 q 6 -8 12 0" sw={4} /> : <circle cx={38} cy={-64} r={5} fill={C.ink} />}
      </g>
    </g>
  );
};

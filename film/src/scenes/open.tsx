import React from "react";
import { AbsoluteFill } from "remotion";
import { C, F } from "../style";
import { Paper } from "../lib/paper";
import { Line, SG, Sheet, Slam, TypeOn } from "../lib/ink";
import { ease, rand, useTwos } from "../lib/twos";
import { Cam, drawing, keyed, landing, Seeded, shake, wave } from "../lib/motion";
import type { SceneProps } from "../script";
import { Bot, Owner, type Kind } from "../parts/cast";
import { Armchair, Clock, FlyingBill, Mark, Paperback, Plant, Ribbon, Room, Sign, Stamp, Sunburst, Wallet } from "../parts/props";
import { Label, LiveFull, TitleRule } from "../parts/frame";

/** 0:00 a real death on the desk, then the verdict stamped on the frame (the mat thumps under it) */
export const Cold: React.FC<SceneProps> = ({ seg, cue }) => {
  const at = cue[2] ?? 150;
  const [sx, sy] = shake(useTwos(), [at], 9);
  return (
    <AbsoluteFill>
      <LiveFull live={seg.live!} label={seg.label} hits={[at]} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)` }}>
        <Sheet w={1920} h={1080} id="cold">
          <SG at={at} x={1500} y={190}><Stamp text="DECEASED" size={70} rot={9} /></SG>
        </Sheet>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** the title card, every line slamming on, the agents hopping in */
export const Title: React.FC<SceneProps> = ({ dur }) => {
  const t = useTwos();
  const spin = Math.floor(t / 3) * 0.15;
  // the Watcher lands, throws its arm up, and waves
  const hi = 74;
  const armR = t < hi + 8 ? keyed(t, [[0, 50], [hi, -78]], 8) : wave(t - hi - 8, 0, -78, -42);
  return (
    <Paper>
      <Cam dur={dur} push={0.04} focus={[1010, 520]}>
        <Sheet w={1920} h={1080} id="title-bg" boil={0}>
          <Sunburst cx={960} cy={560} spin={spin} opacity={0.55} />
        </Sheet>
      </Cam>
      {/* the ruled frame holds still while the camera pushes in on the card behind it */}
      <TitleRule color={C.tealDeep} />
      <Cam dur={dur} push={0.04} focus={[1010, 520]}>
        <Sheet w={1920} h={1080} id="title">
          <SG at={0} x={960} y={118}><Ribbon w={820} text="THE COLONY PRESENTS" size={50} wave={wave(t, 0, 0, 1)} /></SG>
          <SG at={52} x={290} y={590} s={0.82}><Mark /></SG>
          <SG at={68} x={1690} y={1010} s={0.95} mode="hop"><Bot kind="watcher" armL={70} armR={armR} mouth="grin" badge="$1,000" /></SG>
          <SG at={84} x={1500} y={1012} s={0.62} mode="hop"><Bot kind="reader" armL={t < 100 ? 60 : wave(t - 100, 2, -26, 6)} armR={70} mouth="smile" eyes={t < 112 ? "happy" : "open"} badge="$1,000" /></SG>
        </Sheet>
        <Slam at={6} x={1010} y={330} size={230} spacing={4}>YOUR AGENTS</Slam>
        <Slam at={16} x={1010} y={530} size={250} color={C.orange} shadow={C.ink} spacing={4}>AND YOU!</Slam>
        <Slam at={28} x={1080} y={700} font={F.script} size={120} color={C.teal} shadow={C.cream} rot={-5}>with the Colony</Slam>
        <div style={{ position: "absolute", left: 0, right: 0, top: 800, textAlign: "center", paddingLeft: 70 }}>
          <TypeOn at={40} text="A HANDY HANDBOOK HOW-TO" style={{ fontFamily: F.type, fontSize: 54, letterSpacing: 6, color: C.ink }} />
        </div>
      </Cam>
    </Paper>
  );
};

/** where the company man's right hand is, in his own units, for an arm angle */
const ownerHand = (deg: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: 92 + Math.cos(a) * 150, y: -395 + Math.sin(a) * 150 };
};

/**
 * The run, four drawings on twos: contact (legs apart, body low, arms opposed), passing (legs
 * together, body up), contact the other way, passing. The body leans into it.
 */
const RUN = [
  { stride: 1, bob: 4, armL: 20, armR: 140, sx: 1.04, sy: 0.96, ant: 10 },
  { stride: 0, bob: -18, armL: 80, armR: 80, sx: 0.97, sy: 1.04, ant: -6 },
  { stride: -1, bob: 4, armL: 140, armR: 20, sx: 1.04, sy: 0.96, ant: 10 },
  { stride: 0, bob: -18, armL: 80, armR: 80, sx: 0.97, sy: 1.04, ant: -6 },
];

const SUITS = [C.orange, C.orange, C.mustard, C.tan, C.reader, C.orangeDeep];
const HAIR = [C.brown, C.brown, C.ink, "#8A5C35"];

/** where the problem's people stand: their feet clear of the caption bar */
const FEET = 930;

/** one tile of the problem: the company man tosses an agent a wallet and it runs off with it */
const Handoff: React.FC<{ t: number; kind: Kind; suit?: string; hair?: string }> = ({ t, kind, suit, hair }) => {
  const toss = 40;
  const caught = toss + 6;
  const dash = 72;
  const given = t >= toss;
  const got = t >= caught;
  const run = Math.max(0, t - dash);
  const x = 980 + Math.floor(run / 2) * 2 * 26;
  // his arm winds down and flicks the wallet up and out; after the release it drops to his side
  const flick = (f: number) => keyed(f, [[0, 12], [toss - 4, -14]], 8, 0.4, 0.15);
  const ownerArm = t < toss + 2 ? flick(t) : keyed(t, [[0, flick(toss + 2)], [toss + 2, 70]], 8, 0, 0.1);
  // the wallet's flight, three drawings: from his hand at the release, up and over to the right,
  // and down into the agent's reaching hand, turning over as it goes
  let flight: React.ReactNode = null;
  if (given && !got) {
    const h = ownerHand(flick(toss));
    const x0 = 560 + 0.95 * (h.x + 36);
    const y0 = FEET + 0.95 * h.y;
    const a = (30 * Math.PI) / 180;
    const x1 = 980 + 0.95 * (-84 - Math.cos(a) * 86);
    const y1 = FEET + 0.95 * (-165 + Math.sin(a) * 86);
    const u = [0.22, 0.52, 0.8][drawing(t, toss)] ?? 1;
    const fx = x0 + (x1 - x0) * u + 90 * Math.sin(Math.PI * u);
    const fy = y0 + (y1 - y0) * u * u - 170 * Math.sin(Math.PI * u);
    flight = <g transform={`translate(${fx} ${fy}) rotate(${u * 300}) scale(0.95)`}><Wallet s={0.85} /></g>;
  }
  // the agent: reaching, the catch (its arm dips with the weight), then hugging it in
  const r = RUN[Math.floor(run / 2) % 4];
  const crouch = t >= dash - 6 && run === 0;
  const armL = run ? r.armL : crouch ? 120 : keyed(t, [[0, 30], [caught, 52], [caught + 8, 100]], 6, 0.1, 0.15);
  const armR = run ? r.armR : crouch ? 10 : keyed(t, [[0, 60], [caught, 40]], 6);
  const [cx, cy] = run ? [r.sx, r.sy] : crouch ? [1.06, 0.9] : landing(t - caught, 0.35);
  const tilt = run ? 10 : crouch ? -8 : 0;
  return (
    <g>
      <g transform={`translate(560 ${FEET}) scale(0.95)`}>
        <Owner suit={suit} hair={hair} armR={ownerArm} armL={80} mouth={given ? "grin" : "smile"} hold={given ? undefined : <g transform="translate(36 0)"><Wallet s={0.9} /></g>} look={given ? 1 : 0} />
      </g>
      {flight}
      <g transform={`translate(${x} ${FEET + (run ? r.bob : 0) * 0.95}) scale(0.95) scale(${cx} ${cy})`}>
        <Bot kind={kind} armL={armL} armR={armR} stride={run ? r.stride : 0} eyes={got ? "happy" : "wide"} mouth={got ? "grin" : "o"} look={-1} tilt={tilt} antenna={run ? r.ant : 0} jolt={caught}
          hold={got ? <Wallet s={0.8} /> : undefined} holdHand={run || crouch ? "R" : "L"} badge="$" />
        {run > 0 && <Line d="M -150 -200 L -260 -200 M -150 -140 L -230 -140 M -150 -260 L -210 -260" sw={6} opacity={0.6} />}
      </g>
    </g>
  );
};

/** 0:16 anyone can give an agent a wallet; then thousands of them; but which are any good? */
export const Problem: React.FC<SceneProps> = ({ cue, dur }) => {
  const t = useTwos();
  const pull = Math.floor(t / 3) * 3;
  const zoomStart = (cue[1] ?? 140) - 22;
  const s = 1 - 0.79 * ease(pull, zoomStart, 40);
  const kinds: Kind[] = ["watcher", "reader", "swapper"];
  const tiles = [] as React.ReactNode[];
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const centre = r === 0 && c === 0;
      const lag = centre ? 0 : Math.floor(rand(r * 7 + c * 13 + 5) * 60) - 10;
      const k = centre ? "watcher" : kinds[Math.floor(rand(r * 3 + c * 5 + 1) * 3)];
      // a building of offices, not one man copied: each office's man in his own suit (the palette's), and his own hair
      const suit = centre ? C.orange : SUITS[Math.floor(rand(r * 11 + c * 17 + 3) * SUITS.length)];
      const hair = centre ? C.brown : HAIR[Math.floor(rand(r * 19 + c * 5 + 7) * HAIR.length)];
      tiles.push(
        <g key={`${r}${c}`} transform={`translate(${c * 1920} ${r * 1080})`}>
          <g clipPath="url(#tile)"><Room floor={860} rail={600} /><g transform="translate(1500 300) scale(0.85)"><Clock turns={0.15} /></g></g>
          {!centre && <rect x={8} y={8} width={1904} height={1064} fill="none" stroke={C.ink} strokeWidth={14} />}
          {(centre || s < 0.97) && <Seeded n={r * 5 + c}><Handoff t={centre ? t : (t - zoomStart + lag + 300) % 150} kind={k} suit={suit} hair={hair} /></Seeded>}
        </g>,
      );
    }
  }
  // the caption chunks are: a wallet / and let it trade / thousands of them / but / which ones...
  const but = cue[3] ?? 190;
  return (
    <Paper>
      {s > 0.98 && <Label text="THE TROUBLE WITH AGENTS" />}
      <Cam dur={dur} push={0} hits={[but]} amp={16}>
        <Sheet w={1920} h={1080} id="problem" boil={s < 0.5 ? 1.5 : 3.2}>
          <defs><clipPath id="tile" clipPathUnits="userSpaceOnUse"><rect x={0} y={0} width={1920} height={1080} /></clipPath></defs>
          <g transform={`translate(960 540) scale(${s}) translate(-960 -540)`}>{tiles}</g>
        </Sheet>
        <Slam at={but} x={960} y={470} size={300} panel={C.orange} color={C.cream} shadow={C.ink} spacing={6}>BUT.</Slam>
        <Slam at={cue[4] ?? 210} x={960} y={720} size={110} panel={C.cream} color={C.ink} shadow="" panelRot={2} spacing={3}>WHICH ONES ARE ANY GOOD?</Slam>
      </Cam>
    </Paper>
  );
};

/** the reader's eyes running along the lines of the paper, and back at each line's end */
const READ = [-0.8, -0.2, 0.4, 1, -0.8, -0.2, 0.4, 1, 1];

/** 0:28 the word-pop card, then the three suspects */
export const Which: React.FC<SceneProps> = ({ cue, dur }) => {
  const t = useTwos();
  if (t < (cue[0] ?? 60)) {
    return (
      <Paper tone={C.teal} blotch={C.tealDeep}>
        <Slam at={2} x={330} y={300} font={F.script} size={170} color={C.cream} shadow={C.ink} rot={-6}>What</Slam>
        <Slam at={10} x={980} y={350} font={F.block} size={140} color={C.cream} shadow={C.ink} panel={C.orange} panelRot={-4} rot={-2}>STRATEGY</Slam>
        <Slam at={20} x={1530} y={330} font={F.script} size={140} color={C.mustard} shadow={C.ink}>is</Slam>
        <Slam at={28} x={560} y={650} font={F.title} size={300} color={C.mustard} shadow={C.ink} spacing={6}>RIGHT</Slam>
        <Slam at={36} x={918} y={680} font={F.script} size={130} color={C.cream} shadow={C.ink} rot={-4}>for</Slam>
        <Slam at={44} x={1282} y={660} font={F.block} size={220} color={C.cream} shadow={C.orange}>ME?</Slam>
        <Sheet w={1920} h={1080} id="which-a">
          {/* the worried Watcher drops in and scratches its head */}
          <SG at={8} x={1690} y={1060} s={0.95} mode="hop">
            <Bot kind="watcher" armL={70} armR={t >= 12 && Math.floor(t / 4) % 2 ? -104 : -115} brows="worried" mouth="wobble" look={-1} eyes="wide" />
          </SG>
          <SG at={50} x={1760} y={560}><text fontFamily={F.block} fontSize={120} fill={C.orange} stroke={C.ink} strokeWidth={5} style={{ paintOrder: "stroke" }}>?</text></SG>
        </Sheet>
      </Paper>
    );
  }
  const zz = Math.floor(t / 10) % 3;
  const flap = Math.floor(t / 4) % 2;
  const fly = Math.max(0, t - (cue[3] ?? 250));
  // the dip buyer stomps: a step every 6 frames, its body thumping down on each
  const step = Math.floor(t / 6) % 2;
  const thump = t % 6 < 2;
  const fists = step ? -66 : -54;
  // the couch potato breathes in its sleep
  const breath = Math.floor(t / 12) % 2 ? 1.015 : 1;
  return (
    <Paper>
      <Label text="THE SUSPECTS" />
      <Cam dur={dur} from={cue[0] ?? 60} push={0.04} focus={[960, 620]}>
        <Sheet w={1920} h={1080} id="which-room" boil={1.6}><Room floor={790} rail={560} /></Sheet>
        <Sheet w={1920} h={1080} id="which-b">
          {/* lands just after the cut, so its fall is seen */}
          <SG at={(cue[0] ?? 66) + 4} x={360} y={900} mode="hop">
            <g transform={thump ? "scale(1.05 0.95)" : undefined}>
              <Bot kind="swapper" armL={fists} armR={step ? -54 : -66} mouth="grin" brows="cross" eyes="wide" badge="$" stride={step ? 0.6 : -0.6} />
            </g>
            <Line d="M 120 -330 l 40 60 l 30 -40 l 40 70" sw={8} stroke={C.red} />
          </SG>
          <SG at={cue[1] ?? 141} x={960} y={900} mode="hop">
            <Bot kind="reader" armL={10} armR={10} mouth="o" eyes="open" look={READ[Math.floor(t / 4) % READ.length]} badge="$" hold={<g transform="translate(-86 -10)"><Paperback headline={zz ? "HBAR UP!" : "HBAR DOWN!"} /></g>} />
          </SG>
          <SG at={cue[2] ?? 200} x={1560} y={940} mode="drop" anchor={30} h={220}>
            <Armchair />
            <g transform={`translate(0 -80) scale(0.9) scale(1 ${breath})`}><Bot kind="watcher" armL={95} armR={95} eyes="closed" mouth="smile" badge="$" /></g>
            <text x={110 + zz * 16} y={-420 - zz * 30} fontFamily={F.title} fontSize={70 + zz * 10} fill={C.ink}>z</text>
          </SG>
          {fly > 0 && <g transform={`translate(${960 + fly * 16} ${560 + fly * 2 - (fly * fly) / 9}) rotate(${-10 + flap * 6})`}><FlyingBill flap={flap} /></g>}
        </Sheet>
        <Slam at={cue[0] ?? 66} x={360} y={178} size={80} panel={C.cream} color={C.ink} shadow="" panelRot={-3}>THE DIP BUYER?</Slam>
        <Slam at={cue[1] ?? 141} x={960} y={178} size={80} panel={C.cream} color={C.ink} shadow="" panelRot={2}>THE NEWS HOUND?</Slam>
        <Slam at={cue[2] ?? 200} x={1560} y={178} size={80} panel={C.cream} color={C.ink} shadow="" panelRot={-2}>THE COUCH POTATO?</Slam>
        <Slam at={(cue[3] ?? 250) + 4} x={960} y={330} size={112} panel={C.red} color={C.cream} shadow={C.ink} panelRot={-2} rot={-3}>YOU WON'T KNOW...</Slam>
      </Cam>
    </Paper>
  );
};

/** 0:42 the company man shrugs, then points at the sign: let nature decide */
export const Idea: React.FC<SceneProps> = ({ cue, dur }) => {
  const t = useTwos();
  const at = cue[1] ?? 60;
  // the point lands as the sign does: it starts a few drawings early
  const go = at - 6;
  const pointing = t >= go;
  const welcome = at + 4;
  // a shrug to open on (arms up from his sides), a second shrug on "we don't pick the winners";
  // then the turn and point, leaning in
  const armL = keyed(t, [[0, 80], [0, 38], [44, 58], [50, 38], [go, 80]], 8, 0.2, 0.15);
  const armR = keyed(t, [[0, 80], [0, 38], [44, 58], [50, 38], [go, -28]], 10, 0.2, 0.15);
  const lean = keyed(t, [[0, 0], [go, 3]], 10, 0.4, 0.3);
  // the held shrug stays alive: a glance one way, then the other, and the question mark rocks
  const glance = pointing ? 1 : t < 14 ? 0 : [-1, -1, 0, 1, 1, 0][Math.floor((t - 14) / 6) % 6];
  const rock = [0, 8, 0, -8][Math.floor(t / 4) % 4];
  return (
    <Paper>
      <Label text="OUR ANSWER" />
      <Cam dur={dur} push={0.045} focus={[920, 600]}>
        <Sheet w={1920} h={1080} id="idea-room" boil={1.6}>
          <Room floor={880} rail={600} />
          <g transform="translate(96 960) scale(0.85)"><Plant /></g>
          <g transform="translate(900 250) scale(0.95)"><Clock turns={0.12 + Math.floor(t / 12) / 60} /></g>
        </Sheet>
        <Sheet w={1920} h={1080} id="idea">
          <g transform={`translate(436 1020) rotate(${lean})`}>
            <Owner armL={armL} armR={armR} mouth={pointing ? "grin" : "o"} brows={pointing ? "flat" : "up"} look={glance} />
          </g>
          {!pointing && <SG at={4} x={546} y={380}><g transform={`rotate(${rock} 26 0)`}><text fontFamily={F.block} fontSize={90} fill={C.orange} stroke={C.ink} strokeWidth={4} style={{ paintOrder: "stroke" }}>?</text></g></SG>}
          <SG at={at} x={1330} y={640} mode="drop" anchor={420} h={380}><Sign lines={["LET NATURE", "DECIDE."]} w={760} /></SG>
          {/* nature's candidates hop in under the sign as it lands, and cheer */}
          <SG at={welcome} x={1130} y={960} s={0.5} mode="hop"><Bot kind="watcher" armL={wave(t, 0, -80, -50)} armR={-60} mouth="grin" eyes="happy" badge="$" /></SG>
          <SG at={welcome + 4} x={1530} y={965} s={0.48} mode="hop"><Bot kind="swapper" armL={-60} armR={wave(t, 4, -80, -50)} mouth="grin" badge="$" /></SG>
          <SG at={welcome + 8} x={1750} y={975} s={0.45} mode="hop"><Bot kind="reader" armL={60} armR={wave(t, 2, -80, -50)} mouth="smile" eyes="happy" badge="$" /></SG>
        </Sheet>
      </Cam>
    </Paper>
  );
};

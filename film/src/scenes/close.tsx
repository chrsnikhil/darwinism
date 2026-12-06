import React from "react";
import { C, F } from "../style";
import { Paper } from "../lib/paper";
import { Line, Reg, SG, Sheet, Slam, TypeOn } from "../lib/ink";
import { ease, rand, useTwos } from "../lib/twos";
import { Cam, entrance, keyed, LAND, wave } from "../lib/motion";
import { REPO, type SceneProps } from "../script";
import race from "../race.json";
import { Bot, Grave } from "../parts/cast";
import { Mark, Receipt, Ribbon, Stamp, Sunburst } from "../parts/props";
import { Iris, Label, LiveFull, TitleRule } from "../parts/frame";

type Snap = { at: number; price: number; lead: number; best: number; dead: number; alive: number; gen: number };
const RACE = race as Snap[];
const LAST = RACE[RACE.length - 1];
/** the headline number: the colony's average lead over just holding at the end of the recording */
export const RESULT_TEXT = `${LAST.lead >= 0 ? "+" : ""}${(LAST.lead * 100).toFixed(1)}%`;

const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const day = (at: number) => { const d = new Date(at * 1000); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };

/** 3:14 the real colony over one replayed week: its average lead over holding, births and deaths */
export const Result: React.FC<SceneProps> = ({ seg, cue, dur }) => {
  const t = useTwos();
  const t0 = RACE[0].at;
  const t1 = LAST.at;
  const X = (at: number) => 170 + ((at - t0) / (t1 - t0)) * 1290;
  const lo = Math.min(-0.015, ...RACE.map((r) => r.lead));
  const hi = Math.max(0.04, ...RACE.map((r) => r.lead));
  const Y = (v: number) => 760 - ((v - lo) / (hi - lo)) * 440;
  const pLo = Math.min(...RACE.map((r) => r.price));
  const pHi = Math.max(...RACE.map((r) => r.price));
  const PY = (p: number) => 740 - ((p - pLo) / (pHi - pLo)) * 410;
  const s0 = cue[0] ?? 6;
  const len = (cue[2] ?? 160) - s0;
  const count = (f: number) => Math.max(2, Math.ceil(ease(Math.floor(f / 3) * 3, s0, len) * RACE.length));
  const n = count(t);
  const shown = RACE.slice(0, n);
  // the frame each point of the line is first drawn, so the births and deaths on it can land then
  const appear = React.useMemo(() => {
    const a: number[] = RACE.map(() => Infinity);
    for (let f = 0; f <= s0 + len + 3; f++) for (let i = 0; i < count(f); i++) if (a[i] === Infinity) a[i] = f;
    return a;
  }, [s0, len]);
  const events: { x: number; kind: "death" | "birth"; at: number }[] = [];
  for (let i = 1; i < n; i++) {
    const d = RACE[i].dead - RACE[i - 1].dead;
    const b = RACE[i].alive - RACE[i - 1].alive + d;
    for (let k = 0; k < d + b; k++) events.push({ x: X(RACE[i].at) + k * 30, kind: k < d ? "death" : "birth", at: appear[i] + k * 2 });
  }
  // the rider bobs on its board, rocking with the swell
  const bob = [0, -5, -8, -5][Math.floor(t / 2) % 4];
  const rock = [0, -4, 0, 4][Math.floor(t / 4) % 4];
  const days = RACE.filter((r, i) => i > 0 && day(r.at) !== day(RACE[i - 1].at));
  const rain = cue[3] ?? 230;
  const slips = ["BIRTH", "TRADE", "DEATH", "TRADE", "BIRTH", "TRADE", "DEATH", "TRADE"];
  return (
    <Paper>
      <Label text={seg.label} />
      <Cam dur={dur} push={0.03} focus={[1560, 560]} hits={[cue[2] ?? 160]} amp={16}>
      <Sheet w={1920} h={1080} id="result">
        <Line d={`M 150 290 L 150 800 L 1480 800`} sw={7} />
        <Line d={`M ${RACE.map((r) => `${X(r.at)} ${PY(r.price)}`).join(" L ")}`} sw={4} stroke={C.teal} opacity={0.3} />
        <text x={1492} y={PY(LAST.price) + 10} fontFamily={F.title} fontSize={34} fill={C.teal} letterSpacing={1}>HBAR</text>
        <Line d={`M 150 ${Y(0)} L 1480 ${Y(0)}`} sw={5} dash="14 12" stroke={C.tealDeep} />
        <text x={170} y={Y(0) - 18} fontFamily={F.title} fontSize={36} fill={C.tealDeep} letterSpacing={2}>JUST HOLDING</text>
        {days.map((r) => <text key={r.at} x={X(r.at)} y={846} textAnchor="middle" fontFamily={F.title} fontSize={34} fill={C.ink}>{day(r.at)}</text>)}
        <Line d={`M ${shown.map((r) => `${X(r.at)} ${Y(r.lead)}`).join(" L ")}`} sw={11} stroke={C.orange} />
        {events.map((e, i) => {
          // graves drop in, babies hop in, as the line reaches them
          const en = entrance(t, e.at + LAND, e.kind === "death" ? "drop" : "hop");
          if (!en) return null;
          return (
            <g key={i} transform={`translate(${e.x} ${792 + en.y * 50}) scale(0.2) scale(${en.sx} ${en.sy})`}>{e.kind === "death" ? <Grave /> : <Bot kind="baby" eyes="happy" mouth="grin" armL={-50} armR={-50} seed={200 + i * 13} />}</g>
          );
        })}
        <g transform={`translate(${X(shown[n - 1].at)} ${Y(shown[n - 1].lead) - 6 + bob}) scale(0.24) rotate(${rock})`}>
          <Bot kind="watcher" mouth="grin" eyes="happy" armL={70} armR={-70} badge="$" />
        </g>
        {t >= rain && slips.map((sl, i) => {
          // each slip flutters down, swinging side to side, and settles with a last rock when it lands
          const k = t - rain - i * 4;
          if (k < 0) return null;
          const land = 840 - i * 30;
          const fall = -120 + k * 48;
          const down = Math.ceil((land + 120) / 48);
          const landed = k >= down;
          const y = Math.min(land, fall);
          const swing = landed ? 0 : Math.sin(k * 0.45 + i * 2);
          const settle = landed ? ([7, -4, 2][Math.floor((k - down) / 2)] ?? 0) : swing * 20;
          return <g key={i} transform={`translate(${1720 + (rand(i) - 0.5) * 120 + swing * 34} ${y}) rotate(${(rand(i * 3) - 0.5) * 30 + settle}) scale(0.8)`}><Receipt title={sl} /></g>;
        })}
        <g transform="translate(1180 905)">
          <g transform="scale(0.2)"><Bot kind="baby" eyes="happy" mouth="grin" armL={-50} armR={-50} /></g>
          <text x={26} y={-10} fontFamily={F.title} fontSize={34} fill={C.ink} letterSpacing={1}>A BIRTH</text>
          <g transform="translate(170 0) scale(0.2)"><Grave /></g>
          <text x={198} y={-10} fontFamily={F.title} fontSize={34} fill={C.ink} letterSpacing={1}>A DEATH</text>
        </g>
        <SG at={cue[4] ?? 280} x={1710} y={470}><Stamp text="ON-CHAIN" size={56} rot={-10} color={C.tealDeep} /></SG>
      </Sheet>
      <Slam at={cue[2] ?? 160} x={180} y={196} size={170} color={C.orange} shadow={C.ink} rot={-4} anchor="left">{RESULT_TEXT}</Slam>
      <Slam at={(cue[2] ?? 160) + 6} x={640} y={170} anchor="left" size={52} panel={C.cream} color={C.ink} shadow="" panelRot={-2}>THE AVERAGE AGENT VS. JUST HOLDING</Slam>
      <Slam at={(cue[2] ?? 160) + 12} x={636} y={244} anchor="left" font={F.type} size={26} color={C.ink} shadow="" spacing={2}>REAL HBAR PRICES, {day(t0)} - {day(t1)} 2026, REPLAYED</Slam>
      </Cam>
    </Paper>
  );
};

export const Wide: React.FC<SceneProps> = ({ seg }) => <LiveFull live={seg.live!} label={seg.label} />;

/** 3:27 the mark in front of a wavy ribbon; the tagline builds word by word */
export const End: React.FC<SceneProps> = ({ cue, dur }) => {
  const t = useTwos();
  return (
    <Paper>
      <Cam dur={dur} push={0.04} focus={[960, 520]} hits={[cue[3] ?? 100]} amp={8}>
      <Sheet w={1920} h={1080} id="end-bg" boil={0}>
        <Sunburst cx={960} cy={440} spin={Math.floor(t / 3) * 0.15} opacity={0.6} />
      </Sheet>
      </Cam>
      <TitleRule color={C.tealDeep} />
      <Cam dur={dur} push={0.04} focus={[960, 520]} hits={[cue[3] ?? 100]} amp={8}>
      <Sheet w={1920} h={1080} id="end">
        <SG at={2} x={960} y={420}><Ribbon w={1300} text="THE|COLONY" at={[21, 79]} size={64} wave={wave(t, 0, 0, 1)} /></SG>
        <SG at={cue[0] ?? 4} x={960} y={470} s={1.15}><Mark hits={[cue[1] ?? 40, cue[2] ?? 70, cue[3] ?? 100]} /></SG>
      </Sheet>
      <Slam at={cue[1] ?? 40} x={538} y={856} size={150} color={C.cream} shadow={C.ink} spacing={4}>EVOLVE.</Slam>
      <Slam at={cue[2] ?? 70} x={938} y={856} size={150} color={C.cream} shadow={C.ink} spacing={4}>EARN.</Slam>
      <Slam at={cue[3] ?? 100} x={1358} y={856} size={150} color={C.orange} shadow={C.ink} spacing={4} rot={-3}>OR ELSE.</Slam>
      </Cam>
    </Paper>
  );
};

/** 3:33 the Watcher winks; what it is built on */
export const Credits: React.FC<SceneProps> = ({ dur }) => {
  const iris = dur - 12;
  const t = useTwos();
  // it drops in, then winks with a tilt of the head and waves
  const armR = t < 36 ? keyed(t, [[0, 70], [28, -60]], 8, 0.15, 0.15) : wave(t - 36, 0, -70, -35);
  const tilt = keyed(t, [[0, 0], [28, -6], [50, 0]], 8, 0.2, 0.2);
  return (
    <Paper tone={C.teal} blotch={C.tealDeep}>
      <TitleRule />
      <Cam dur={dur} push={0.03} focus={[1300, 560]}>
      <Sheet w={1920} h={1080} id="credits">
        <SG at={6} x={430} y={960} s={1.5} mode="hop">
          <Reg k={0.75}><Bot kind="watcher" eyes={t >= 30 && t < 50 ? "wink" : "open"} mouth="grin" armL={70} armR={armR} badge="$1,000" tilt={tilt} seed={5} /></Reg>
        </SG>
      </Sheet>
      <Slam at={8} x={820} y={330} font={F.type} size={46} color={C.cream} shadow="" anchor="left" spacing={10}>BUILT ON</Slam>
      <Slam at={12} x={817} y={460} size={112} color={C.cream} shadow={C.orange} anchor="left" spacing={3}>HEDERA · ENS · BLOXCHAIN</Slam>
      <div style={{ position: "absolute", left: 820, top: 590 }}>
        <TypeOn at={18} cps={72} text={REPO} style={{ fontFamily: F.type, fontSize: 46, color: C.mustard }} />
      </div>
      <Slam at={34} x={820} y={720} font={F.script} size={70} color={C.cream} shadow={C.ink} anchor="left" rot={-3}>an ETHGlobal Agentic Markets entry</Slam>
      </Cam>
      <Iris at={iris} len={10} cx={430} cy={560} />
    </Paper>
  );
};

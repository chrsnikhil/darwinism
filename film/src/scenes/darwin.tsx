import React from "react";
import { C, F } from "../style";
import { Paper } from "../lib/paper";
import { ell, Ink, Line, rrect, SG, Sheet, Slam } from "../lib/ink";
import { useTwos } from "../lib/twos";
import { Cam, keyed } from "../lib/motion";
import type { SceneProps } from "../script";
import { Bot, Darwin, Finch, Grave } from "../parts/cast";
import { Helix, Origin, Room, Stamp, Trophy } from "../parts/props";
import { Label } from "../parts/frame";

/** a hard seed, the kind only a thick beak can crack */
const Seed: React.FC<{ cracked?: boolean }> = ({ cracked }) =>
  cracked ? (
    <g><Ink d="M -18 0 Q -20 -22 -2 -24 L -4 0 Z" fill={C.brown} sw={4} off={[2, 2]} /><Ink d="M 4 0 L 6 -24 Q 22 -20 20 0 Z" fill={C.brown} sw={4} off={[2, 2]} /></g>
  ) : (
    <Ink d={ell(0, -12, 16, 13)} fill={C.brown} sw={4} off={[2, 2]} />
  );

/** a finch's idle: mostly still, now and then a quick peck-peck, each bird on its own clock */
const idlePeck = (t: number, i: number) => {
  const c = (Math.floor(t / 2) + i * 5) % 14;
  return c === 6 || c === 8 ? 16 : c === 7 ? 3 : 0;
};

/** a finch taking off, `g` frames in: a crouch, then away on an accelerating climb, wings beating on twos */
const takeoff = (g: number, dx: [number, number], dy: [number, number]) => {
  const k = Math.max(0, g - 2);
  return {
    x: dx[0] * k + dx[1] * k * k,
    y: g < 2 ? 6 : -(dy[0] * k + dy[1] * k * k),
    squash: g < 2 ? "scale(1.06 0.9)" : "",
    wing: g < 2 ? -10 : Math.floor(g / 2) % 2 ? 50 : -25,
  };
};

/** 0:46 Darwin explained it in 1859: the finch with the right beak eats and has chicks */
export const DarwinScene: React.FC<SceneProps> = ({ seg, cue, dur }) => {
  const t = useTwos();
  const branch = cue[1] ?? 60;
  const eat = cue[2] ?? 120;
  const chicks = cue[3] ?? 170;
  const rest = cue[4] ?? 210;
  const gone = Math.max(0, t - rest);
  const fall = Math.max(0, t - eat + 14);
  const seeds = [1220, 1460, 1700];
  // Darwin takes out his glass and raises it to the branch as it appears; he leans in to watch the thick beak eat
  const lift = branch - 4;
  const armR = keyed(t, [[0, 40], [lift, -18]], 10, 0.15, 0.12);
  // the thick beak winds back and strikes the seed: CRACK
  const strike = t >= eat + 2 && t < eat + 4 ? -6 : t >= eat + 4 && t < eat + 8 ? 20 : idlePeck(t, 0);
  const thin = takeoff(gone, [4, 0.7], [4, 0.3]);
  const long = takeoff(gone, [5, 0.75], [3, 0.25]);
  const beg = Math.floor(t / 4) % 2;
  // before the finches: he glances down at his book as it lands, back at us, then over to the branch
  const book = (cue[0] ?? 6) + 10;
  const look = t >= lift ? 1 : t >= book + 2 && t < book + 22 ? -1 : 0;
  return (
    <Paper>
      <Label text={seg.label} />
      <Cam dur={dur} push={0.035} focus={[1000, 560]}>
      <Sheet w={1920} h={1080} id="darwin-room" boil={1.6}>
        <Room floor={900} outdoor />
        {/* the finches' tree: a trunk at the frame's edge, its crown off the top */}
        <Ink d="M 1820 1000 C 1840 800 1850 640 1838 420 C 1830 260 1850 120 1870 -60 L 2040 -60 L 2040 1000 Z" fill={C.brown} sw={7} off={[8, 6]} />
        <Line d="M 1860 900 q 10 -60 4 -120 M 1880 600 q 8 -50 0 -110" sw={4} opacity={0.5} />
        {/* the crown stirs in the breeze: a few pixels one way and back, held on the slow beat */}
        <g transform={`translate(${[0, 3, 5, 3, 0, -2][Math.floor(t / 10) % 6]} 0) rotate(${[0, 0.4, 0.7, 0.4, 0, -0.3][Math.floor(t / 10) % 6]} 1900 -60)`}>
          <Ink d="M 1600 -60 C 1560 40 1640 120 1720 90 C 1740 170 1860 190 1900 120 C 1960 160 2060 120 2040 -60 Z" fill={C.swapper} sw={6} off={[8, 6]} />
          <Ink d="M 1690 -60 C 1680 10 1740 50 1790 30 C 1820 80 1900 70 1920 20 L 1930 -60 Z" fill={C.mint} sw={5} off={[5, 4]} />
        </g>
      </Sheet>
      <Sheet w={1920} h={1080} id="darwin">
        <g transform={`translate(470 1010) scale(0.95) rotate(${keyed(t, [[0, 0], [eat - 8, 3], [rest, 0]], 10, 0.3, 0.3)})`}>
          <Darwin armR={armR} armL={85} look={look} brows={t >= eat ? "up" : "flat"} glass={t >= lift} />
        </g>
        <SG at={(cue[0] ?? 6) + 10} x={190} y={790} rot={-8}><Origin s={0.95} /></SG>
        {/* the branch and its three finches, each born with a different beak */}
        {/* slammed about the branch's own middle, not the corner of the frame */}
        <SG at={branch} x={1425} y={520}><g transform="translate(-1425 -520)">
          <Line d="M 1890 520 C 1600 500 1300 550 960 530" sw={20} stroke={C.brown} />
          <Line d="M 1530 508 q 40 -40 90 -46" sw={10} stroke={C.brown} />
          <g transform="translate(1220 528) scale(1.4)"><Finch beak="thick" eyes={t >= eat ? "happy" : "open"} peck={t >= eat - 14 ? strike : idlePeck(t, 0)} /></g>
          {gone < 30 && <g transform={`translate(${1460 + thin.x} ${518 + thin.y}) scale(1.4) ${thin.squash}`}><Finch beak="thin" grey={t >= rest} peck={t >= rest ? 0 : idlePeck(t, 1)} wing={t >= rest ? thin.wing : 0} /></g>}
          {gone < 30 && <g transform={`translate(${1700 + long.x} ${512 + long.y}) scale(1.4) ${long.squash}`}><Finch beak="long" grey={t >= rest} peck={t >= rest ? 0 : idlePeck(t, 2)} wing={t >= rest ? long.wing : 0} /></g>}
        </g></SG>
        <SG at={branch + 4} x={1230} y={340}><text textAnchor="middle" fontFamily={F.type} fontSize={34} fill={C.ink} letterSpacing={2}>THICK BEAK</text></SG>
        <SG at={branch + 8} x={1470} y={340}><text textAnchor="middle" fontFamily={F.type} fontSize={34} fill={C.ink} letterSpacing={2} opacity={gone > 6 ? 0.35 : 1}>THIN</text></SG>
        <SG at={branch + 12} x={1720} y={340}><text textAnchor="middle" fontFamily={F.type} fontSize={34} fill={C.ink} letterSpacing={2} opacity={gone > 8 ? 0.35 : 1}>LONG</text></SG>
        {/* hard seeds drop to each beak: only the thick one cracks its seed; the others' fall away */}
        {t >= eat - 14 && seeds.map((x, i) => {
          const beakY = 455;
          const y = i === 0 ? Math.min(beakY, 120 + fall * 40) : 120 + fall * 40 + Math.max(0, fall - 8) * fall * 2;
          if (y > 1100) return null;
          return <g key={x} transform={`translate(${x + 110} ${y}) rotate(${i === 0 ? 0 : Math.max(0, fall - 8) * 14})`}><Seed cracked={i === 0 && t >= eat + 6} /></g>;
        })}
        {t >= eat + 6 && t < eat + 30 && (
          <SG at={eat + 6} x={1250} y={650}><text textAnchor="middle" fontFamily={F.block} fontSize={56} fill={C.orange} stroke={C.ink} strokeWidth={4} style={{ paintOrder: "stroke" }}>CRACK!</text></SG>
        )}
        {/* and has chicks: a nest at the end of the branch */}
        <SG at={chicks} x={1040} y={540} mode="drop" anchor={20} h={200}>
          <g transform="translate(-40 -30) scale(0.75)"><Finch beak="thick" eyes="happy" peck={beg ? -14 : 0} /></g>
          <g transform="translate(40 -26) scale(0.7)"><Finch beak="thick" eyes="happy" flip peck={beg ? 0 : -14} /></g>
          <Ink d="M -110 -20 C -100 30 100 30 110 -20 Z" fill={C.brown} sw={5} off={[4, 3]} />
          <Line d="M -90 -6 L 90 -10 M -70 8 L 76 6" sw={3} opacity={0.5} />
        </SG>
      </Sheet>
      <Slam at={cue[0] ?? 6} x={700} y={172} size={200} color={C.orange} shadow={C.ink} rot={-4}>1859</Slam>
      <Slam at={(cue[0] ?? 6) + 8} x={720} y={292} font={F.script} size={72} color={C.teal} shadow={C.cream} rot={-4}>Mr. Charles Darwin</Slam>
      <Slam at={rest + 6} x={1560} y={720} size={84} panel={C.cream} color={C.ink} shadow="" panelRot={2}>THE REST DON'T.</Slam>
      </Cam>
    </Paper>
  );
};

/** one line of the recipe card: an ingredient and what it means in the colony */
const Ingredient: React.FC<{ n: number; word: string; means: string; icon: React.ReactNode }> = ({ n, word, means, icon }) => (
  <g>
    <Ink d={ell(0, 0, 34)} fill={C.orange} sw={5} off={[4, 3]} />
    <text y={15} textAnchor="middle" fontFamily={F.block} fontSize={40} fill={C.cream}>{n}</text>
    <text x={70} y={18} fontFamily={F.title} fontSize={92} fill={C.ink} letterSpacing={3}>{word}</text>
    <text x={72} y={66} fontFamily={F.type} fontSize={31} fill={C.ink}>{means}</text>
    <g transform="translate(980 0)">{icon}</g>
  </g>
);

/** 1:40 Darwin's recipe: variation, inheritance, selection; the colony has all three, so it evolves */
export const Recipe: React.FC<SceneProps> = ({ seg, cue, dur }) => {
  const t = useTwos();
  const a = cue[0] ?? 6;
  const b = cue[1] ?? 90;
  const at = (i: number) => Math.round(a + (b - a) * (0.32 + i * 0.22));
  return (
    <Paper>
      <Label text={seg.label} />
      <Cam dur={dur} push={0.035} focus={[960, 520]} hits={[cue[2] ?? 130]} amp={16}>
      <Sheet w={1920} h={1080} id="recipe">
        {/* an index card from the kitchen drawer */}
        <g transform="translate(260 150) rotate(-1)">
          <Ink d={rrect(0, 0, 1400, 760, 12)} fill="#FBF6EC" sw={7} off={[14, 12]} />
          <Line d="M 0 130 L 1400 130" sw={5} stroke={C.red} />
          {Array.from({ length: 6 }, (_, i) => <Line key={i} d={`M 0 ${230 + i * 100} L 1400 ${230 + i * 100}`} sw={2} stroke={C.teal} opacity={0.35} />)}
          <text x={60} y={98} fontFamily={F.script} fontSize={86} fill={C.teal}>Darwin's</text>
          <text x={430} y={102} fontFamily={F.title} fontSize={104} fill={C.ink} letterSpacing={8}>RECIPE</text>
          {t < b && <text x={1340} y={92} textAnchor="end" fontFamily={F.type} fontSize={26} fill={C.ink}>SERVES: ONE COLONY</text>}
          <SG at={at(0)} x={90} y={250}>
            <Ingredient n={1} word="VARIATION" means="no two agents are born alike" icon={
              <g transform="translate(0 74) scale(0.36)">
                <g transform="translate(-260 0)"><Bot kind="watcher" armL={70} armR={70} /></g>
                <Bot kind="reader" armL={70} armR={70} />
                <g transform="translate(260 0)"><Bot kind="swapper" armL={70} armR={70} /></g>
              </g>
            } />
          </SG>
          <SG at={at(1)} x={90} y={440}>
            <Ingredient n={2} word="INHERITANCE" means="a child is born with its parent's DNA" icon={
              <g>
                <g transform="translate(-70 -74) scale(0.36)"><Helix h={420} twist={Math.floor(t / 4) * 0.25} /></g>
                <g transform="translate(70 74) scale(0.38)"><Bot kind="baby" eyes="happy" mouth="grin" armL={-40} armR={-40} /></g>
              </g>
            } />
          </SG>
          <SG at={at(2)} x={90} y={630}>
            <Ingredient n={3} word="SELECTION" means="the market decides who lives" icon={
              <g>
                <g transform="translate(-70 66) scale(0.55)"><Trophy /></g>
                <g transform="translate(70 72) scale(0.48)"><Grave /></g>
              </g>
            } />
          </SG>
        </g>
        <SG at={b} x={1452} y={212}><Stamp text="THE COLONY|HAS ALL THREE" size={30} rot={-5} color={C.tealDeep} /></SG>
      </Sheet>
      <Slam at={cue[2] ?? 130} x={960} y={540} size={170} panel={C.orange} color={C.cream} shadow={C.ink} rot={-3} spacing={4}>SO IT EVOLVES.</Slam>
      </Cam>
    </Paper>
  );
};

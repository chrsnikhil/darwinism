import React from "react";
import { C, F } from "../style";
import { Paper } from "../lib/paper";
import { ell, Ink, Line, rrect, SG, Sheet, Slam } from "../lib/ink";
import { useTwos } from "../lib/twos";
import { Cam, keyed, wave } from "../lib/motion";
import type { SceneProps } from "../script";
import { Bot } from "../parts/cast";
import { Brain, Bubble, Clock, Coin, Frame, Gavel, Helix, Piggy, Room, Stamp, ThinkTree } from "../parts/props";
import { ChapterCard, Label, Proof, Split } from "../parts/frame";

/** a gene's tag: a big name and what it means, joined to the helix */
const Gene: React.FC<{ name: string; means: string; color: string }> = ({ name, means, color }) => (
  <g>
    <Line d="M -82 30 L 0 30" sw={5} dash="4 8" />
    <Ink d={rrect(0, 0, 382, 122, 12)} fill={color} sw={5} off={[6, 5]} />
    <text x={20} y={56} fontFamily={F.title} fontSize={60} fill={C.cream} letterSpacing={2}>{name}</text>
    <text x={21} y={102} fontFamily={F.body} fontWeight={600} fontSize={35} fill={C.cream}>{means}</text>
  </g>
);

/** 0:44 every agent is born with DNA; and the founders arrive on the desk */
export const Dna: React.FC<SceneProps> = ({ seg, cue: all }) => {
  const t = useTwos();
  const cue = all.slice(1);
  const twist = Math.floor(t / 4) * 0.25;
  const helixIn = keyed(t, [[0, 0], [cue[0] ?? 6, 1]], 12, 0, 0.08);
  const earn = cue[4] ?? 230;
  return (
    <Split live={seg.live!} plaque={seg.plaque!} label={seg.label} powerOn fig="FIG. 1|Born with DNA">
      <Sheet w={840} h={680} id="dna">
        <g transform="translate(140 610) scale(1.05)">
          {/* it points out each gene as it is named, then throws its arm up on "earn a living" */}
          <Bot kind="watcher" armL={70} armR={keyed(t, [[0, 30], [(cue[1] ?? 60) - 2, -47], [(cue[2] ?? 120) - 2, -26], [(cue[3] ?? 170) - 2, 6], [earn - 2, -40]], 10, 0.15, 0.15)} mouth={t >= earn ? "grin" : "smile"} look={1} badge="$1,000" jolt={earn + 4} />
        </g>
        <g transform={`translate(340 ${110 + (1 - helixIn) * 600})`} opacity={helixIn > 0 ? 1 : 0}><Helix h={460} twist={twist} /></g>
        <SG at={cue[0] ?? 6} x={340} y={70}><text textAnchor="middle" fontFamily={F.block} fontSize={64} fill={C.orange} stroke={C.ink} strokeWidth={4} style={{ paintOrder: "stroke" }}>DNA</text></SG>
        <SG at={cue[1] ?? 60} x={414} y={118}><Gene name="TRIGGER" means="how big a move it waits for" color={C.teal} /></SG>
        <SG at={cue[2] ?? 120} x={414} y={262}><Gene name="SIZE" means="how much it bets" color={C.orange} /></SG>
        <SG at={cue[3] ?? 170} x={414} y={406}><Gene name="TREND" means="follow the crowd, or not" color={C.tealDeep} /></SG>
        <SG at={cue[4] ?? 230} x={566} y={600}><Stamp text="MUST EARN A LIVING" size={30} rot={-5} color={C.orangeDeep} /></SG>
      </Sheet>
    </Split>
  );
};

/** the chapter card's Watcher: it pops up with its arms down, then strikes its pose (left arm a beat first) */
const Hero: React.FC<{ armL?: number; armR?: number; hold?: React.ReactNode; mouth?: "grin" | "smile" }> = ({ armL = 60, armR = -60, hold, mouth = "grin" }) => {
  const t = useTwos();
  return (
    <Bot kind="watcher" armL={keyed(t, [[0, 75], [20, armL]], 10, 0.15, 0.15)} armR={keyed(t, [[0, 75], [23, armR]], 10, 0.15, 0.15)} mouth={mouth} badge="$1,000" hold={hold} />
  );
};

/** the baby on the family card, waving once it is up */
const WavingBaby: React.FC = () => {
  const t = useTwos();
  return <Bot kind="baby" eyes="happy" mouth="grin" armL={60} armR={t < 26 ? keyed(t, [[0, 60], [20, -40]], 8) : wave(t - 26, 0, -60, -20)} />;
};

/** chapter one's Watcher flips its coin: the hand dips, flicks, and the coin spins up and back into it */
const TOSS = 33;
const FlippedCoin: React.FC = () => {
  const t = useTwos();
  const k = t - TOSS;
  if (k < 0 || k >= 14) return <Coin s={1.2} />;
  const y = -k * (14 - k) * 4.2;
  return <g transform={`translate(0 ${y}) scale(${Math.max(0.15, Math.abs(Math.cos(k * 0.9)))} 1)`}><Coin s={1.2} /></g>;
};
const TossingHero: React.FC = () => {
  const t = useTwos();
  const armR = keyed(t, [[0, 75], [23, -20], [TOSS - 3, 0], [TOSS, -46], [TOSS + 14, -10], [TOSS + 18, -20]], 6, 0.1, 0.15);
  return <Bot kind="watcher" armL={keyed(t, [[0, 75], [20, 60]], 10, 0.15, 0.15)} armR={armR} mouth={t >= TOSS && t < TOSS + 14 ? "o" : "grin"} look={t >= TOSS && t < TOSS + 14 ? 1 : 0} badge="$1,000" hold={<FlippedCoin />} />;
};
export const Ch1: React.FC<SceneProps> = () => <ChapterCard n={1} title="A LIVING" hero={<TossingHero />} />;
/** chapter two's Watcher throws both arms up, then pumps its fists, the arms out of step */
const Champion: React.FC = () => {
  const t = useTwos();
  if (t < 34) return <Hero armL={-70} armR={-70} />;
  return <Bot kind="watcher" armL={wave(t, 0, -84, -58)} armR={wave(t, 8, -84, -58)} mouth="grin" eyes={Math.floor(t / 16) % 2 ? "happy" : "open"} badge="$1,000" />;
};
export const Ch2: React.FC<SceneProps> = () => <ChapterCard n={2} title="SURVIVAL OF THE FITTEST" hero={<Champion />} />;
export const Ch3: React.FC<SceneProps> = () => (
  <ChapterCard n={3} backdrop={<g transform="translate(1420 150)"><ThinkTree /></g>} title="YOUR FAMILY NAME" hero={<g><Hero armR={10} /><g transform="translate(-175 0)"><WavingBaby /></g></g>} />
);
/** chapter four's Watcher raises a gavel and brings it down twice: order, order */
const Judge: React.FC = () => {
  const t = useTwos();
  const armR = keyed(t, [[0, 75], [23, -72], [34, 20], [40, -72], [46, 20], [52, -66]], 6, 0.2, 0.1);
  const struck = (t >= 36 && t < 40) || (t >= 48 && t < 52);
  return <Bot kind="watcher" armL={keyed(t, [[0, 75], [20, 60]], 10, 0.15, 0.15)} armR={armR} mouth={struck ? "o" : "smile"} eyes={struck ? "closed" : "open"} brows={t >= 30 ? "cross" : "none"} badge="$1,000" jolt={t >= 48 ? 48 : t >= 36 ? 36 : 18} hold={<Gavel angle={armR} />} />;
};
export const Ch4: React.FC<SceneProps> = () => <ChapterCard n={4} title="THE LAW" hero={<Judge />} />;

/** 1:00 rule one: a thousand-dollar book; rule two: pay your rent, every tick */
export const PiggyScene: React.FC<SceneProps> = ({ cue, dur }) => {
  const t = useTwos();
  const rentFrom = (cue[2] ?? 120) + 8;
  const paid = Math.max(0, Math.floor((t - rentFrom) / 14));
  const k = (t - rentFrom) % 14;
  const fast = t >= (cue[3] ?? 180);
  // a coin turns over in the air (drawn on twos), and the box gives a little as each one lands
  const flip = Math.max(0.3, Math.abs(Math.cos((k / 2) * 1.1)));
  const take = t >= rentFrom + 12 && k < 2 ? "scale(1.04 0.95)" : "";
  // the piggy's tail curls and uncurls; the Watcher shows off its book, then points up at "real HBAR prices"
  const wag = [0, 14, 22, 14, 0, -8][Math.floor(t / 4) % 6];
  const prices = cue[1] ?? 70;
  const showArm = keyed(t, [[0, 20], [prices - 4, -38], [prices + 26, 10]], 8, 0.15, 0.15);
  return (
    <Paper>
      <Label text="§ 1 · THE RULES OF A LIVING" />
      <Cam dur={dur} push={0.035} focus={[900, 600]}>
      <Sheet w={1920} h={1080} id="piggy-room" boil={1.6}>
        <Room floor={770} rail={500} />
        {/* on the wall between the rules: the office's framed price chart, going up */}
        <g transform="translate(960 300)">
          <Frame w={270} h={200}>
            <Line d="M -100 60 L -100 -62 M -100 60 L 104 60" sw={3} />
            <Line d="M -94 44 L -60 30 L -36 40 L -6 4 L 18 14 L 48 -24 L 70 -14 L 96 -52" sw={7} stroke={C.orange} />
          </Frame>
        </g>
      </Sheet>
      <Slam at={cue[0] ?? 4} x={500} y={190} size={96} panel={C.teal} color={C.cream} shadow={C.ink} panelRot={-2}>RULE No. 1</Slam>
      <Slam at={cue[2] ?? 120} x={1420} y={190} size={96} panel={C.orange} color={C.cream} shadow={C.ink} panelRot={2}>RULE No. 2</Slam>
      <Sheet w={1920} h={1080} id="piggy">
        <SG at={(cue[0] ?? 4) + 6} x={560} y={800} mode="drop"><g transform={t >= rentFrom && k < 2 ? "scale(0.97 1.04)" : undefined}><Piggy label="$1,000" wag={wag} /></g></SG>
        <SG at={(cue[0] ?? 4) + 14} x={190} y={940} s={0.75} mode="hop">
          {/* a little flinch each time a coin of rent leaves its book */}
          <g transform={t >= rentFrom && k < 2 ? "scale(1.03 0.96)" : undefined}>
            <Bot kind="watcher" armL={70} armR={showArm} look={t < rentFrom ? 1 : 0} mouth="grin" badge={`$${(1000 - paid * 0.02).toFixed(2)}`} health={1 - paid * 0.04} jolt={t >= rentFrom ? rentFrom + paid * 14 : undefined} />
          </g>
        </SG>
        <SG at={cue[1] ?? 70} x={560} y={850}>
          <Ink d={rrect(-250, -10, 500, 70, 10)} fill={C.cream} sw={5} />
          <text y={38} textAnchor="middle" fontFamily={F.type} fontSize={30} fill={C.ink}>AT REAL HBAR PRICES</text>
        </SG>
        <SG at={(cue[2] ?? 120) + 4} x={1420} y={800} mode="drop">
          <g transform={take}>
            <Ink d="M -150 0 L -150 -220 L 150 -220 L 150 0 Z" fill={C.tealDeep} sw={6} off={[8, 6]} />
            <Ink d={rrect(-60, -236, 120, 18, 8)} fill={C.ink} sw={0} off={[0, 0]} />
            <path d={rrect(-60, -236, 120, 18, 8)} fill={C.ink} />
            <text y={-72} textAnchor="middle" fontFamily={F.title} fontSize={110} fill={C.cream} letterSpacing={4}>RENT</text>
          </g>
        </SG>
        {t >= rentFrom && k < 12 && (
          <g transform={`translate(${700 + (k / 12) * 720} ${560 - Math.sin((k / 12) * Math.PI) * 260}) scale(${flip} 1)`}><Coin s={1.3} label="¢" /></g>
        )}
        <SG at={cue[3] ?? 180} x={1720} y={420}><Clock turns={fast ? t / 10 : 0} /></SG>
      </Sheet>
      <Slam at={cue[3] ?? 180} x={1430} y={884} size={110} color={C.orange} shadow={C.ink} rot={-3}>EVERY TICK.</Slam>
      </Cam>
    </Paper>
  );
};

/** 1:10 the counter on its chest is its life */
export const Badge: React.FC<SceneProps> = ({ seg, cue }) => {
  const t = useTwos();
  const up = cue[1] ?? 80;
  const down = cue[2] ?? 150;
  let v = 1007 - Math.floor(t / 4) * 0.02;
  if (t >= up) v = Math.min(1034, 1006 + (t - up) * 0.5);
  if (t >= down) v = Math.max(912, 1034 - (t - down) * 2.4);
  const h = Math.max(0.05, Math.min(1, (v - 850) / 200));
  const red = t >= down;
  const good = t >= up && !red;
  const ring = red ? C.red : good ? C.swapper : C.mustard;
  const circ = 2 * Math.PI * 104;
  const armL = keyed(t, [[0, 70], [down, 40]], 8, 0.2, 0.15);
  const armR = keyed(t, [[0, 70], [up - 2, -60], [down, 70]], 10, 0.15, 0.15);
  return (
    <Split live={seg.live!} plaque={seg.plaque!} label={seg.label} powerOn fig="FIG. 2|The life counter">
      <Sheet w={840} h={680} id="badge">
        <g transform="translate(220 660) scale(1.4)">
          <Bot kind="watcher" armL={armL} armR={armR} eyes={red ? "wide" : "open"} brows={red ? "worried" : "none"} mouth={red ? "wobble" : good ? "grin" : "smile"} look={1} badge={`$${Math.round(v)}`} health={h} jolt={red ? down : up} />
        </g>
        <Line d="M 290 470 L 470 330 M 290 500 L 470 520" sw={4} dash="6 10" />
        <g transform="translate(600 410)">
          <Ink d={ell(0, 0, 130)} fill={C.cream} sw={8} off={[10, 8]} />
          <circle r={104} fill="none" stroke={ring} strokeWidth={22} strokeDasharray={`${circ * h} ${circ}`} transform="rotate(-90)" strokeLinecap="round" />
          <text y={22} textAnchor="middle" fontFamily={F.title} fontSize={84} fill={red ? C.red : C.ink}>${v.toFixed(0)}</text>
          <text y={66} textAnchor="middle" fontFamily={F.type} fontSize={27} fill={C.ink}>USD</text>
        </g>
        <SG at={(cue[0] ?? 6) + 16} x={600} y={210}><text textAnchor="middle" fontFamily={F.block} fontSize={52} fill={C.orange} stroke={C.ink} strokeWidth={4} style={{ paintOrder: "stroke" }}>ITS LIFE</text></SG>
        {/* plus and minus drawn as inked bars, the same weight (Bungee's hyphen was a sliver beside its plus) */}
        {good && <SG at={up} x={772} y={272}><Ink d="M -9 -30 H 9 V -9 H 30 V 9 H 9 V 30 H -9 V 9 H -30 V -9 H -9 Z" fill={C.swapper} sw={5} off={[4, 3]} /></SG>}
        {red && <SG at={down} x={772} y={272}><Ink d="M -30 -9 H 30 V 9 H -30 Z" fill={C.red} sw={5} off={[4, 3]} /></SG>}
        {red && Math.floor(t / 4) % 2 === 0 && <g transform="translate(330 140)"><path d="M 0 0 q -10 18 0 26 q 10 -8 0 -26 Z" fill={C.watcher} stroke={C.ink} strokeWidth={3} /></g>}
      </Sheet>
    </Split>
  );
};

/** 1:18 genes propose, an AI brain confirms, shrinks or vetoes, and explains */
export const BrainScene: React.FC<SceneProps> = ({ seg, cue }) => {
  const t = useTwos();
  const c1 = cue[1] ?? 70;
  const verdicts = ["OK", "SMALLER", "VETO"];
  const vi = t >= c1 + 8 ? Math.min(2, Math.floor((t - c1 - 8) / 16)) : -1;
  // the proposal waits for an answer: the bubble bobs and the arrow jabs at the brain
  const bob = [0, -4, 0, 3][Math.floor(t / 6) % 4];
  const jab = t < c1 ? [0, 0, 5, 9, 4, 0][Math.floor(t / 2) % 6] : 0;
  // the brain shakes its head as each verdict is stamped, hardest on the veto
  const k = vi >= 0 ? t - (c1 + 8 + vi * 16) : -1;
  const shake = k >= 0 && k < 8 ? [-5, 4, -2, 1][Math.floor(k / 2)] * (vi === 2 ? 1.6 : 1) : 0;
  return (
    <Split live={seg.live!} plaque={seg.plaque!} label={seg.label} fig="FIG. 3|The brain's veto">
      <Sheet w={840} h={680} id="brain">
        <SG at={cue[0] ?? 6} x={110} y={60} s={0.42}><Helix h={420} twist={Math.floor(t / 4) * 0.25} /></SG>
        <SG at={(cue[0] ?? 6) + 10} x={200} y={60 + bob}>
          <Bubble w={250} h={110} tail="left"><text x={125} y={72} textAnchor="middle" fontFamily={F.title} fontSize={62} fill={C.ink}>BUY 25%?</text></Bubble>
        </SG>
        <SG at={(cue[0] ?? 6) + 16} x={470 + jab} y={130 + jab * 0.57}><Line d="M 0 0 L 70 40" sw={6} /><path d="M 70 40 l -26 2 l 12 -22 Z" fill={C.ink} /></SG>
        <SG at={c1} x={650} y={300} s={0.85}><g transform={`rotate(${shake} 0 -60)`}><Brain lit={vi >= 0} flick={Math.floor(t / 4) % 2 === 1} /></g></SG>
        {vi >= 0 && <SG at={c1 + 8 + vi * 16} x={650} y={380}><Stamp text={verdicts[vi]} size={44} rot={-6 + vi * 5} color={vi === 2 ? C.red : vi === 1 ? C.orangeDeep : C.teal} /></SG>}
        <SG at={(cue[2] ?? 150) + 2} x={120} y={660} s={0.95} mode="hop"><Bot kind="watcher" armL={70} armR={t >= (cue[2] ?? 150) + 8 ? [-30, -44, -30, -22][Math.floor(t / 6) % 4] : -30} mouth={t >= (cue[2] ?? 150) + 8 && [1, 0, 1, 1, 0, 0][Math.floor(t / 4) % 6] ? "o" : "smile"} look={1} badge="$1,012" /></SG>
        <SG at={(cue[2] ?? 150) + 4} x={250} y={440}>
          <Bubble w={560} h={140} tail="left">
            <text x={28} y={58} fontFamily={F.body} fontWeight={700} fontSize={40} fill={C.ink}>"HBAR fell 2.4% in 4 hours.</text>
            <text x={28} y={106} fontFamily={F.body} fontWeight={700} fontSize={40} fill={C.ink}>My genes say: buy the dip."</text>
          </Bubble>
        </SG>
      </Sheet>
    </Split>
  );
};

/** 1:28 the receipts on HashScan */
export const Hashscan: React.FC<SceneProps> = ({ seg, cue }) => (
  <Proof live={seg.live!} label={seg.label} exhibit="EXHIBIT A: HASHSCAN"
    points={[
      { text: "ITS OWN HEDERA ACCOUNT", at: cue[1] ?? 70 },
      { text: "RENT UNDER A SPENDING CAP IT SIGNED", at: cue[2] ?? 120 },
      { text: "EVERY DECISION ON THE PUBLIC LOG", at: cue[3] ?? 190 },
    ]} />
);

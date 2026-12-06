import React from "react";
import { C, F } from "../style";
import { Paper } from "../lib/paper";
import { ell, Ink, Line, Reg, rrect, SG, Sheet, Slam } from "../lib/ink";
import { ease, rand, useTwos } from "../lib/twos";
import { Cam, jump, JUMP_LAND, keyed, wave } from "../lib/motion";
import type { SceneProps } from "../script";
import { Bot, Ghost, Grave } from "../parts/cast";
import { Armchair, Bindle, Clock, Coin, Confetti, Helix, Room, Stamp, Trophy } from "../parts/props";
import { Label, Split } from "../parts/frame";

/** 1:42 the agent against its lazy twin, on a scoreboard */
/** the agent's lead over its twin, in percent, at frame `t` */
const leadAt = (t: number, thrive: number, fall: number) => {
  let lead = 0.4 + Math.sin(t / 9) * 0.3;
  if (t >= thrive) lead = 0.4 + ease(t, thrive, 18) * 1.7 + (t >= thrive + 18 ? [0, 0.1, 0, -0.1][Math.floor(t / 8) % 4] : 0);
  if (t >= fall) lead = 2.1 - ease(t, fall, 30) * 8.1;
  return lead;
};

export const Twin: React.FC<SceneProps> = ({ seg, cue, dur }) => {
  const t = useTwos();
  const thrive = cue[2] ?? 140;
  const fall = cue[3] ?? 200;
  const lead = leadAt(t, thrive, fall);
  // the first drawing on which it is in the red
  let redAt = fall + 40;
  for (let f = fall; f < fall + 40; f += 2) if (leadAt(f, thrive, fall) < -3) { redAt = f; break; }
  // working away (a 4-drawing cycle), then a jump for joy with both arms up, then the fright
  const up = thrive - 2;
  // once it has landed it pumps its fists (the arms out of step) until the fall
  const pumping = t >= up + 14 && t < redAt;
  const armL = pumping ? wave(t, 0, -84, -56) : keyed(t, [[0, 40], [up, -70], [redAt, 40]], 8, 0.15, 0.15);
  const armR = t < up ? wave(t, 0, 20, 60) : t >= redAt + 10 ? wave(t, 0, 20, 60) : pumping ? wave(t, 8, -84, -56) : keyed(t, [[0, 40], [up, -70], [redAt, 40]], 8, 0.15, 0.15);
  const hop = jump(t, up, 70);
  // the twin snoozes: its chest rises and falls
  const breath = Math.floor(t / 12) % 2 ? 1.015 : 1;
  const twin = 1021;
  const mine = twin * (1 + lead / 100);
  const red = lead < -3;
  const needle = -70 + Math.max(0, Math.min(1, (lead + 6) / 9)) * 140;
  return (
    <Paper>
      <Label text={seg.label} />
      <Cam dur={dur} push={0.03} focus={[1450, 640]}>
      <Sheet w={1920} h={1080} id="twin-room" boil={1.6}><Room floor={800} /></Sheet>
      <Sheet w={1920} h={1080} id="twin">
        {/* the scoreboard */}
        <g transform="translate(960 348)">
          <Line d="M -400 200 L -400 482 M 400 200 L 400 482" sw={14} stroke={C.brown} />
          <Ink d={rrect(-640, -240, 1280, 440, 26)} fill={C.tealDeep} sw={8} off={[12, 10]} />
          <text y={-170} textAnchor="middle" fontFamily={F.title} fontSize={70} fill={C.cream} letterSpacing={4}>THE AGENT    vs.    ITS LAZY TWIN</text>
          <Ink d={rrect(-590, -120, 400, 150, 14)} fill={C.ink} sw={4} off={[0, 0]} />
          <path d={rrect(-590, -120, 400, 150, 14)} fill="#0A2E2A" />
          <text x={-390} y={-7} textAnchor="middle" fontFamily={F.title} fontSize={110} fill={red ? C.red : C.mint}>${mine.toFixed(0)}</text>
          <path d={rrect(190, -120, 400, 150, 14)} fill="#0A2E2A" stroke={C.ink} strokeWidth={4} />
          <text x={390} y={-7} textAnchor="middle" fontFamily={F.title} fontSize={110} fill={C.cream}>${twin}</text>
          {/* the lead gauge */}
          <g transform="translate(0 110)">
            <path d="M -150 0 A 150 150 0 0 1 150 0" fill="none" stroke={C.cream} strokeWidth={26} />
            <path d="M -150 0 A 150 150 0 0 1 -106 -106" fill="none" stroke={C.red} strokeWidth={26} />
            <path d="M 106 -106 A 150 150 0 0 1 150 0" fill="none" stroke={C.swapper} strokeWidth={26} />
            <Line d={`M 0 0 L ${Math.sin((needle * Math.PI) / 180) * 130} ${-Math.cos((needle * Math.PI) / 180) * 130}`} sw={9} stroke={C.orange} />
            <circle r={14} fill={C.ink} />
            <text y={62} textAnchor="middle" fontFamily={F.title} fontSize={56} fill={red ? C.red : C.cream}>{lead >= 0 ? "+" : ""}{lead.toFixed(1)}%</text>
          </g>
        </g>
        {/* our agent, busy */}
        <g transform={`translate(330 1030) scale(0.9) ${hop}`}>
          <Bot kind="watcher" armL={armL} armR={armR} eyes={red ? "wide" : "open"} brows={red ? "worried" : "none"} mouth={red ? "wobble" : t >= thrive ? "grin" : "smile"} look={1} badge={`$${mine.toFixed(0)}`} health={red ? 0.25 : 0.8} jolt={red ? redAt : up + JUMP_LAND} />
        </g>
        {/* the twin, who bought and did nothing */}
        <g transform="translate(1600 1040) scale(0.85)">
          <Armchair />
          <g transform={`translate(0 -70) scale(0.9) scale(1 ${breath})`}>
            <Bot kind="watcher" armL={95} armR={95} eyes="closed" mouth="smile" badge={`$${twin}`} seed={77} />
            <path d={rrect(-62, -275, 54, 36, 12)} fill={C.ink} />
            <path d={rrect(8, -275, 54, 36, 12)} fill={C.ink} />
            <Line d="M -8 -260 L 8 -260" sw={5} />
          </g>
        </g>
      </Sheet>
      <Slam at={cue[1] ?? 70} x={1590} y={612} size={54} panel={C.cream} color={C.ink} shadow="" panelRot={3}>BOUGHT. DID NOTHING.</Slam>
      {t < fall && <Slam at={thrive} x={300} y={618} size={110} color={C.swapper} shadow={C.ink} rot={-6}>THRIVE!</Slam>}
      <Slam at={fall + 26} x={960} y={720} size={90} panel={C.red} color={C.cream} shadow={C.ink} panelRot={-2}>6% BEHIND</Slam>
      </Cam>
    </Paper>
  );
};

/** 1:52 ...and you're out: a stamp on the forehead, then a tiny grave */
export const Out: React.FC<SceneProps> = ({ seg }) => {
  const t = useTwos();
  if (t < 30) {
    // it shivers, then the stamp comes down: OUTCOMPETED
    const shiver = t < 6 ? 0 : Math.floor(t / 2) % 2 ? 5 : -5;
    // the stamp comes down on it: squashed for a drawing, back up past itself, settled
    const hit = [[1.08, 0.9], [0.96, 1.05], [1.02, 0.99]][Math.floor((t - 6) / 2)] ?? [1, 1];
    return (
      <Paper tone={C.mustard} blotch="#C29A2C">
        <Cam dur={30} push={0} hits={[6]} amp={18}>
          <Sheet w={1920} h={1080} id="out-a">
            <g transform={`translate(${960 + shiver} 1350) scale(2.6) scale(${t >= 6 ? hit[0] : 1} ${t >= 6 ? hit[1] : 1})`}>
              <Reg k={0.45}><Bot kind="swapper" eyes="wide" brows="worried" mouth="o" armL={70} armR={70} badge="$1,026" health={0.2} jolt={6} blinks={false} /></Reg>
              {t >= 12 && <g transform={`translate(64 ${-258 + Math.min(40, (t - 12) * 3)})`}><path d="M 0 0 q -10 18 0 26 q 10 -8 0 -26 Z" fill={C.cream} stroke={C.ink} strokeWidth={3} /></g>}
            </g>
            <SG at={6} x={960} y={600} s={1}><Stamp text="OUTCOMPETED" size={78} rot={-9} /></SG>
          </Sheet>
        </Cam>
      </Paper>
    );
  }
  // the gravestone comes down with a thud; then the ghost rises out of it, swaying as it goes
  const thud = 34;
  const k = Math.max(0, t - thud - 2);
  const sway = Math.sin(k / 4) * 18;
  const lean = Math.sin(k / 4 + 1.2) * 5;
  return (
    <Paper>
      {/* back in the room: the section's label returns, where it sits in every room */}
      <Label text={seg.label} />
      <Cam dur={60} push={0} hits={[thud]} amp={8}>
        <Sheet w={1920} h={1080} id="out-room" boil={1.6}>
          <Room floor={780} rail={520} />
          {/* a wreath on the wall, for the departed */}
          <g transform="translate(1390 330) scale(0.9)">
            <Ink d={ell(0, 0, 92)} fill={C.swapper} sw={6} off={[7, 5]} />
            <Ink d={ell(0, 0, 50)} fill={C.paper} sw={5} off={[0, 0]} />
            {Array.from({ length: 10 }, (_, i) => {
              const a = (i / 10) * Math.PI * 2;
              return <Line key={i} d={`M ${Math.cos(a) * 58} ${Math.sin(a) * 58} q ${Math.cos(a + 1) * 14} ${Math.sin(a + 1) * 14} ${Math.cos(a) * 26} ${Math.sin(a) * 26}`} sw={4} stroke={C.ink} opacity={0.6} />;
            })}
            <Ink d="M -30 70 L -52 150 L -30 136 L -16 156 L 0 84 Z" fill={C.red} sw={5} off={[3, 3]} />
            <Ink d="M 30 70 L 52 150 L 30 136 L 16 156 L 0 84 Z" fill={C.red} sw={5} off={[3, 3]} />
            <Ink d={ell(0, 80, 22, 16)} fill={C.red} sw={5} off={[3, 3]} />
          </g>
        </Sheet>
        <Sheet w={1920} h={1080} id="out-b">
          <SG at={thud} x={960} y={820} mode="drop" h={260}><Grave size={1.3} name="swapper-b326" /></SG>
          {t >= thud + 2 && <g transform={`translate(${960 + sway} ${560 - k * 6}) rotate(${lean})`} opacity={Math.max(0, 1 - k / 26)}><Ghost wave={Math.floor(k / 4) % 2} /></g>}
        </Sheet>
      </Cam>
    </Paper>
  );
};

/** the rally, real: HBAR's 2-hourly closes, 25 Sep 18:00 - 28 Sep 18:00 UTC, flat, then +39% in a day (colony/data/study-history.json) */
const RALLY = [0.0930, 0.0942, 0.0940, 0.0956, 0.0949, 0.0943, 0.0936, 0.0943, 0.0938, 0.0941, 0.0934, 0.0952, 0.0941, 0.0933, 0.0930, 0.0935, 0.0931, 0.0932, 0.0938, 0.0957, 0.0949, 0.0947, 0.0943, 0.0933, 0.0940, 0.0949, 0.0949, 0.0958, 0.0965, 0.0951, 0.0974, 0.0969, 0.1120, 0.1174, 0.1202, 0.1257, 0.1297];

/** 1:56 real HBAR history replayed: some ride the rally, some sell too early */
export const Rally: React.FC<SceneProps> = ({ seg, cue }) => {
  const t = useTwos();
  const start = cue[0] ?? 6;
  const end = cue[3] ?? 190;
  const shown = Math.max(2, Math.floor(ease(Math.floor(t / 3) * 3, start, end - start + 10) * RALLY.length));
  const X = (i: number) => 80 + (i / 36) * 640;
  const Y = (p: number) => 600 - ((p - 0.088) / 0.042) * 470;
  const pts = RALLY.slice(0, shown).map((p, i) => `${X(i)} ${Y(p)}`);
  const tip = { x: X(shown - 1), y: Y(RALLY[shown - 1]) };
  const early = 14;
  // the early seller: a start of surprise (it pops up off the line for two drawings), then the fall
  const sold = cue[2] ?? 120;
  const k = t - sold;
  const fallY = k < 4 ? -[12, 18][Math.floor(Math.max(0, k) / 2)] : Math.min(84, (k - 4) * 6);
  const fallR = k < 4 ? -6 : Math.min(40, (k - 4) * 3);
  return (
    <Split live={seg.live!} plaque={seg.plaque!} label={seg.label} powerOn fig="FIG. 4|Ride it, or sell too early">
      <Sheet w={840} h={680} id="rally">
        <Line d="M 80 70 L 80 600 L 760 600" sw={6} />
        {[0.09, 0.1, 0.11, 0.12].map((p) => (
          <g key={p}><Line d={`M 72 ${Y(p)} L 760 ${Y(p)}`} sw={2} opacity={0.3} /><text x={68} y={Y(p) + 11} textAnchor="end" fontFamily={F.title} fontSize={32} fill={C.ink}>{p.toFixed(2)}</text></g>
        ))}
        <text x={90} y={644} fontFamily={F.title} fontSize={34} fill={C.ink} letterSpacing={1}>HBAR, 25-28 SEP 2026</text>
        <Line d={`M ${pts.join(" L ")}`} sw={9} stroke={C.orange} />
        <SG at={start} x={180} y={120} s={0.6}><Clock turns={t / 8} /></SG>
        <SG at={start + 4} x={260} y={130}><text fontFamily={F.title} fontSize={34} fill={C.ink}>2 HRS A TICK</text></SG>
        {t >= (cue[1] ?? 70) && (
          <g transform={`translate(${tip.x} ${tip.y - 10 + [0, -3, -5, -3][Math.floor(t / 2) % 4]}) scale(0.32) rotate(${-8 + [0, -3, 0, 3][Math.floor(t / 4) % 4]})`}>
            <Ink d="M -150 0 Q 0 30 150 0 L 140 20 Q 0 50 -140 20 Z" fill={C.mustard} sw={8} />
            <Bot kind="watcher" armL={-30} armR={-10} mouth="grin" eyes="happy" badge="$" />
          </g>
        )}
        <SG at={cue[1] ?? 70} x={440} y={110}><text fontFamily={F.block} fontSize={40} fill={C.swapper} stroke={C.ink} strokeWidth={3} style={{ paintOrder: "stroke" }}>RIDES IT</text></SG>
        {t >= (cue[2] ?? 120) && shown > early && (
          <g transform={`translate(${X(early) - 20} ${Y(RALLY[early]) + 40 + fallY}) scale(0.3) rotate(${fallR})`}>
            <Bot kind="reader" eyes="wide" brows="worried" mouth="o" armL={Math.floor(t / 2) % 2 ? -110 : -80} armR={Math.floor(t / 2) % 2 ? -80 : -110} badge="$" />
          </g>
        )}
        {/* a callout, as the handbook annotates its charts: the label up in the clear, a dashed leader down to where it sold */}
        <SG at={cue[2] ?? 120} x={100} y={300}>
          <text fontFamily={F.block} fontSize={34} fill={C.red} stroke={C.ink} strokeWidth={3} style={{ paintOrder: "stroke" }}>SOLD TOO EARLY</text>
          <Line d={`M 150 16 L ${X(early) - 106} ${Y(RALLY[early]) - 316}`} sw={4} dash="6 9" />
        </SG>
        <SG at={end} x={610} y={540}><Stamp text="END OF SEASON" size={36} rot={-8} color={C.tealDeep} /></SG>
      </Sheet>
    </Split>
  );
};

/** 2:08 the season's winner has a child; the worst trader makes room */
export const Birth: React.FC<SceneProps> = ({ seg, cue }) => {
  const t = useTwos();
  const born = cue[0] ?? 6;
  const leave = cue[3] ?? 160;
  const walk = Math.max(0, t - leave);
  // the winner jumps for joy as its child arrives; the child bursts out and cheers
  const joy = jump(t, born + 4, 50);
  const cheer = t >= born + 8;
  // the loser trudges off: contact, passing (up), contact, passing
  const w = Math.floor(walk / 2) % 4;
  return (
    <Split live={seg.live!} plaque={seg.plaque!} label={seg.label} fig="FIG. 5|The winner's reward">
      <Sheet w={840} h={680} id="birth">
        <g transform="translate(220 640)">
          <Ink d="M -120 0 L -120 -150 L 120 -150 L 120 0 Z" fill={C.orange} sw={6} off={[8, 6]} />
          <text y={-50} textAnchor="middle" fontFamily={F.block} fontSize={90} fill={C.cream} stroke={C.ink} strokeWidth={4} style={{ paintOrder: "stroke" }}>1</text>
          <g transform={`translate(0 -150) scale(0.95) ${joy}`}>
            <Bot kind="watcher" armL={t >= born + 24 ? [70, 58, 70, 78][Math.floor(t / 8) % 4] : 70} armR={t >= born + 24 ? [-80, -96, -80, -72][Math.floor(t / 8) % 4] : -80} mouth="grin" eyes={t >= born + 24 && Math.floor(t / 16) % 3 === 2 ? "open" : "happy"} badge="$1,031" hold={<g transform="translate(-4 20) scale(0.5)"><Trophy /></g>} jolt={born + 4 + JUMP_LAND} />
          </g>
        </g>
        {t >= born && <g transform="translate(440 360)"><Confetti t={t - born} n={30} spread={260} /></g>}
        <SG at={born} x={440} y={640} s={1.15} mode="hop" h={300}><Bot kind="baby" color={t >= (cue[2] ?? 110) ? "#3F8FC9" : undefined} eyes="happy" mouth="grin" armL={cheer ? wave(t, 4, -80, -40) : -50} armR={cheer ? wave(t, 0, -80, -40) : -50} /></SG>
        <SG at={cue[1] ?? 60} x={440} y={110}>
          <Ink d={rrect(-120, -40, 240, 70, 10)} fill={C.cream} sw={5} />
          <text y={10} textAnchor="middle" fontFamily={F.title} fontSize={44} fill={C.ink}>HALF ITS BOOK</text>
        </SG>
        <SG at={(cue[1] ?? 60) + 2} x={350} y={180}><Coin s={0.8} /></SG>
        <SG at={(cue[1] ?? 60) + 4} x={530} y={180}><Coin s={0.8} /></SG>
        <SG at={(cue[1] ?? 60) + 14} x={700} y={130} s={0.3}><Helix h={420} twist={Math.floor(t / 4) * 0.25} /></SG>
        <SG at={cue[2] ?? 110} x={640} y={310}><Stamp text="+ A MUTATION" size={28} rot={8} color={C.tealDeep} /></SG>
        {t >= leave && (
          <g transform={`translate(${680 + walk * 2} ${640 + [0, -4, 0, -4][w]}) scale(0.5)`}>
            <Bot kind="reader" grey armL={[40, 52, 64, 52][w]} armR={-60} stride={[0.7, 0, -0.7, 0][w]} mouth="frown" eyes="open" brows="worried" badge="$" hold={<Bindle />} tilt={4} />
          </g>
        )}
        <SG at={leave + 4} x={690} y={420}><text textAnchor="middle" fontFamily={F.block} fontSize={34} fill={C.red} stroke={C.ink} strokeWidth={3} style={{ paintOrder: "stroke" }}>MAKES ROOM</text></SG>
      </Sheet>
    </Split>
  );
};

/**
 * A true story from race 8 (colony/data/race8-report.txt): swapper-427a, a founder, finished 19.6%
 * ahead of just holding over the replayed September rally, won a season by 9.4%, and had two
 * children; its first, swapper-4ef7, finished 13.1% ahead too.
 */
export const Story: React.FC<SceneProps> = ({ seg, cue, dur }) => {
  const t = useTwos();
  const [c0, c1, c2, c3] = [cue[0] ?? 4, cue[1] ?? 40, cue[2] ?? 150, cue[3] ?? 210];
  const cheer = t >= c2 + 4;
  const armL = cheer ? wave(t, 0, -84, -56) : keyed(t, [[0, 40], [c1 + 6, -20]], 8, 0.15, 0.15);
  const armR = cheer ? wave(t, 6, -84, -56) : 40;
  return (
    <Paper>
      <Label text={seg.label} />
      <Cam dur={dur} push={0.03} focus={[760, 640]}>
        <Sheet w={1920} h={1080} id="story-room" boil={1.6}><Room floor={850} /></Sheet>
        <Sheet w={1920} h={1080} id="story">
          {/* the founder, with its trophy once it has won its season */}
          <SG at={c1} x={520} y={850} s={1.15} mode="hop">
            <Bot kind="swapper" armL={armL} armR={armR} mouth="grin" eyes={cheer ? "happy" : "open"} badge="+19.6%" health={0.95} />
          </SG>
          <SG at={c2} x={300} y={500} s={0.9}><Trophy /></SG>
          <SG at={c1 + 4} x={440} y={940}>
            <text textAnchor="middle" fontFamily={F.body} fontWeight={700} fontSize={42} fill={C.ink}>swapper-427a · a founder</text>
          </SG>
          {/* its two children */}
          <SG at={c2 + 14} x={800} y={850} s={0.62} mode="hop"><Bot kind="baby" color={C.swapper} armL={t >= c3 ? -70 : 50} armR={50} mouth="smile" eyes="happy" badge={t >= c3 ? "+13.1%" : ""} health={0.9} /></SG>
          <SG at={c2 + 22} x={960} y={850} s={0.55} mode="hop"><Bot kind="baby" color={C.swapper} armL={50} armR={-30} mouth="smile" badge="" health={0.7} /></SG>
          <SG at={c2 + 18} x={930} y={940}>
            <text textAnchor="middle" fontFamily={F.body} fontWeight={700} fontSize={30} fill={C.ink}>its children: 4ef7 · d064</text>
          </SG>
          {t >= c2 && t < c2 + 40 && <g transform="translate(560 420)"><Confetti t={t - c2} n={46} spread={420} seed={8} /></g>}
          <SG at={c0} x={1480} y={250}><Stamp text="TRUE STORY|RACE 8" size={56} rot={-6} color={C.red} /></SG>
          <SG at={c2 + 6} x={300} y={300}><Stamp text="WON A SEASON|+9.4%" size={40} rot={-5} color={C.orangeDeep} /></SG>
        </Sheet>
        <Slam at={c1 + 14} x={1450} y={470} size={190} color={C.orange} shadow={C.ink} spacing={2}>+19.6%</Slam>
        <Slam at={c1 + 22} x={1450} y={600} font={F.title} size={58} color={C.ink} spacing={3}>AHEAD OF JUST HOLDING</Slam>
        {t >= c3 && <Slam at={c3 + 6} x={1450} y={680} font={F.title} size={48} color={C.tealDeep} spacing={3}>ITS CHILD: +13.1% TOO</Slam>}
        <div style={{ position: "absolute", left: 1130, width: 640, top: 712, textAlign: "center", fontFamily: F.type, fontSize: 19, letterSpacing: 1, color: C.ink, opacity: 0.85, lineHeight: 1.35 }}>
          PAPER BOOKS AT REAL HBAR PRICES, REPLAYED 25 SEP - 10 OCT,<br />AGAINST THE SAME MONEY JUST HELD
        </div>
      </Cam>
    </Paper>
  );
};

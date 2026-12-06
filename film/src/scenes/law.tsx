import React from "react";
import { C, F } from "../style";
import { Paper } from "../lib/paper";
import { ell, Ink, Line, Reg, rrect, SG, Sheet, Slam } from "../lib/ink";
import { useTwos } from "../lib/twos";
import { Cam, jump, JUMP_LAND, keyed, wave } from "../lib/motion";
import type { SceneProps } from "../script";
import { Bot } from "../parts/cast";
import { Plant, Podium, Room, Scroll, Stamp } from "../parts/props";
import { Label, Proof, Split } from "../parts/frame";

/** 2:24 every newborn gets a name, not a number: the HELLO sticker */
export const Names: React.FC<SceneProps> = ({ cue, dur }) => {
  const t = useTwos();
  const num = cue[1] ?? 50;
  const name = cue[2] ?? 90;
  // named: a little jump of delight, the arm up, and a wave
  const armR = t < name + 8 ? keyed(t, [[0, 60], [name - 2, -50]], 8, 0.15, 0.15) : wave(t - name - 8, 0, -70, -30);
  const tag = cue[0] ?? 6;
  const struck = num + 8;
  // before its name: a glance at the sticker as it lands, back to us, and over again
  const look = t >= name ? 0 : t < tag + 4 ? 0 : [1, 1, 1, 0, 1, 1][Math.floor((t - tag - 4) / 8) % 6];
  const eyes = t >= name ? "happy" : t >= struck ? "wide" : "open";
  const mouth = t >= name ? "grin" : t >= struck ? "o" : t >= num ? "flat" : "o";
  const brows = t >= name ? "none" : t >= num ? "worried" : "none";
  // the number struck out: a small start (it jumps back a step) before the name arrives
  const startle = t >= struck && t < name ? keyed(t, [[0, 0], [struck, -14]], 6, 0, 0.3) : 0;
  return (
    <Paper>
      <Label text="§ 3 · A NAME, NOT A NUMBER" />
      <Cam dur={dur} push={0.04} focus={[900, 620]}>
      <Sheet w={1920} h={1080} id="names-room" boil={1.6}>
        <Room floor={900} rail={640} />
        <g transform="translate(1720 985) scale(0.8)"><Plant /></g>
      </Sheet>
      <Sheet w={1920} h={1080} id="names">
        <g transform={`translate(${560 + startle} 990) scale(2) ${jump(t, name - 2, 40)}`}>
          <Reg k={0.6}><Bot kind="baby" eyes={eyes} mouth={mouth} brows={brows} look={look} armL={60} armR={armR} jolt={t >= name ? name - 2 + JUMP_LAND : struck} /></Reg>
        </g>
        <SG at={cue[0] ?? 6} x={1250} y={560}>
          <Line d="M -280 -230 L -560 -10" sw={4} />
          <Ink d={rrect(-300, -260, 600, 400, 30)} fill={C.red} sw={7} off={[10, 8]} />
          <text y={-180} textAnchor="middle" fontFamily={F.block} fontSize={84} fill={C.cream}>HELLO</text>
          <text y={-128} textAnchor="middle" fontFamily={F.type} fontSize={36} fill={C.cream}>my name is</text>
          <path d={rrect(-270, -100, 540, 210, 14)} fill="#FBF6EC" stroke={C.ink} strokeWidth={5} />
          {t >= num && t < name && <text y={40} textAnchor="middle" fontFamily={F.title} fontSize={120} fill={C.ink}>#4471</text>}
          {t >= num + 8 && t < name && <Line d="M -200 -60 L 200 80 M 200 -60 L -200 80" sw={14} stroke={C.red} />}
          {t >= name && <text y={36} textAnchor="middle" fontFamily={F.script} fontSize={96} fill={C.ink}>watcher-42ef</text>}
        </SG>
      </Sheet>
      {t < name && <Slam at={num + 8} x={1250} y={860} size={90} panel={C.cream} color={C.red} shadow="" panelRot={-2}>NOT A NUMBER.</Slam>}
      <Slam at={name} x={1250} y={860} size={110} panel={C.teal} color={C.cream} shadow={C.ink} panelRot={2}>A NAME.</Slam>
      </Cam>
    </Paper>
  );
};

/** one row of the nested name: a box, its part of the name, and who it is */
const NameRow: React.FC<{ y: number; x: number; name: string; who: string; kind: "watcher" | "reader" | "baby" | "none"; color: string }> = ({ y, x, name, who, kind, color }) => (
  <g transform={`translate(${x} ${y})`}>
    <Ink d={rrect(0, -44, 560 - x + 40, 88, 14)} fill={color} sw={5} off={[6, 5]} />
    {kind !== "none" && <g transform="translate(46 34) scale(0.2)"><Bot kind={kind === "baby" ? "baby" : kind} mouth="smile" armL={70} armR={70} /></g>}
    <text x={kind === "none" ? 24 : 90} y={12} fontFamily={F.body} fontWeight={700} fontSize={40} fill={C.cream}>{name}</text>
    <text x={560 - x + 30} y={76} textAnchor="end" fontFamily={F.type} fontSize={27} fill={C.ink} letterSpacing={1}>{who}</text>
  </g>
);

/** 2:30 on ENS, a child's name sits under its parent's: the tree is the namespace */
/** a branch of the family tree drawing itself on, drawing by drawing, from `at` */
const Branch: React.FC<{ d: string; len: number; at: number }> = ({ d, len, at }) => {
  const t = useTwos();
  if (t < at) return null;
  const u = Math.min(1, (Math.floor((t - at) / 2) + 1) / 3);
  return <path d={d} fill="none" stroke={C.ink} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${len * u} ${len}`} />;
};

export const Chart: React.FC<SceneProps> = ({ seg, cue }) => {
  const parent = (cue[0] ?? 4) + 14;
  const child = (cue[0] ?? 4) + 42;
  return (
  <Split live={seg.live!} plaque={seg.plaque!} label={seg.label} powerOn fig="FIG. 6|A name under its parent's">
    <Sheet w={840} h={680} id="chart">
      <Branch d="M 80 140 L 80 290 L 140 290" len={210} at={parent - 6} />
      <Branch d="M 140 290 L 140 440 L 200 440" len={210} at={child - 6} />
      <SG at={cue[0] ?? 4} x={40} y={100}><g transform="translate(-40 -100)"><NameRow y={100} x={40} name="agentoscolony.eth" who="THE COLONY" kind="none" color={C.tealDeep} /></g></SG>
      <SG at={parent} x={100} y={250}><g transform="translate(-100 -250)"><NameRow y={250} x={100} name="reader-6cdc" who="THE PARENT" kind="reader" color={C.reader} /></g></SG>
      <SG at={child} x={160} y={400} mode="drop" anchor={44} h={24}><g transform="translate(-160 -400)"><NameRow y={400} x={160} name="reader-dd9d" who="THE CHILD" kind="baby" color={C.teal} /></g></SG>
      <SG at={cue[1] ?? 70} x={420} y={545}>
        <text textAnchor="middle" fontFamily={F.body} fontWeight={700} fontSize={36} fill={C.ink}>
          <tspan fill={C.teal}>reader-dd9d</tspan>.<tspan fill={C.reader}>reader-6cdc</tspan>.<tspan fill={C.tealDeep}>agentoscolony.eth</tspan>
        </text>
      </SG>
      <SG at={(cue[1] ?? 70) + 8} x={420} y={612}><Stamp text="THE TREE IS THE NAMESPACE" size={31} rot={-3} color={C.orangeDeep} /></SG>
    </Sheet>
  </Split>
  );
};

/** 2:36 the name on chain */
export const Ens: React.FC<SceneProps> = ({ seg, cue }) => (
  <Proof live={seg.live!} label={seg.label} exhibit="EXHIBIT B: THE ENS APP"
    points={[
      { text: "AN ERC-8004 IDENTITY", at: cue[0] ?? 6 },
      { text: "WHERE TO REACH IT", at: cue[1] ?? 60 },
      { text: "HOW TO PAY IT: X402", at: cue[2] ?? 100 },
    ]} />
);

/** 2:45 agents are clever: one takes the podium with a motion */
export const PodiumScene: React.FC<SceneProps> = ({ cue, dur }) => {
  const t = useTwos();
  const clever = cue[1] ?? 30;
  const motion = cue[2] ?? 70;
  const heads = [180, 420, 1500, 1740];
  // the hand goes up with the motion; the scroll unrolls past its length and springs back
  const raised = keyed(t, [[0, 70], [motion - 4, -55]], 10, 0.2, 0.15);
  // after the hand is up, it beats out the speech: a small jab every few drawings
  const hand = t >= motion + 8 ? raised + [0, 10, 4, 0, 0, 10][Math.floor(t / 4) % 6] : raised;
  const talking = t >= clever && [1, 0, 1, 1, 0, 0][Math.floor(t / 4) % 6] === 1;
  const flick = Math.floor(t / 4) % 2;
  const unroll = keyed(t, [[0, 0], [motion, 1]], 8, 0, 0.1);
  return (
    <Paper>
      <Label text="§ 4 · THE LAW" />
      <Cam dur={dur} push={0.04} focus={[960, 560]}>
      <Sheet w={1920} h={1080} id="podium-stage" boil={1.6}>
        {/* the hall: two spotlights crossing on the speaker, a curved stage, its apron in deep teal */}
        <path d="M 330 -80 L 520 -80 L 1080 940 L 800 940 Z" fill={C.paperLight} opacity={0.6} />
        <path d="M 1400 -80 L 1590 -80 L 1120 940 L 840 940 Z" fill={C.paperLight} opacity={0.6} />
        <path d="M -300 780 L 2220 780 L 2220 1500 L -300 1500 Z" fill={C.paperDark} opacity={0.82} />
        <Line d="M -300 780 L 2220 780" sw={4} opacity={0.5} />
        <Ink d="M -300 880 Q 960 1040 2220 880 L 2220 1500 L -300 1500 Z" fill={C.tealDeep} sw={7} off={[0, 10]} />
      </Sheet>
      <Sheet w={1920} h={1080} id="podium">
        <g transform="translate(960 300)">
          <Ink d={rrect(-420, -160, 840, 130, 16)} fill={C.tealDeep} sw={7} off={[10, 8]} />
          <text y={-66} textAnchor="middle" fontFamily={F.title} fontSize={84} fill={C.cream} letterSpacing={8}>COLONY HALL</text>
        </g>
        <g transform="translate(960 720) scale(0.85)">
          <Bot kind="swapper" eyes={t >= clever ? "open" : "open"} brows={t >= clever ? "cross" : "none"} mouth={talking ? "o" : t >= clever ? "grin" : "smile"} look={t >= clever ? -1 : 0} armL={70} armR={hand} badge="$" jolt={clever} />
        </g>
        <g transform="translate(960 968)"><Podium label="THE MOTION" /></g>
        <SG at={clever} until={motion} x={1095} y={352}>
          <Ink d={ell(0, 0, 30, 38)} fill={C.mustard} sw={5} />
          <Line d="M -12 40 L 12 40 M -10 52 L 10 52" sw={5} />
          {/* the rays flicker, as a lit bulb does in the cartoons */}
          <Line d={flick ? "M -50 -46 L -30 -28 M 50 -46 L 30 -28 M 0 -70 L 0 -48" : "M -42 -38 L -30 -28 M 42 -38 L 30 -28 M 0 -60 L 0 -48"} sw={5} stroke={flick ? C.orange : C.ink} />
        </SG>
        {heads.map((x, i) => (
          <g key={x} transform={`translate(${x} ${1170 - (t >= motion && Math.floor((t + i * 6) / 6) % 2 ? 10 : 0)}) scale(0.9)`}>
            {/* a crowd, not four copies: each takes the motion its own way (one leans over to whisper, one frowns, one gasps, one fusses) */}
            <Bot kind={(["watcher", "reader", "watcher", "swapper"] as const)[i]} armL={70} armR={70} seed={101 + i * 37}
              {...[
                { mouth: t >= motion && Math.floor(t / 4) % 2 ? "o" : "smile", look: 1, brows: "up", tilt: t >= motion ? 6 : 0 },
                { mouth: t >= motion ? "flat" : "o", look: 1, brows: t >= motion ? "cross" : "none" },
                { mouth: "o", look: -1, brows: t >= motion ? "up" : "none" },
                { mouth: t >= motion ? "wobble" : "o", look: -1, brows: t >= motion ? "worried" : "none" },
              ][i] as Partial<React.ComponentProps<typeof Bot>>} />
          </g>
        ))}
        {t >= motion && (
          <g transform="translate(1340 420)">
            <Scroll lines={["MOTION:", "LOWER", "THE RENT"]} w={330} size={46} open={Math.max(0, unroll)} />
          </g>
        )}
      </Sheet>
      <Slam at={cue[0] ?? 4} x={300} y={520} size={150} color={C.orange} shadow={C.ink} rot={-6}>NOW.</Slam>
      </Cam>
    </Paper>
  );
};

/** one step of the law's journey */
const Step: React.FC<{ n: number; title: string; sub: string; icon: React.ReactNode }> = ({ n, title, sub, icon }) => (
  <g>
    <Ink d={ell(40, 0, 34)} fill={C.orange} sw={5} off={[4, 3]} />
    <text x={40} y={16} textAnchor="middle" fontFamily={F.block} fontSize={40} fill={C.cream}>{n}</text>
    <g transform="translate(150 0)">{icon}</g>
    <text x={240} y={4} fontFamily={F.title} fontSize={58} fill={C.ink} letterSpacing={2}>{title}</text>
    <text x={242} y={46} fontFamily={F.body} fontWeight={600} fontSize={31} fill={C.ink}>{sub}</text>
  </g>
);

/** 2:51 an agent proposes; the chain holds it; you approve; it applies everywhere */
export const Law: React.FC<SceneProps> = ({ seg, cue }) => {
  const t = useTwos();
  const pulse = Math.floor(t / 4) % 3;
  const held = (cue[1] ?? 60) + 10;
  const k = (t - held) % 30;
  const rattle = t >= held && k < 8 ? [-8, 8, -5, 4][Math.floor(k / 2)] : 0;
  // the law's path is drawn on ahead of it: from each step the dotted line creeps down toward the
  // next, arriving as that step lands (on twos), so the waits have somewhere to go
  const at = [cue[0] ?? 6, cue[1] ?? 60, cue[2] ?? 120, cue[3] ?? 190];
  const ys = [110, 260, 410, 560];
  let spine = 110;
  for (let i = 0; i < 3; i++) {
    if (t >= at[i + 1]) spine = ys[i + 1];
    else if (t >= at[i] + 6) spine = ys[i] + (ys[i + 1] - ys[i]) * 0.9 * Math.min(1, (Math.floor((t - at[i] - 6) / 2) * 2) / Math.max(2, at[i + 1] - at[i] - 6));
  }
  if (t >= at[3]) spine = 590;
  return (
    <Split live={seg.live!} plaque={seg.plaque!} label={seg.label} powerOn fig="FIG. 7|How a law changes">
      <Sheet w={840} h={680} id="law">
        {t >= at[0] && <Line d={`M 40 110 L 40 ${spine}`} sw={5} dash="6 10" />}
        <SG at={cue[0] ?? 6} x={0} y={110}>
          <Step n={1} title="PROPOSED" sub="rent 0.02 to 0.013: 'I am close to starving'" icon={<g transform="scale(0.32) translate(0 -40)"><Scroll lines={["LAW"]} w={200} size={60} /></g>} />
        </SG>
        <SG at={cue[1] ?? 60} x={0} y={260}>
          <Step n={2} title="HELD ON-CHAIN" sub="time-locked until the owner answers" icon={
            <g transform={`rotate(${rattle} 0 -40)`}><Ink d={rrect(-34, -14, 68, 54, 8)} fill={C.mustard} sw={5} /><Line d="M -20 -14 L -20 -34 Q 0 -60 20 -34 L 20 -14" sw={7} /></g>
          } />
        </SG>
        <SG at={cue[2] ?? 120} x={0} y={410}>
          <Step n={3} title="YOU SAY YES" sub="a pinch on the popup" icon={<g transform="scale(0.5)"><Stamp text="YES" size={60} rot={-10} color={C.swapper} /></g>} />
        </SG>
        <SG at={cue[3] ?? 190} x={0} y={560}>
          <Step n={4} title="EVERYWHERE AT ONCE" sub="every agent pays the new rent next tick" icon={
            <g>{[0, 1, 2].map((i) => <circle key={i} r={14 + ((i + pulse) % 3) * 14} fill="none" stroke={C.teal} strokeWidth={5} opacity={1 - ((i + pulse) % 3) * 0.3} />)}</g>
          } />
        </SG>
      </Sheet>
    </Split>
  );
};

/** 3:01 one tries to cheat: the Bloxchain account says no */
export const Cheat: React.FC<SceneProps> = ({ seg, cue }) => {
  const t = useTwos();
  const no = cue[2] ?? 150;
  const scribble = Math.floor(t / 4) % 2;
  // DENIED: it jumps out of its skin, arms flung up; the vault wheel spins shut
  const fright = jump(t, no, 60);
  const lock = keyed(t, [[0, 0], [no, 60]], 8, 0.25, 0.2);
  return (
    <Split live={seg.live!} plaque={seg.plaque!} label={seg.label} hits={[no]} fig="FIG. 8|The chain says no">
      <Sheet w={840} h={680} id="cheat">
        <SG at={cue[1] ?? 60} x={600} y={330}>
          <Ink d={ell(0, 0, 210)} fill="#9FAEA6" sw={8} off={[10, 8]} />
          <Ink d={ell(0, 0, 160)} fill="#B9C4BC" sw={6} off={[5, 4]} />
          <g transform={`rotate(${lock})`}>{[0, 1, 2, 3, 4, 5].map((i) => <Line key={i} d={`M ${Math.cos(i) * 40} ${Math.sin(i) * 40} L ${Math.cos(i) * 120} ${Math.sin(i) * 120}`} sw={10} />)}</g>
          <Ink d={ell(0, 0, 44)} fill={C.mustard} sw={6} />
          <text y={-228} textAnchor="middle" fontFamily={F.title} fontSize={50} fill={C.cream} stroke={C.ink} strokeWidth={5} style={{ paintOrder: "stroke" }}>BLOXCHAIN</text>
          <text y={252} textAnchor="middle" fontFamily={F.type} fontSize={30} fill={C.ink}>THE COLONY'S RULES</text>
        </SG>
        <g transform="translate(110 360)">
          <Ink d={rrect(-80, -110, 170, 220, 10)} fill="#FBF6EC" sw={5} />
          <text x={5} y={-60} textAnchor="middle" fontFamily={F.title} fontSize={34} fill={C.ink}>FITNESS</text>
          <text x={5} y={10} textAnchor="middle" fontFamily={F.title} fontSize={70} fill={C.ink}>{t >= (cue[0] ?? 6) + 20 && t < no ? "999" : "-6.2%"}</text>
        </g>
        <g transform={`translate(300 640) scale(0.95) ${fright}`}>
          <Bot kind="swapper" eyes={t >= no ? "wide" : "open"} brows={t >= no ? "up" : "cross"} mouth={t >= no ? "o" : "grin"} look={t >= (cue[1] ?? 60) + 6 && t < no ? [-1, -1, 1, -1, -1, 0, 1, -1][Math.floor(t / 8) % 8] : -1} armL={t >= no ? keyed(t, [[0, 0], [no, -80]], 6, 0, 0.25) : scribble ? -10 : 0} armR={keyed(t, [[0, 70], [no, -80]], 6, 0, 0.25)} badge="$" jolt={no}
            holdHand="L" hold={t < no ? <Line d="M 0 0 L -50 -70" sw={10} stroke={C.mustard} /> : undefined} />
        </g>
        <SG at={no} x={420} y={340}><Stamp text="DENIED" size={130} rot={-12} /></SG>
      </Sheet>
    </Split>
  );
};

/** 3:10 every no and every yes, on Sepolia */
export const Etherscan: React.FC<SceneProps> = ({ seg }) => (
  <Proof live={seg.live!} label={seg.label} exhibit="EXHIBIT C: ETHERSCAN"
    points={[
      { text: "THE CHEATS, REVERTED", at: 8 },
      { text: "THE LAW, TIME-LOCKED", at: 36 },
      { text: "YOUR YES", at: 64 },
    ]} />
);

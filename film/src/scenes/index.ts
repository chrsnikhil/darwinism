import type React from "react";
import type { SceneProps } from "../script";
import { Cold, Idea, Problem, Title, Which } from "./open";
import { Badge, BrainScene, Ch1, Ch2, Ch3, Ch4, Dna, Hashscan, PiggyScene } from "./living";
import { Birth, Out, Rally, Story, Twin } from "./survival";
import { Chart, Cheat, Ens, Etherscan, Law, Names, PodiumScene } from "./law";
import { Credits, End, Result, Wide } from "./close";
import { DarwinScene, Recipe } from "./darwin";

export const SCENES: Record<string, React.FC<SceneProps>> = {
  cold: Cold, title: Title, problem: Problem, which: Which, idea: Idea, darwin: DarwinScene,
  dna: Dna, whyar: Wide, ch1: Ch1, piggy: PiggyScene, badge: Badge, brain: BrainScene, hashscan: Hashscan,
  ch2: Ch2, recipe: Recipe, twin: Twin, out: Out, rally: Rally, birth: Birth, story: Story,
  ch3: Ch3, names: Names, chart: Chart, ens: Ens,
  ch4: Ch4, podium: PodiumScene, law: Law, cheat: Cheat, etherscan: Etherscan,
  result: Result, wide: Wide, end: End, credits: Credits,
};

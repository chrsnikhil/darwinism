import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

/**
 * The look of a 1960s training film (the TVA promos): olive paper, teal and deep teal, orange,
 * cream, a little tan; outlines in deep teal ink, never black. Sampled from the reference frames.
 */
export const C = {
  paper: "#BFC283",
  paperDark: "#A9AE69",
  paperLight: "#CFD199",
  teal: "#0E948B",
  tealDeep: "#0B6E66",
  ink: "#0B4F49",
  orange: "#F2762B",
  orangeDeep: "#D45E1C",
  cream: "#F8E3D2",
  tan: "#D6AD73",
  mustard: "#D9B33B",
  mint: "#8ED1A0",
  brown: "#5B3519",
  red: "#D9452B",
  // the agents' own colours, as in the app
  watcher: "#3F74C9",
  reader: "#B86E3C",
  swapper: "#3FA34D",
} as const;

export const F = {
  title: "Bebas Neue",
  script: "Yellowtail",
  type: "Special Elite",
  body: "Barlow Condensed",
  block: "Bungee",
  outline: "Bungee Outline",
} as const;

export const FPS = 24;
export const W = 1920;
export const H = 1080;

let loaded: Promise<unknown> | null = null;
export function loadFonts() {
  loaded ??= Promise.all([
    loadFont({ family: F.title, url: staticFile("fonts/BebasNeue-Regular.ttf") }),
    loadFont({ family: F.script, url: staticFile("fonts/Yellowtail-Regular.ttf") }),
    loadFont({ family: F.type, url: staticFile("fonts/SpecialElite-Regular.ttf") }),
    loadFont({ family: F.body, url: staticFile("fonts/BarlowCondensed-SemiBold.ttf"), weight: "600" }),
    loadFont({ family: F.body, url: staticFile("fonts/BarlowCondensed-Bold.ttf"), weight: "700" }),
    loadFont({ family: F.block, url: staticFile("fonts/Bungee-Regular.ttf") }),
    loadFont({ family: F.outline, url: staticFile("fonts/BungeeOutline-Regular.ttf") }),
  ]);
  return loaded;
}

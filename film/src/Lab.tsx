import React from "react";
import { AbsoluteFill, continueRender, delayRender } from "remotion";
import { Paper } from "./lib/paper";
import { Sheet } from "./lib/ink";
import { Bot, Ghost, Grave, Owner } from "./parts/cast";
import { C, loadFonts } from "./style";

/** a test sheet for the cast and props, rendered as a still while drawing them */
export const Lab: React.FC = () => {
  const [h] = React.useState(() => delayRender("fonts"));
  React.useEffect(() => { loadFonts().then(() => continueRender(h)); }, [h]);
  return (
    <Paper>
      <AbsoluteFill>
        <Sheet w={1920} h={1080} id="lab">
          <g transform="translate(200 520) scale(1)"><Bot kind="watcher" badge="$1,007" health={0.8} armL={60} armR={-40} /></g>
          <g transform="translate(450 520)"><Bot kind="reader" badge="$982" health={0.45} eyes="wide" brows="up" mouth="o" /></g>
          <g transform="translate(700 520)"><Bot kind="swapper" badge="$0.00" health={0.1} eyes="x" mouth="wobble" grey /></g>
          <g transform="translate(900 520)"><Bot kind="baby" eyes="happy" mouth="grin" armL={-50} armR={-50} /></g>
          <g transform="translate(1100 520)"><Ghost /></g>
          <g transform="translate(1320 520)"><Grave name="swapper-b326" /></g>
          <g transform="translate(1640 1000) scale(0.85)"><Owner armR={-30} armL={80} /></g>
          <g transform="translate(300 1000) scale(0.8)"><Bot kind="watcher" stride={1} armL={20} armR={150} eyes="wink" mouth="grin" badge="$1,034" /></g>
          <g transform="translate(700 1000) scale(0.8)"><Bot kind="swapper" stride={-1} armL={150} armR={20} brows="cross" mouth="flat" badge="$998" health={0.55} /></g>
        </Sheet>
      </AbsoluteFill>
    </Paper>
  );
};

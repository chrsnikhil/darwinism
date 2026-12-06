import React from "react";
import { AbsoluteFill, continueRender, delayRender } from "remotion";
import { Paper } from "./lib/paper";
import { Patch } from "./parts/patch";
import { loadFonts } from "./style";

/** a test sheet: the three sponsor patches, large, rendered as a still while drawing them */
export const Patches: React.FC = () => {
  const [h] = React.useState(() => delayRender("fonts"));
  React.useEffect(() => { loadFonts().then(() => continueRender(h)); }, [h]);
  return (
    <Paper>
      <AbsoluteFill style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-evenly" }}>
        <Patch sponsor="hedera" size={520} />
        <Patch sponsor="ens" size={520} />
        <Patch sponsor="bloxchain" size={520} />
      </AbsoluteFill>
    </Paper>
  );
};

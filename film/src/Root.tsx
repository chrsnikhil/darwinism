import React from "react";
import { Composition } from "remotion";
import { Contact } from "./Contact";
import { Film } from "./Film";
import { Lab } from "./Lab";
import { Patches } from "./Patches";
import { TOTAL } from "./script";
import { FPS, H, W } from "./style";

export const Root: React.FC = () => (
  <>
    <Composition id="Film" component={Film} durationInFrames={TOTAL} fps={FPS} width={W} height={H} defaultProps={{ captions: true }} />
    <Composition id="Contact" component={Contact} durationInFrames={TOTAL} fps={FPS} width={W} height={H} defaultProps={{ at: [0, 100, 200, 300] }} />
    <Composition id="Lab" component={Lab} durationInFrames={48} fps={FPS} width={W} height={H} />
    <Composition id="Patches" component={Patches} durationInFrames={1} fps={FPS} width={W} height={H} />
  </>
);

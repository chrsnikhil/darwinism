import React from "react";
import { AbsoluteFill, continueRender, delayRender, Sequence, useCurrentFrame } from "remotion";
import { loadFonts } from "./style";
import { cues, frames, SEGMENTS, type SceneProps, type Seg } from "./script";
import { Caption } from "./parts/frame";
import { SCENES } from "./scenes";
import { Sharp } from "./lib/paper";
import { SponsorPatch } from "./parts/patch";

/** the narrator's caption for the current chunk of a segment */
const Captions: React.FC<{ seg: Seg }> = ({ seg }) => {
  const f = useCurrentFrame();
  const c = cues(seg).find((x) => f >= x.from && f < x.to);
  return c ? <Caption text={c.text} /> : null;
};

/** the whole film: every segment in order, its scene, and its captions */
export const Film: React.FC<{ captions?: boolean }> = ({ captions = true }) => {
  const [h] = React.useState(() => delayRender("fonts"));
  React.useEffect(() => { loadFonts().then(() => continueRender(h)); }, [h]);
  let at = 0;
  return (
    <AbsoluteFill style={{ background: "#BFC283" }}>
      {SEGMENTS.map((seg, i) => {
        const dur = frames(seg.secs);
        const from = at;
        at += dur;
        const Scene = SCENES[seg.id];
        const props: SceneProps = { seg, dur, cue: cues(seg).map((c) => c.from) };
        return (
          <Sequence key={seg.id} from={from} durationInFrames={dur} name={seg.id}>
            {/* a segment with a real recording keeps it sharp: no paper blur, light grain */}
            <Sharp.Provider value={!!seg.live}>
              {Scene ? <Scene {...props} /> : <AbsoluteFill style={{ background: "#333", color: "#fff", fontSize: 80, justifyContent: "center", alignItems: "center" }}>{seg.id}</AbsoluteFill>}
            </Sharp.Provider>
            {seg.sponsor && <SponsorPatch sponsor={seg.sponsor} carry={SEGMENTS[i - 1]?.sponsor === seg.sponsor} />}
            {captions && <Captions seg={seg} />}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

import React from "react";
import { AbsoluteFill, Freeze } from "remotion";
import { Film } from "./Film";

/** four film frames at half size in one still, for reviewing the cut quickly */
export const Contact: React.FC<{ at: number[] }> = ({ at }) => (
  <AbsoluteFill style={{ background: "#222" }}>
    {at.slice(0, 4).map((n, i) => (
      <div key={i} style={{ position: "absolute", left: (i % 2) * 960, top: Math.floor(i / 2) * 540, width: 1920, height: 1080, transform: "scale(0.5)", transformOrigin: "top left", overflow: "hidden" }}>
        <Freeze frame={n}><Film /></Freeze>
        <div style={{ position: "absolute", right: 10, top: 10, background: "#000", color: "#fff", fontSize: 36, padding: "2px 10px", fontFamily: "monospace" }}>{n}</div>
      </div>
    ))}
  </AbsoluteFill>
);

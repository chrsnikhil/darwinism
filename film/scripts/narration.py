"""Write NARRATION.md from src/script.ts: the VO to read, with timecodes, and the recordings to make.
Run from film/:  python scripts/narration.py"""
import re

src = open("src/script.ts", encoding="utf-8").read()
body = src[src.index("export const SEGMENTS"):src.index("];", src.index("export const SEGMENTS"))]
segs = []
for block in re.split(r"\n  \{", body)[1:]:
    get = lambda k: (re.search(k + r': "([^"]*)"', block) or [None, ""])[1]
    secs = float(re.search(r"secs: ([\d.]+)", block)[1])
    lead = float((re.search(r"lead: ([\d.]+)", block) or [0, 0])[1])
    live = re.search(r'live: \{ id: "(\w+)", what: "([^"]*)", secs: ([\d.]+)', block)
    segs.append({"id": get("id"), "secs": secs, "lead": lead, "label": get("label"), "vo": get("vo"), "live": live})

def tc(s):
    return f"{int(s // 60)}:{s % 60:04.1f}"

out = ["# Agent OS film: narration and recordings", "",
       "Generated from `src/script.ts` by `python scripts/narration.py`; edit the script, not this file.", "",
       "## The narration", "",
       "Read it as a cheerful 1960s training-film announcer: warm, bright, a little too pleased with itself.",
       "`/` is a short pause, `//` a beat, *italics* a stress. Each line has its slot in the film; if a take runs",
       "long or short, tell me and I will re-time that segment (or set its `secs` in `src/script.ts`).", ""]
at = 0.0
for s in segs:
    if s["vo"]:
        vo = s["vo"].replace("//", "  //  ")
        out.append(f"**{tc(at + s['lead'])}** ({s['secs']:g} s, `{s['id']}`)  ")
        out.append(f"> {vo}")
        out.append("")
    at += s["secs"]
out += [f"Total: {tc(at)}.", "", "## The recordings", "",
        "Record each in landscape. Save it as `public/live/<ID>.mp4` (mov and webm work too) and it replaces the",
        "test card in its slot; it plays from its start, muted, for the slot's length. To start a clip later, add",
        "`trim: <seconds>` to that slot in `src/script.ts`.", "",
        "| ID | At | Length | What to record |", "|---|---|---|---|"]
at = 0.0
for s in segs:
    if s["live"]:
        out.append(f"| {s['live'][1]} | {tc(at)} | {float(s['live'][3]):g} s | {s['live'][2]} |")
    at += s["secs"]
out += ["", "Record a couple of seconds more than each length, so there is room to trim.", ""]
open("NARRATION.md", "w", encoding="utf-8").write("\n".join(out))
print("\n".join(out[-20:]))

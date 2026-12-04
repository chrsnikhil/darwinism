# Pre-event work (disclosed)

The `app/` folder in the first commit of this repository is the AR shell Chris built before
ETHGlobal Agentic Markets started (30 Nov - 1 Dec 2026). It is imported unchanged, except that the
35 MB of portal videos (`Media/`, CC BY 3.0 clips) were left out.

What it contained at import:
- an iPhone AR app (RealityKit + ARKit, built from Windows with xtool) that tracks the room,
  places three 3D toy characters on the desk and shows SwiftUI windows as 3D panels;
- hand pointing and pinching, moving windows onto walls, a boot screen, a home menu, a
  YouTube window, a portal window and screen recording;
- all agent data was placeholder data (`OSData.swift`, `AgentStore.preview`); there was no
  agent logic, no blockchain code and no sponsor integration.

Everything after the first commit was written during the event (3-10 Dec 2026): the colony
engine, the evolution, every Hedera / ENS / Bloxchain integration, the web page and all the
app's colony windows. See `AI.md` for how AI tools were used.

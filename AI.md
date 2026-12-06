# How AI was used

ETHGlobal asks every team to say where and how AI tools were used, and to include the specs,
prompts and plans of spec-driven work. This is that record.

## Tools

- **Claude Code** (Anthropic), as a pair-programmer in the terminal, for most of the code in this
  repository, under Chris's direction.
- **Claude** (through the Anthropic API) is also *part of the product*: it is one of the brains an
  agent can use to make its trading decisions, read the news and write lessons (`colony/src/llm/`).

## Who decided what

Chris decided the product and its direction in conversation before and during the event:
- the idea (an AR "Agent OS" where agents live on your desk), the visionOS-style and then
  neobrutalist look, and the 3D characters (the AR shell, started just before the event; see the README's Disclosure);
- the twist: an evolutionary, biology-inspired colony that improves itself;
- the tracks (Hedera as the deep core, ENS, Bloxchain) and asking for the fit with each sponsor's
  brief to be checked and strengthened;
- the UI flow in AR.

Claude Code researched the sponsors' requirements and the Hedera market, tested every dependency
for blockers before building (including finding that Bloxchain cannot run on Hedera), proposed the
design details recorded as "calls made for him" in `docs/design.md`, and wrote the engine, the
contract, the integrations, the tests, the web page, the app's colony windows and these docs.

## Specs, plans and prompts

- `docs/design.md`: the design, including every decision and who made it.
- `docs/superpowers/plans/2026-12-04-living-colony.md`: the implementation plan the code follows.
- `docs/api.md`: the engine API shared by the app and the web page.
- The conversations that produced them are summarised in those files; the agents' own prompts are
  in `colony/src/brain.ts` (`persona`, `prompt`, `scoreNews`, `learnLesson`).

## 5-6 December: selection, the market and the film

- **Selection on trading.** Chris asked why the agents weren't making money, then for the fixes, a
  race, and the colony's behaviour to be watched. Claude Code ran the races, found and fixed what
  they showed:
  - a stale lead winning every season;
  - children culled on a rounding tie;
  - gas refunds starving births;
  - founders that never traded;
  - agents culled for waiting out a calm market.

  Each fix came with tests. The reasons are in
  `docs/superpowers/specs/2026-12-05-selection-loop-design.md`, and the results are reported as
  measured, including where they fall short (README, Results so far).
- **The offline study (6 Dec, overnight).** One race is one sample, so Claude Code wrote
  `colony/scripts/study.ts`: the colony's real selection code over many out-of-sample windows of real
  HBAR history, beside a frozen twin with the same founders. It showed selection was costing money,
  and taking that apart found three bugs (founders blocked from buying in paper-only races, the
  replay clock, children losing their position's entry) and one bad rule (culling patient agents for
  newcomers). Claude Code fixed them with tests, restarted the live race on the fixed rules (race 8),
  and wrote up what the study does and does not show in `docs/STUDY.md`, including that selection
  inside a race is roughly break-even.
- **Identity on Hedera (6 Dec).** Claude Code found the reference ERC-8004 registry on Hedera
  testnet and added `colony/src/hedera/identity.ts`: every agent registers itself there from its own
  account, with an HCS-14 UAID computed per the spec, to meet the Hedera brief's identity bonus on
  Hedera rather than only on Sepolia.
- **The market and the live link.** Built at Chris's request to meet the sponsors' briefs:
  - the web deploy's paid `/signal` (x402, into the reader's own account), sealed on HCS until
    revealed;
  - agent cards for ENS endpoints;
  - ledger-based sales booking with outsiders flagged;
  - live ENS resolution on the page.

  Chris asked whether we could fund our own wallets to buy from our agents. Claude Code declined:
  the brief requires buyers other than the builder. It built the public endpoint for real outside
  buyers instead.
- **The demo film** (`film/`) was drawn in code with Remotion. Chris chose the style (the TVA
  training films) and the story, and he voices it himself (no text-to-speech). Claude Code wrote the
  script and drew the film; Claude subagents ran the animation and visual polish passes, logged in
  `film/VISUAL-CHANGELOG.md`.

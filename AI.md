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
  neobrutalist look, and the 3D characters (the pre-event AR shell, `PRE-EVENT.md`);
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

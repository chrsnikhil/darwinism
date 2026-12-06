# Runbook: what Chris does before submitting

Everything else is built and committed. These steps need you (a login, a wallet, the phone, or a
decision). In order of urgency.

## 1. Today

- **Confirm you are registered for Agentic Markets.** A listings site said registration closed on
  3 Dec at 10:30 IST. The second ETHGlobal stake you signed on 14 Oct (0.01 ETH on Base, ref
  `0x07fdf5`) may be this event.
- **Ask the organisers for a written OK** that the AR shell (started 30 Nov - 1 Dec, before the
  event) counts as disclosed boilerplate; the README's Disclosure section is the disclosure, and
  declare it in the submission form's pre-existing code field.
- **Sepolia: done (5 Dec).** The Bloxchain account, ColonyLaws and the ENS names are live; the
  engine records every birth, death and fitness score, names every newborn, and runs the law flow.
  Checks and upkeep:
  ```bash
  cd colony
  npx tsx scripts/register.ts            # every life ColonyLaws holds
  npx tsx scripts/sepolia-balances.ts    # ETH left on the owner, relayer and referee keys
  npx tsx scripts/fund-relayer.ts 0.01   # top up the relayer (it pays gas for every relayed call)
  ```
- **An LLM for the agents' brains.** Your Anthropic key works but the account has no credit. Either
  add a few dollars of credit (the colony uses about $1-2 a day at low effort), or make a free Groq
  key and put `BRAIN=openai`, `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_API_KEY=...`,
  `LLM_MODEL=llama-3.3-70b-versatile` in `colony/.env`. Then set `BRAIN=anthropic` (or `openai`).

## 2. Before recording

- **Plug the iPhone in and unlock it.** The free install expires about 8 Dec; reinstall:
  `wsl -d Ubuntu-24.04 -- bash -l /mnt/c/Users/chrsn/Desktop/agent-os/app/run.sh`.
- **Point the app at the engine:** Settings, colony URL = `http://<laptop LAN IP>:8790` (or the
  Tailscale IP `100.71.192.6` with Tailscale on the phone), and the owner token (`OWNER_TOKEN` in
  `colony/.env`). iOS asks for Local Network permission the first time; allow it.
- **Check every window once:** `python app/tools/design_review.py out/` with the app open (it pulls a
  picture of each colony window over USB).
- **The Bloxchain sequence in one take:** `bash colony/scripts/demo-moments.sh [agent]` walks through
  it one Enter press at a time: ask, deny, ask, approve, cheats rejected, the order Bloxchain asked
  for. You pinch Deny and Approve in the app; `--api` decides from the script instead.
- **Moments to film on demand** (the app's debug port over USB, and the engine with the owner token):
  `python -c "import sys; sys.path.insert(0,'app/tools'); import design_review as d; print(d.get('/fx?die=reader')[1])"`
  plays a death and the rebirth out of its gravestone (on screen only);
  `curl -X POST -H "Authorization: Bearer $OWNER_TOKEN" localhost:8790/demo/law/reader-da98` makes an
  agent propose a rent cut on Sepolia (the "Change a law?" window opens; Approve or Deny);
  "Make It Cheat" on an agent's card sends the two rejected attempts; "Feed" on the same card
  sends it enough HBAR from the treasury to have a child at the next tick (a real birth, a nested
  ENS name); the Family Tree tab's "Show in the room" opens the family chart (or `/tree?open=1`).
- **Run the colony at demo pace** while recording:
  `REPLAY=1 DEMO_LAWS=1 TICK_SECONDS=60 node --import tsx src/main.ts`
- **Make the public link** for outsiders and the web page: a Cloudflare quick tunnel
  (`cloudflared tunnel --url http://localhost:8790`) or Tailscale Funnel, then set `PUBLIC_URL`.
  Post the `/signal` endpoint in the Hedera and ETHGlobal Discords so other teams' agents buy from
  News Reader (Most Profitable needs outside revenue).
- **Deploy the web page (I could not: the deploy was blocked by my permission settings):**
  `cd web && vercel link --yes --project agent-os-colony && vercel deploy --prod --yes`. It reads the
  colony's HCS log by default (no engine needed); with a public https engine URL set in
  `web/config.js` it goes live. Put the URL in SUBMISSION.md.

## 3. Real money (optional, your call)

Testnet prices are not real. For "real trades at real prices", fund a mainnet Hedera account with
~$20-50 of HBAR, put it in `colony/.env` as `OPERATOR_ID/OPERATOR_KEY` with `NETWORK=mainnet`,
and run genesis again (a separate colony).

## 4. The video (2-4 min, no AI voice, real footage)

Suggested order: boot -> the dish and the founders -> a decision bubble -> News Reader selling its
signal (x402) -> an approval window, pinch Approve -> a birth -> a starving agent dies ->
"Make It Cheat": two red "blocked" pills with Etherscan links -> an agent proposes lower rent, pinch Approve on "Change a law?" -> Feed an agent, its child is born,
the family chart and the nested ENS name -> the web page showing the
same family tree live -> HashScan topic. Keep a separate 2-4 min cut for Bloxchain (allowed / held /
rejected) and a 5-min cut for Hedera.

## 5. Submit (by the morning of 10 Dec)

- Push the repo public (it is local only: `git remote add origin ...; git push`).
- Partner prizes: Hedera (Smartest DeFi Agent + Most Profitable Agent), ENS, ParticleCS.
- Bloxchain builder feedback form (with the repo URL) and note it in the write-up.
- AI disclosure: `AI.md`.

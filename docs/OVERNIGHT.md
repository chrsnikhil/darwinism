# Overnight, 5-6 December: what changed, where each prize stands, what's left

_Final, 07:00. Claude stopped at 07:00 as asked; the engine and recorder are off._

## Your three steps (in this order)

1. **Deploy the web page** (`docs/DEPLOY.md`). From `web/`:
   - `npx vercel deploy --prod`;
   - `npx vercel env add SIGNAL_KEY production`, pasting the value from `colony/.env`;
   - `npx vercel deploy --prod` again.

   This is the ENS prize's required live link and the outside buyers' way in. Send Claude the URL, and Claude points every agent's ENS name at its card.
2. **Post the buyer message** (the text is in `docs/DEPLOY.md`) in the ETHGlobal Discord. Most Profitable Agent needs at least one payment from someone who isn't us.
3. **Record** the film's footage and voice-over (`film/NARRATION.md`). Bloxchain asked for the demo to stay tight on: ask, deny and cancel, ask, approve, cheats rejected.

## Prize by prize

| Prize | Status | What's left |
|---|---|---|
| Hedera: Smartest DeFi Agent | **Strong.** Agents decide and swap from their own accounts; an LLM confirms, shrinks or vetoes and explains; every decision is on HCS; human approval for big moves; x402 data; ERC-8004; selection on trading, now with an out-of-sample study (`docs/STUDY.md`) | Race 8's numbers (below) |
| Hedera: Most Profitable Agent | **Built, needs one outside buyer.** News Reader sells its sealed read over x402 into its own account (`/signal`), every payment booked from the ledger with outsiders flagged, the marketplace on the page | Deploy plus the Discord post |
| ENS | **Strong, needs the live link.** Names resolve on Sepolia: nested child names, ENSIP-25/26/28/31 records, verified signed-consent accounts. Agents write their own fitness and books records with their own keys (Enhanced Access Control). The page resolves names live | Deploy, then Claude adds the ENSIP-26 endpoint records |
| Bloxchain | **Done, and the team approved it.** Their reply: "this is the kind of Bloxchain usage we're looking for"; the role split and guard shape are right. They offered help building a lighter account that fits Hedera's gas cap | Your call on the Hedera account (below); send our notes through their feedback form |
| Uniswap | **Not entered.** There is no HBAR on Uniswap; an integration would be tacked on | Nothing |

## What changed tonight

### The offline study (`docs/STUDY.md`)

One live race is one sample, so `colony/scripts/study.ts` runs the colony's real selection code over many out-of-sample windows of real HBAR history, beside a frozen twin with the same founders. On race 7's code it showed selection **costing** 4.7 points. Taking that apart found:

1. **Founders couldn't buy in paper-only races.** The big-move guardrail measured the testnet account: founders hold testnet USDC, so their buys became capital requests nobody answered overnight (13 pending in race 7, two from its leaders); children hold none and bought freely. Fixed.
2. **The replay clock.** Entry times used the laptop's clock, so the "held longer than planned" exit never fired in a replay. Fixed and verified live.
3. **Children lost their position's entry**, so stops never applied to what they inherited. Fixed.
4. **Patient agents were killed for newcomers.** The idle cull killed the nursery's patient strategies before their move; the newcomers were weaker. About 3.6 points. Removed.

After the fixes, out of sample:
- the colony beats holding in 114 of 138 runs: +2.0% over 12 days, +6.3% over 25, +8.8% over 37;
- from its birth, a season winner's child gains more than its own parent in 54-64% of pairs (race 7's code: 44%);
- selection inside a race is roughly break-even against keeping the founders.

Two caveats, said plainly in the README:
- every out-of-sample start date was in a falling market;
- the money is made by evolution in the nursery, not by in-race selection.

Also fixed: a capital request from an agent that has died now lapses with it. Race 7 left 13 such requests pending, and the app would have asked you to fund a dead agent the moment you opened it.

Also fixed:
- a restart published one roster with every ENS name blank, so for 10 ticks the deploy would have served agent cards without names;
- an agent named just before a restart never got its Sepolia gas.

Twelve new tests in all tonight; colony 102 pass (2 live skipped), web 16 pass.

### Identity on Hedera itself (a named bonus in the Hedera brief)

Every agent now registers its own ERC-8004 identity on Hedera testnet's IdentityRegistry, at birth:
- it signs with its own key and pays about 1.4 HBAR from its own account;
- the identity NFT is owned by the agent's own address;
- its registration file carries an HCS-14 Universal Agent ID and points at its account, wallet and the colony topic.

The seven living agents registered at 03:15 (agentIds 420-426, each logged on HCS with its HashScan link), and every newborn since has registered itself. Each agent's ENS name now verifies its Hedera identity too: an ENSIP-25 record the agent writes with its own key, which resolves (`... [420] => 1` on reader-2af5.agentoscolony.eth). On the page, resolving a name live shows both identities as verified, and the agent cards and registration files list both. Before this, our answer to "ERC-8004/HCS-14 identity" was Sepolia only.

### The races

| Race | Rules | Colony-wide vs holding | Child vs own parent |
|---|---|---|---|
| 7 (stopped 02:50) | old | +2.5% (25 Sep - 5 Oct, HBAR +11%) | led 48% |
| 8 (02:55 - 06:38) | fixed | **+4.0%** (25 Sep - 10 Oct, HBAR -2%), the best of all eight races; best agent swapper-427a +19.6% | from birth, gained more in 3 of 9 pairs (-0.6 pts) |

Race 8 replays the same window as race 7, so the two compare directly.
- **The colony did better under the fixed rules:** +4.0% against +2.5%.
- **Its children did not beat their parents live** (3 of 9 pairs). The study's many runs (54-64% of pairs) are the better measure, but say so if asked.
- **Records:** `colony/data/race8-report.txt`, `docs/EVOLUTION.md`, `docs/HIGHLIGHTS.md` (52 season wins, 54 earned births, 59 deaths, 13 Hedera identities, each linked to its proof) and `docs/receipts.md`.

### HBAR

- The treasury ran down to 22 HBAR on race 7's newcomer churn: a newcomer costs about 21 HBAR to create, and a death returns about 7. Claude moved 100 HBAR from the operator to the treasury for race 8.
- At 03:40 the treasury was down to 14 HBAR again: each birth-and-death cycle burns about 5 HBAR in fees (creating an account, dissociating its token, HCS messages), and the newborns' bodies hold the rest until they die. Claude moved another 35 HBAR from the operator and slowed race 8 to 90 seconds a tick (2 market hours each), which halves the burn; the race stops at 07:00.
- The Sepolia owner key had 0.0054 ETH left: each newborn got a 0.0003 ETH gas allowance it barely uses. Cut to 0.00006, with an automatic top-up when an agent runs low.
- Balances at 07:00: treasury 34.1 HBAR, operator 14.9 HBAR, Sepolia owner 0.0051 ETH, relayer 0.0082 ETH. If a later race needs more, refill the operator from the portal and send it on (`npx tsx scripts/fund-treasury.ts <HBAR>`).

### For you to decide

- **Bloxchain on Hedera.** Their team offered to help build a lighter governed account under Hedera's 15M gas cap. If it works, the colony and its government live on one chain. Worth a time-boxed try after the deploy. A paste-ready reply is in the chat, and `docs/BLOXCHAIN-ON-HEDERA.md` has the feasibility note. Counting what the three components store, a two-stage initialize should fit (about 10M, then about 7M); that's an estimate, not a measurement.
- **Project name.** Shortlist in the chat (Gene Pool is the pick); nothing renamed yet.

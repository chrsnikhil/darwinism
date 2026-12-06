# Submission: every line of each brief, and where we meet it

Live log of the colony: HCS topic [`0.0.11729817`](https://hashscan.io/testnet/topic/0.0.11729817).
Treasury [`0.0.11729816`](https://hashscan.io/testnet/account/0.0.11729816).
Web page: _(link added at deploy)_. Video: _(link added at upload)_.
Check the ENS side live: `npx tsx colony/scripts/ens-live.ts` resolves every living agent's name and records through the Universal Resolver.

Pre-existing code (for the submission form): the AR app shell in `app/` (room tracking, the 3D characters, windows as 3D panels, hand gestures) was started just before the event, 30 Nov - 1 Dec 2026, with placeholder data and no agent, blockchain or sponsor code. Everything else was built during the event (README, Disclosure).

## Hedera: Smartest DeFi Agent

| The brief asks | Agent OS |
|---|---|
| "An AI agent that decides on and executes at least one DeFi action on Hedera" | Every agent decides (`colony/src/brain.ts` `decide`) and swaps on SaucerSwap V2 from its own account (`colony/src/hedera/saucer.ts` `swap`); `trade` events on the colony topic carry the transaction ids |
| "README covering setup, architecture and how the agent makes its decisions" | `README.md` (How it works, A decision) |
| "Demo video ... the agent making a decision and acting on it" | video, first minute |
| Bonus: reacts to live data | live HBAR price (SaucerSwap pool, Kraken), live headlines scored by News Reader (`colony/src/market/*`) |
| Is the trading any good? | testnet's pool price is made up, so every swap is also filled on the agent's paper book: $1,000 at the real (mainnet SaucerSwap) price its decision saw, less the real pool fee and gas; scored against just holding (`colony/src/colony/paper.ts`, `trade` events carry the paper fill, `books` events the score). Out of sample, in 138 replayed runs of real HBAR history (5 to 10 start dates for each length, 6 seeds each), the colony beat holding in 114: +2.0% over 12 days, +6.3% over 25, +8.8% over 37 (HBAR fell in every one, so much of it is stepping aside), and from its birth a season winner's child gained more than its own parent in 54-64% of pairs; selection inside a race is roughly break-even against keeping the founders, said plainly (`docs/STUDY.md`, `colony/scripts/study.ts`). Live replays on testnet: race 3 +1.6% (HBAR -9%), race 5 +1.9%, race 7 +2.5%, race 8 (the fixed rules) +4.0% with its best agent +19.6% (README, Results so far) |
| Smart about who trades | selection on trading: every season the agent furthest ahead of holding (and ahead over its life) has a child crossed with the runner-up; laggards and agents that stop trading make room; winners change with the market (README, The colony; `colony/src/colony/tick.ts` `select`) |
| Bonus: guardrails like spending limits or human approval for large moves | rent under a capped allowance (`lifecycle.ts` `metabolize`), big buys need quorum + stake + the owner's signature on a scheduled transfer (`tick.ts` `askForCapital`, `approve`, `deny`); code clamps every LLM decision |
| Bonus: useful decision audit trail on HCS | every decision with its reason, the gene proposal and who decided (LLM or genes) on topic `0.0.11729817` |
| Bonus: multiple agents coordinating or competing | a colony under selection: agents compete to survive, vote on each other's big moves, share lessons (immune topic `0.0.11729818`) |
| Bonus: pays for its own data via x402 | agents pay News Reader 0.05 HBAR per signal over x402 (`colony/src/x402.ts` `buy`), settled by x402.org / Blocky402 |
| Bonus: on-chain agent identity (ERC-8004 / HCS-14) | **Both, on Hedera itself.** Every agent registers its own ERC-8004 identity on Hedera testnet's IdentityRegistry (`0x8004A818...BD9e`), signed by its own key and paid from its own HBAR (about 1.4 HBAR), at birth; the identity NFT is owned by the agent's address. Its registration file carries an HCS-14 Universal Agent ID (`uaid:aid`, SHA-384 of its canonical metadata) and points at its account, its wallet and the colony's HCS topic. Each registration is logged on HCS with its HashScan link (`identity` events), e.g. reader-2af5, agentId 420: [tx](https://hashscan.io/testnet/transaction/0x409b71bd076076fde8b40a62369c9be6687e8b9d78b3ece8b01df5e0eacd1095). Its ENS name verifies both identities, the one on Hedera and a second on Sepolia: two ENSIP-25 records, the Hedera one written by the agent with its own key (resolve `agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][420]` on reader-2af5.agentoscolony.eth: `1`). `colony/src/hedera/identity.ts` |

## Hedera: Most Profitable Agent

| The brief asks | Agent OS |
|---|---|
| "An agent with its own Hedera account that both earns and spends" | every agent; News Reader earns from signal sales, everyone pays rent, thought and data |
| "Receive at least one payment for work done and pay for at least one of its own inputs" | News Reader publishes each read of the news on HCS (`signal` events) and sells it over x402 for 0.05 HBAR, paid straight into its own account: from the engine, and from the web deploy's `/signal` (`web/api/signal.js`), which works with the engine offline. Agents pay for data, rent and thought |
| "Revenue must come from counterparties other than the builder" | `/signal` is public and priced in HBAR so any Hedera agent can pay (`web/buyer/buy-signal.mjs` buys it from your own account in one command). Every payment into a reader is booked from the ledger (`engine.ts` `scanSales`); the colony's own agents, treasury and operator are marked insiders, anyone else `outsider: true` |
| "A revenue and cost ledger ... viewable on HashScan" | `books` events every 5 ticks (energy, rent, thoughts, trades, sales) plus every transaction id |
| Idea: "Adaptive agent ... shuts down gracefully as its balance changes" | death: tokens home, dissociate, `AccountDelete` into the treasury (`hedera/accounts.ts` `deleteAccount`) |
| Bonus: ledger published on HCS | yes, the colony topic |
| Bonus: discoverable by other agents | ENS names with `agent-endpoint` records |

## ENS: Best Integration of AI Agents with ENSv2

| The brief asks | Agent OS |
|---|---|
| "ENSv2 gives your agents a name others can find, verify, and pay" | each agent is `<agent>.<parent>.<colony>.eth` with endpoint, accounts and payment-preference records |
| "Manage your agent fleet as a subtree ... let an evolutionary loop prune the weak ones and regrow the fleet" | births create subnames under the parent; deaths mark them dead; the referee regrows the fleet from the nursery |
| "Use Enhanced Access Control to delegate the rights to edit specific records of your name to an agent" | one PermissionedResolver per agent, with text/data roles granted to the agent's own key. The agent writes its own `fitness` and `books` records with that key as it lives, e.g. `reader-cb51.agentoscolony.eth`; a child's name nests under its parent's (`reader-856e.reader-cb51.agentoscolony.eth`, with a `parents` record) |
| Names resolve, live | the web page's agent panel resolves the agent's name through the ENS Universal Resolver on Sepolia from the visitor's browser (viem), and shows its records; `colony/scripts/ens-live.ts` does the same from the command line |
| "Publish what an agent does and how to reach it" | ENSIP-26 `agent-context`, and `agent-endpoint[web]`/`[a2a]` pointing at the agent's A2A card on the web deploy (`/agents/<name>/card.json`, built from the colony's HCS roster) |
| "Link its name to its entry in an onchain agent registry" | Two ENSIP-25 records: its ERC-8004 entry on Hedera testnet, where it lives and which it registered itself, and on Sepolia. The page shows both as verified when it resolves the name live |
| "List the accounts it operates with each account's signed consent" | ENSIP-28: the agent's Hedera account, consent signed by that same key |
| "Declare which assets and chains it prefers to be paid in" | ENSIP-31 `payment-preference`: HBAR on Hedera |
| Names registered on Sepolia and resolve; no hard-coded values; live demo link | Sepolia: the colony is `agentoscolony.eth`; its agents are e.g. `watcher-42ef.agentoscolony.eth` (ERC-8004 #11686), `swapper-307f.agentoscolony.eth` (#11687), and a child nests under its parent: `swapper-dc40.swapper-307f.agentoscolony.eth` (#11699). The engine names every newborn and retires every death; the app's family chart and the web page draw the same tree live |

## ParticleCS: Best Governed Agentic App with Bloxchain Protocol

| The brief asks | Agent OS |
|---|---|
| "Latest public @bloxchain/contracts and @bloxchain/sdk using the current official deployment addresses" | 2.0.0 / 2.0.2; the official Sepolia `BasicFactory` (`scripts/sepolia-setup.ts`) |
| "At least one governed Account" | the colony's account [`0xA91e3d83...`](https://sepolia.etherscan.io/address/0xA91e3d83118352692290db5926191fB8ef62eE18), cloned from the official `BasicFactory`: owner + broadcaster (relayer) + recovery (Chris's Ledger) + referee + agent roles. It is the only writer of [ColonyLaws](https://sepolia.etherscan.io/address/0x1944d4d309c7245a12bbe0802b33f0f3b7298048) |
| Multi-actor accounts | owner, relayer, referee (code), every agent (its own key), Ledger recovery |
| Review-before-settle flows | an agent asks for a law change from its own key; the account holds it under its time-lock; the owner approves (signed, relayed) or denies (cancelled on-chain) from the app's "Change a law?" window. Agents near the death line lobby for lower rent by themselves. Live: [held](https://sepolia.etherscan.io/tx/0x9bdda8e84843bfce25fcaab29245ec7609738212ebd14cd1942bb521a23c1ef8), [cancelled](https://sepolia.etherscan.io/tx/0x4d97cb1cc32c008448db8dd61d8203c21570ffe75ae9b4f11818db484d8cd9d3); setup demo: [held](https://sepolia.etherscan.io/tx/0x8a23f830748091fd88ef314cd4510fdfdd8a3a172edc12a905aa825a2c7eb6ef), [approved](https://sepolia.etherscan.io/tx/0x4ebe3c63d232091e4dd977582551d2a780295ba4c3217956d55af9e170aad961) |
| Composable stacks | the governed account owns the colony's register of lives (ColonyLaws) that the ENS family tree and the Hedera colony mirror |
| "An allowed and a rejected action enforced on-chain" | allowed: the referee records every birth, death and fitness score ([allowed](https://sepolia.etherscan.io/tx/0x6837723f2768cdff8402f51af60583261d84ab85cee30f2283e2e0a4b1e58919); the live register: `npx tsx scripts/register.ts`). Rejected: an agent writes its own fitness ([rejected](https://sepolia.etherscan.io/tx/0xe8ea4aaeb8795aa0928e05a7e915b4904a07b9b28e2a85a39607b3b48b87cfe7)); an agent aims a law change at an unlisted contract ([`TargetNotWhitelisted`](https://sepolia.etherscan.io/tx/0x091070e7ef33e837aa725af11e144322099e100e1eadcd0f5a7333c3e80518dd)). "Make It Cheat" on an agent's card replays both live |
| Feedback form | done; notes in `FEEDBACK.md` |

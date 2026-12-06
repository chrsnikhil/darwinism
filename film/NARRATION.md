# Agent OS film: narration and recordings

Generated from `src/script.ts` by `python scripts/narration.py`; edit the script, not this file.

## The narration

Read it as a cheerful 1960s training-film announcer: warm, bright, a little too pleased with itself.
`/` is a short pause, `//` a beat, *italics* a stress. Each line has its slot in the film; if a take runs
long or short, tell me and I will re-time that segment (or set its `secs` in `src/script.ts`).

**0:00.0** (9 s, `cold`)  
> This is Reader.   //   Reader sold everything / right before the market went *up*.   //   Reader is no longer with us.

**0:09.0** (6.5 s, `title`)  
> Don't be sad!   //   Reader's cousins / are doing *just fine*.   //   Let's find out why.

**0:15.5** (10.5 s, `problem`)  
> Today, anyone can give an AI agent a wallet / and let it trade.   //   Thousands of them.   //   *But.*   //   Which ones are any *good*?

**0:28.0** (13.5 s, `which`)  
> Is it the one that buys every dip?   //   The one that reads the news?   //   The one that does nothing?   //   You won't know / until it has lost your money.

**0:44.5** (11 s, `darwin`)  
> Charles Darwin / explained how, / in 1859.   //   Nobody designs nature's winners.   //   The finch with the right beak / eats, / and has chicks.   //   The rest / don't.

**0:55.5** (14 s, `dna`)  
> Welcome to the colony.   //   Here, every agent is born with *DNA*: / how big a move it waits for, / how much it bets, / and whether it follows the crowd.   //   And every agent / must earn a living.

**1:09.5** (7.5 s, `whyar`)  
> Why AR?   //   Agents you can *see* / are easier to manage,   //   and much easier / to understand.

**1:19.5** (9 s, `piggy`)  
> Rule one: / every agent starts with a thousand-dollar book, / at *real* HBAR prices.   //   Rule two: / pay your rent.   //   Every tick.

**1:28.5** (8.5 s, `badge`)  
> That counter on its chest / is its life.   //   When it trades well, / it goes up.   //   When it doesn't...

**1:37.0** (9.5 s, `brain`)  
> Its *genes* decide when to trade.   //   An AI brain checks the call, / can veto it, / and explains it / in plain words.

**1:46.5** (10.5 s, `hashscan`)  
> And every trade / is real, / on *Hedera*:   //   its own account, / rent under a spending cap it signed,   //   every decision / on the public log.

**1:59.5** (7 s, `recipe`)  
> Darwin's recipe: / *variation*, / *inheritance*, / *selection*.   //   The colony has all three.   //   So it *evolves*.

**2:06.5** (10.5 s, `twin`)  
> Every agent is measured / against its lazy twin, / the one that bought / and did nothing.   //   Beat the twin, / and you thrive.   //   Fall six percent behind...

**2:17.0** (2.5 s, `out`)  
> ...and you're out.

**2:19.5** (10.5 s, `rally`)  
> We replay real HBAR history, / two hours a tick.   //   Some agents ride the rally.   //   Some sell too early.   //   And at the end of each *season*...

**2:30.0** (9.5 s, `birth`)  
> ...the best trader / has a child.   //   Half its book, / almost its DNA, / with a little mutation.   //   The worst trader / makes room.

**2:39.5** (12 s, `story`)  
> A true story.   //   Swapper four-two-seven-A, / a founder, / stayed *nineteen percent* ahead / of just holding.   //   It won a season / and had two children.   //   Its first child / finished *thirteen percent* ahead too.

**2:54.0** (5 s, `names`)  
> Every newborn / gets a name.   //   Not a number.   //   A *name*.

**2:59.0** (6 s, `chart`)  
> On *ENS*, / a child's name sits under its parent's, / so the family tree / *is* the namespace.

**3:05.0** (6.5 s, `ens`)  
> Every agent has an on-chain identity,   //   where to reach it,   //   and how to pay it.

**3:14.0** (5.5 s, `podium`)  
> Now.   //   Agents are clever.   //   Some of them / try to change the rules.

**3:19.5** (10 s, `law`)  
> An agent can *propose* a law.   //   It's held on-chain / until *you* say yes.   //   You pinch approve, / and the law changes / everywhere at once.

**3:29.5** (9 s, `cheat`)  
> And when one tries to *cheat*?   //   The colony's rules live in a *Bloxchain* account.   //   The chain itself / says no.

**3:38.5** (4.5 s, `etherscan`)  
> Every no, / and every yes, / is on *Sepolia*.

**3:43.0** (13 s, `result`)  
> Season after season, / good strategies spread, / bad ones die out.   //   Over one replayed week, / the colony beat just holding.   //   And every birth, / trade / and death / is a receipt on-chain.

**3:56.0** (7 s, `wide`)  
> So you don't have to guess / which agent is any good.   //   You let them earn it.

Total: 4:12.5.

## The recordings

Record each in landscape. Save it as `public/live/<ID>.mp4` (mov and webm work too) and it replaces the
test card in its slot; it plays from its start, muted, for the slot's length. To start a clip later, add
`trim: <seconds>` to that slot in `src/script.ts`.

| ID | At | Length | What to record |
|---|---|---|---|
| L1 | 0:00.0 | 9 s | A reader's death, close up: badge counts to $0.00, shiver, topple, ghost, gravestone |
| L2 | 0:55.5 | 14 s | Place the colony: find the floor, tap, the founders pop onto the desk with confetti |
| L14 | 1:09.5 | 7.5 s | The colony standing on the desk, wide, the agents' names floating over them |
| L3 | 1:28.5 | 8.5 s | Close on one agent's chest badge: the dollar counter and its ring ticking as rent comes out |
| L4 | 1:37.0 | 9.5 s | A trade bubble over an agent: what it did and why, in its own words |
| L5 | 1:46.5 | 10.5 s | HashScan (testnet): an agent's own account, a SaucerSwap swap, then the colony's HCS topic scrolling |
| L6 | 2:19.5 | 10.5 s | The time-lapse through the September rally, bubbles flying, the 'vs holding' scoreboard in frame |
| L7 | 2:30.0 | 9.5 s | 'Won the season!' with confetti, then a baby agent bursting out of a gravestone: 'Reborn! Gen 1' |
| L8 | 2:59.0 | 6 s | The family chart standing in the room: agentoscolony.eth on top, parents and children, the dead greyed out |
| L9 | 3:05.0 | 6.5 s | The ENS app (Sepolia): a nested name like reader-dd9d.reader-6cdc.agentoscolony.eth and its records |
| L10 | 3:19.5 | 10 s | The yellow law popup in the room ('Change a law? ... I am close to starving'), approved with a pinch |
| L11 | 3:29.5 | 9 s | 'Make It Cheat' on an agent's card, and both red pills: its own fitness score, a foreign contract |
| L12 | 3:38.5 | 4.5 s | Etherscan (Sepolia): the reverted cheat transactions, the time-locked law, the owner's approval |
| L13 | 3:56.0 | 7 s | Pull back from the colony on the desk: the bots, the family chart and the scoreboard all in view |

Record a couple of seconds more than each length, so there is room to trim.

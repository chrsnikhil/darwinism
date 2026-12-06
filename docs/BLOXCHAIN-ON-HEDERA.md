# A Bloxchain governed account on Hedera: feasibility note

6 December 2026. Read-only research: nothing deployed, nothing spent. The Bloxchain team offered help
("you can deploy the bloxchain infra on Hedera and try to create a custom account that is lighter").

## The problem

All six catalog contracts deploy on Hedera testnet, but minting a `BasicAccount` (`cloneBlox`, or
`cloneBloxDeterministic`, whose docs say "send with gas limit 16777216") needs about 16.5M gas, and
Hedera caps a transaction at 15M. The clone itself is a minimal proxy and cheap; the weight is in
`initialize`.

## Where the gas goes

`Account.initialize` runs three component initializers in one transaction, and each loads its
function schemas and role permissions into storage (`_loadDefinitions`):

| Component | Function schemas | Role permissions | Share by count | At ~16.5M total |
|---|---|---|---|---|
| SecureOwnable (owner, broadcaster, recovery, time-lock flows) | 16 | 28 | ~59% | ~9.7M |
| GuardController (execution, target whitelist) | 12 | 13 | ~33% | ~5.5M |
| RuntimeRBAC (custom roles) | 2 | 4 | ~8% | ~1.3M |

The shares assume gas scales with what each component stores; they are an estimate from the
definitions (`core/*/lib/definitions/*Definitions.sol` in `@bloxchain/contracts` 2.0.0), not a
measurement.

## Two ways to fit under 15M

1. **A staged initialize** (preferred; nothing removed). A custom account that inherits `Account`
   and loads the components in two transactions: the base state machine and SecureOwnable first
   (~10M), then GuardController and RuntimeRBAC (~7M). It is usable only after the second stage, which
   only the initializing owner can call, once.
   - Risk: the window between the stages. The account must refuse every action until it is complete,
     and stage two must not be callable by anyone else. This is the part to design with Bloxchain.
2. **A trimmed account.** Load only the schemas the colony uses. It is simpler to build, but it drops
   flows and needs Bloxchain's view on which removals are safe.

## What it would take

- Deploy the custom implementation and a factory (or call the stages directly) on Hedera testnet:
  roughly 10-30 HBAR of gas, depending on contract size.
- Point `colony/src/sepolia/governance.ts` at Hedera's JSON-RPC relay. Viem works there; the colony's
  agents already sign Hedera EVM transactions (`colony/src/hedera/identity.ts`).
- Re-run the role, guard and ColonyLaws setup (`scripts/sepolia-setup.ts`, generalised to a chain).
- About half a day, with Bloxchain's review of the staged initialize.

## The payoff

The government would live on the same chain as the colony. There would be no Sepolia bridge, and the
engine would no longer be trusted to carry births and deaths across. It would be the first Bloxchain
governed account on Hedera.

## Questions for the Bloxchain team

1. Is a staged initialize acceptable, and how should the account guard the window between stages?
2. If trimming instead: which SecureOwnable flows can a governed account safely omit?
3. Can `_loadDefinitions` be called from a post-initialize function in 2.0.0 without breaking an
   invariant (for example `true // Enforce all function schemas are protected`)?

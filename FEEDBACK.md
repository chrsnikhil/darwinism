# Builder feedback

Notes for the sponsors' teams, from building Agent OS during ETHGlobal Agentic Markets.

## Bloxchain (ParticleCS): @bloxchain/sdk 2.0.2, @bloxchain/contracts 2.0.0

What worked well: the official CreateX catalog (same addresses everywhere), `flowReadiness`, the
`explainError` decoder, and the docs page "Five things the revert will teach you", which predicted
our first failure exactly (`HandlerForSelectorMismatch`: runtime-registered selectors must name
themselves as their handler; `resolveHandlerForSelectors` fixed it).

Issues we hit (filed as issues, not PRs, per CONTRIBUTING):
1. **`ROLES.*` constants are double hex-encoded** in 2.0.2 (66 bytes, not 32), so viem throws
   `AbiEncodingBytesSizeMismatchError`. Workaround: `keccak256(toBytes("OWNER_ROLE"))`.
2. **A failed role or guard batch still mines as success.** The failure is only in the inner
   outcome (e.g. `ConflictingMetaTxPermissions`); integrators must call `readInnerOutcomes` every
   time. A `throwOnInnerFailure` option, or a louder doc note, would save time.
3. **Doc example signs the wrong way.** `guard-controller.md` signs the meta-transaction with
   `signMessage({ message: { raw } })`, which adds the personal-sign prefix; the SDK itself signs
   the raw digest. We used `MetaTransactionSigner.signMetaTransactionWithWallet`.
4. **The artifact ABI has a type ethers v6 cannot parse** (`EngineBlox.TxAction` in
   `createMetaTxParams`). viem and the SDK are fine; ethers users need to drop that fragment.
5. **Hedera cannot host a governed account.** All six catalog contracts deploy on Hedera testnet,
   but `cloneBlox` (and a separate `initialize`) needs ~16.5M gas and Hedera caps a transaction at
   15M (`MAX_GAS_LIMIT_EXCEEDED`). Worth a line in "Other networks".
6. **Design gap (reported privately through SECURITY.md):** `ConflictingMetaTxPermissions` stops one
   role from holding both the sign and the execute half of a meta-transaction, but the check is per
   role. A wallet in two roles (one per half) can sign and submit its own requests with no owner or
   broadcaster involved. It needs an owner to grant both roles, so it is a configuration footgun,
   not an exploit; a wallet-level check would close it.

## Hedera

- The SDK's `AccountBalanceQuery` is deprecated mid-flow (it throws); the mirror node is the way.
- Swaps into a token through SaucerSwap with `maxAutomaticTokenAssociations = -1` work, but the
  automatic association inside the contract call costs ~700K extra gas. Associating first is far
  cheaper. Worth a note in the SaucerSwap / HTS docs for agent builders.
- The public mainnet relay (Hashio) blacklists SaucerSwap's QuoterV2 for `eth_call`, and the public
  mirror's contract-call endpoint answers 429; agents need another quote path on mainnet.
- `@x402/hedera` pins its own `@hiero-ledger/sdk`; a different SDK version in the app gives two
  copies and confusing errors. Pinning the same version (2.90.1) dedupes it.
- The x402 discovery list on Blocky402 has very few Hedera services; a directory that agents can
  register in would help the "agents paying agents" story.

## ENS

- ENSv2 on Sepolia worked as documented once we used the addresses from docs.ens.domains; the
  `deployments/sepolia` folder on contracts-v2 `main` is an older set and is easy to pick by mistake.
- Enhanced Access Control has no per-name scope on a resolver, so "let an agent edit its own
  records" means one PermissionedResolver per agent. Saying this next to the agent examples in the
  docs would save every agent builder the same discovery.
- ENSIP-28 and ENSIP-31 data records are not in viem or ensjs's ENSv2 `setRecords` yet; we encoded
  `setData` by hand.

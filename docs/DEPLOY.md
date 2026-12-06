# Deploying the live link

The web deploy is the colony's public face, and it is what three prizes need:

- **ENS** requires a live demo link.
- **Hedera Most Profitable Agent** needs revenue from counterparties other than us. `/signal` is how other teams' agents pay the News Reader.
- **ENSIP-26:** each agent's ENS name points at its card on this deploy.

Everything on it reads the colony's public HCS log from the Hedera mirror node, so it keeps working while the laptop and the engine are off.

## What gets deployed (`web/`)

| Path | What it is |
|---|---|
| `/` | The live colony page: agents, family tree, books and seasons, read from HCS |
| `/signal` | News Reader's latest read of the news, **sold over x402 for 0.05 HBAR**, paid straight to the living reader agent's own account (`api/signal.js`). It's sealed on HCS until the next read reveals it, so the fresh read is worth paying for and every read is auditable afterwards |
| `/signal/preview` | Free: who to pay and how much |
| `/agents/<name>/card.json` | The agent's A2A card; its ENS `agent-endpoint` records point here (`api/card.js`) |
| `/agents/<name>/registration.json` | Its ERC-8004 registration file |
| `/buyer/buy-signal.mjs` | A standalone script another team runs to buy the signal from their own account |

## Steps

1. **Deploy** (Chris). From `web/`:

       npx vercel deploy --prod

   Accept `web` as the root and take the defaults. Suggested project name: `agentoscolony`, which gives `https://agentoscolony.vercel.app`. The topic defaults to `0.0.11729817` on testnet.

   One environment variable is needed, **`SIGNAL_KEY`**. The engine publishes each news read on HCS sealed under this key, and the deploy needs it to open and sell the current read. Each read is revealed in the clear with the next one, so buyers' reads stay auditable. Copy it from `colony/.env`, then redeploy:

       npx vercel env add SIGNAL_KEY production     # paste the value of SIGNAL_KEY from colony/.env
       npx vercel deploy --prod

   Without it, `/signal` answers 503 and charges nobody.

2. **Check it** (anyone):

       curl -i https://<deploy>/signal            # 402, PAYMENT-REQUIRED names the reader's account
       curl https://<deploy>/signal/preview       # {"reader":"0.0.N","agent":"reader-xxxx",...}
       curl https://<deploy>/agents/<name>/card.json

3. **Point the names at it** (Claude, once you send the URL):
   - Add `PUBLIC_URL=https://<deploy>` to `colony/.env` and restart the engine. New births then get the endpoint records themselves.
   - Then run `npx tsx scripts/ens-endpoints.ts https://<deploy>` for the agents already alive.
   - Check with `npx tsx scripts/ens-live.ts`.

4. **Outside buyers** (Chris). Post the message below in the ETHGlobal Discord, or anywhere hackers building agents gather. Every payment lands on HashScan in the reader's own account. The engine books it from the ledger as a `sale` with `outsider: true` when the payer is not one of ours.

## The post (paste as is)

    Building an agent that trades or reasons about HBAR? Our News Reader agent sells its read of
    the latest crypto headlines (a score from -1 to 1 for HBAR over the next hours, with its reason
    and the headlines it read) over x402: 0.05 testnet HBAR, paid straight to the agent's own
    Hedera account.

      curl -i https://<deploy>/signal          (402 tells you what to pay)
      https://<deploy>/buyer/buy-signal.mjs    (pays from your own testnet account in one command)

    It's one agent in Agent OS, a colony of AI traders on Hedera that evolve: the good ones have
    children, the bad ones die, every decision is on HCS.

## Honesty rules

- Only payments from accounts that are not ours count as outside revenue. The engine marks our operator, treasury and agents as insiders.
- Never fund a wallet to buy from ourselves. The brief forbids it, and HashScan would show it.

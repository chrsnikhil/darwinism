// Top up the colony's treasury (it funds every newborn and pays the colony bank's and the death's
// fees) from the operator account, which the Hedera portal's faucet refills.
//   npx tsx scripts/fund-treasury.ts [HBAR]
import { sendHbar } from "../src/hedera/accounts.ts";
import { operator } from "../src/hedera/net.ts";
import { Store } from "../src/colony/state.ts";
import { cfg } from "../src/config.ts";

const hbar = Number(process.argv[2] ?? 200);
const c = new Store(cfg.DATA_DIR).load();
if (!c) throw new Error("no colony yet");
const tx = await sendHbar(operator(), c.treasury.id, hbar, "top up the colony treasury");
console.log(`sent ${hbar} HBAR to the treasury ${c.treasury.id}: https://hashscan.io/${cfg.NETWORK}/transaction/${tx}`);

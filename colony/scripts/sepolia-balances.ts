// Sepolia ETH left on the colony's three keys (deployer/owner, relayer, referee) and the gas price.
//   npx tsx scripts/sepolia-balances.ts
import { createPublicClient, formatEther, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { cfg } from "../src/config.ts";

const pc = createPublicClient({ chain: sepolia, transport: http(cfg.SEPOLIA_RPC) });
const keys: Record<string, string | undefined> = { owner: cfg.SEPOLIA_KEY, relayer: process.env.SEPOLIA_RELAYER_KEY, referee: process.env.SEPOLIA_REFEREE_KEY };
for (const [role, k] of Object.entries(keys)) {
  if (!k) continue;
  const a = privateKeyToAccount((k.startsWith("0x") ? k : "0x" + k) as Hex).address;
  console.log(role.padEnd(8), a, formatEther(await pc.getBalance({ address: a })), "ETH");
}
console.log("gas price", (Number(await pc.getGasPrice()) / 1e9).toFixed(3), "gwei");

// Top up the relayer (it pays gas for every relayed Sepolia call) from the owner key.
//   npx tsx scripts/fund-relayer.ts [ETH]
import { createPublicClient, createWalletClient, formatEther, http, parseEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { cfg } from "../src/config.ts";

const amount = process.argv[2] ?? "0.01";
const hex = (k: string) => (k.startsWith("0x") ? k : "0x" + k) as Hex;
const owner = privateKeyToAccount(hex(cfg.SEPOLIA_KEY!));
const relayer = privateKeyToAccount(hex(process.env.SEPOLIA_RELAYER_KEY!)).address;
const transport = http(cfg.SEPOLIA_RPC);
const pc = createPublicClient({ chain: sepolia, transport });
const hash = await createWalletClient({ account: owner, chain: sepolia, transport }).sendTransaction({ to: relayer, value: parseEther(amount) });
await pc.waitForTransactionReceipt({ hash });
console.log(`sent ${amount} ETH to the relayer ${relayer}: https://sepolia.etherscan.io/tx/${hash}`);
console.log("relayer now", formatEther(await pc.getBalance({ address: relayer })), "ETH");

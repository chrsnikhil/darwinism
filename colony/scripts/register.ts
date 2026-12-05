// The colony's register on Sepolia: every life ColonyLaws holds (birth, death, fitness).
//   npx tsx scripts/register.ts
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, http, type Address } from "viem";
import { sepolia } from "viem/chains";
import { cfg } from "../src/config.ts";
import LAWS from "../contracts/ColonyLaws.json" with { type: "json" };

const s = JSON.parse(fs.readFileSync(path.join(cfg.DATA_DIR, "sepolia.json"), "utf8"));
const pc = createPublicClient({ chain: sepolia, transport: http(cfg.SEPOLIA_RPC) });
const read = (functionName: string, args: unknown[] = []) => pc.readContract({ address: s.laws as Address, abi: LAWS.abi, functionName, args }) as Promise<any>;

const count = Number(await read("population").catch(() => 0n));
console.log(`ColonyLaws ${s.laws}: ${count} lives`);
for (let i = 0; i < count; i++) {
  const name = await read("names", [BigInt(i)]);
  const l = await read("life", [name]);
  const when = (t: bigint) => (t ? new Date(Number(t) * 1000).toISOString().slice(0, 16) : "-");
  console.log(`${name.padEnd(16)} born ${when(l.born)}  died ${when(l.died)}  fitness ${(Number(l.fitness) / 1e4).toFixed(2)}%  ${l.hedera}${l.cause ? "  " + l.cause : ""}`);
}

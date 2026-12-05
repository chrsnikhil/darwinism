/** Read the colony account's governance state on Sepolia (functions, whitelist, roles). Read-only. */
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, createWalletClient, http, keccak256, toBytes, toFunctionSelector, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { GuardController } from "@bloxchain/sdk";
import { cfg } from "../src/config.ts";

const s = JSON.parse(fs.readFileSync(path.join(cfg.DATA_DIR, "sepolia.json"), "utf8"));
const pc = createPublicClient({ chain: sepolia, transport: http(cfg.SEPOLIA_RPC) });
// the account's views answer only authorized callers, so read as the owner
const owner = createWalletClient({ account: privateKeyToAccount(cfg.SEPOLIA_KEY as Hex), chain: sepolia, transport: http(cfg.SEPOLIA_RPC) });
const gc = new GuardController(pc as any, owner as any, s.colonyAccount as Address, sepolia);
const supported = (await gc.getSupportedFunctions()) as string[];
for (const sig of ["recordBirth(string,string,string,string)", "recordDeath(string,string)", "recordFitness(string,int256)", "setLaw(bytes32,int256)"]) {
  const sel = toFunctionSelector(sig);
  const reg = supported.map((x) => x.toLowerCase()).includes(sel);
  const wl = reg ? ((await gc.getFunctionWhitelistTargets(sel)) as string[]).map((x) => x.toLowerCase()) : [];
  console.log(sig.padEnd(42), "registered", reg, "| whitelisted laws", wl.includes(s.laws.toLowerCase()));
}
const roles = ((await gc.getSupportedRoles()) as string[]).map((x) => x.toLowerCase());
for (const name of ["COLONY_REFEREE", "COLONY_AGENT"]) console.log(name, "exists", roles.includes(keccak256(toBytes(name)).toLowerCase()));

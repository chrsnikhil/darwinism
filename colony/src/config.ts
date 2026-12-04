import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

export const ROOT = path.resolve(import.meta.dirname, "..");
dotenv.config({ path: path.join(ROOT, ".env"), quiet: true });

const Env = z.object({
  NETWORK: z.enum(["testnet", "mainnet"]).default("testnet"),
  /** the account that funds the colony (creates the treasury) */
  OPERATOR_ID: z.string().regex(/^0\.0\.\d+$/).optional(),
  OPERATOR_KEY: z.string().optional(),
  PORT: z.coerce.number().default(8790),
  TICK_SECONDS: z.coerce.number().default(120),
  BRAIN: z.string().default("genes"),
  SEPOLIA_RPC: z.string().default("https://ethereum-sepolia-rpc.publicnode.com"),
  SEPOLIA_KEY: z.string().optional(),
  DATA_DIR: z.string().optional(),
  /** a public URL for this engine (for the x402 resource and ENS endpoint records) */
  PUBLIC_URL: z.string().optional(),
});

const parsed = Env.parse(process.env);
/** testnet keeps data/ (where the first colony lives); mainnet gets data/mainnet */
export const cfg = { ...parsed, DATA_DIR: parsed.DATA_DIR ?? path.join(ROOT, parsed.NETWORK === "mainnet" ? "data/mainnet" : "data") };
export type Config = typeof cfg;

export const MIRROR = { testnet: "https://testnet.mirrornode.hedera.com", mainnet: "https://mainnet.mirrornode.hedera.com" }[cfg.NETWORK];
export const RELAY = { testnet: "https://testnet.hashio.io/api", mainnet: "https://mainnet.hashio.io/api" }[cfg.NETWORK];
export const HASHSCAN = `https://hashscan.io/${cfg.NETWORK}`;

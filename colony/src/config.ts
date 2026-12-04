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
  DATA_DIR: z.string().default(path.join(ROOT, "data")),
  /** a public URL for this engine (for the x402 resource and ENS endpoint records) */
  PUBLIC_URL: z.string().optional(),
});

export type Config = z.infer<typeof Env>;
export const cfg: Config = Env.parse(process.env);

export const MIRROR = { testnet: "https://testnet.mirrornode.hedera.com", mainnet: "https://mainnet.mirrornode.hedera.com" }[cfg.NETWORK];
export const RELAY = { testnet: "https://testnet.hashio.io/api", mainnet: "https://mainnet.hashio.io/api" }[cfg.NETWORK];
export const HASHSCAN = `https://hashscan.io/${cfg.NETWORK}`;

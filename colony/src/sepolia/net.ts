import {
  createPublicClient,
  createWalletClient,
  decodeErrorResult,
  decodeFunctionResult,
  encodeFunctionData,
  http,
  keccak256,
  nonceManager,
  toHex,
  type Abi,
  type ContractFunctionArgs,
  type ContractFunctionName,
  type ContractFunctionReturnType,
  type Address,
  type Hex,
  type LocalAccount,
  type Log,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { eacErrors } from "@ensdomains/ensjs-abi/v2/enhancedAccessControl";
import { ethRegistrarErrors } from "@ensdomains/ensjs-abi/v2/ethRegistrar";
import { permissionedResolverErrors } from "@ensdomains/ensjs-abi/v2/permissionedResolver";
import { cfg } from "../config.ts";

export const SEPOLIA_CHAIN_ID = 11155111;

/** ENSv2 Sepolia deployment of 2026-10-01 (docs.ens.domains/learn/deployments) and the ERC-8004 registry */
export const ADDR = {
  ethRegistrar: "0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3",
  ethRegistry: "0xD4eBcbBdF463C9c45784603Db0dDD499BC44A8B4",
  factory: "0xDa70306C98E97eCe36F997a21368e53298572991",
  userRegistryImpl: "0x0822d199699f0a9D378617817a1439663234a126",
  resolverImpl: "0x115eb53F0c60696633855F90b138178Fb40b2b2C",
  universalResolver: "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe",
  usdc: "0x240b0316Df57887DBBE58b586508b19e633a14aa",
  identityRegistry: "0x8004A818BFB912233c491871b3d84c89A494BD9e",
} as const satisfies Record<string, Address>;

/** the EVM chain id of the Hedera network the colony lives on (295 mainnet, 296 testnet) */
export const hederaChainId = (): number => (cfg.NETWORK === "mainnet" ? 295 : 296);

const DER_SECP256K1 = "3030020100300706052b8104000a04220420";

/**
 * A secp256k1 private key as 0x-hex: raw hex (with or without 0x, the Hedera SDK's `toStringRaw()`)
 * or a DER-encoded ECDSA key. The error never echoes the input.
 */
/** what a Sepolia transaction tips: at least 0.001 gwei (so it is mined), at most 0.1 gwei */
const MIN_TIP = 1_000_000n;
const MAX_TIP = 100_000_000n;

export function toPrivateKey(k: string): Hex {
  let h = k.trim().replace(/^0x/i, "").toLowerCase();
  if (h.startsWith(DER_SECP256K1) && h.length === DER_SECP256K1.length + 64) h = h.slice(DER_SECP256K1.length);
  if (!/^[0-9a-f]{64}$/.test(h)) throw new Error("not a secp256k1 private key (expected 64 hex characters or a DER ECDSA key)");
  return `0x${h}`;
}

/** a signer; the shared nonce manager keeps sequential sends right even when an RPC node lags */
export const accountOf = (key: string): LocalAccount => privateKeyToAccount(toPrivateKey(key), { nonceManager });

/** the colony's Sepolia deployer (SEPOLIA_KEY in colony/.env) */
export function deployerAccount(): LocalAccount {
  if (!cfg.SEPOLIA_KEY) throw new Error("SEPOLIA_KEY must be set in colony/.env");
  return accountOf(cfg.SEPOLIA_KEY);
}

/** viem clients for Sepolia from cfg; `account` is the given key's (or the deployer's) when one is set */
export function sepoliaClients(key?: string) {
  const transport = http(cfg.SEPOLIA_RPC, { retryCount: 4, timeout: 30_000 });
  const publicClient: PublicClient = createPublicClient({ chain: sepolia, transport });
  const k = key ?? cfg.SEPOLIA_KEY;
  const account = k ? accountOf(k) : undefined;
  const wallet = (acct: LocalAccount): WalletClient => createWalletClient({ chain: sepolia, transport, account: acct });
  return { publicClient, account, wallet };
}

// ---------------------------------------------------------------------------------------------
// Executors: every write in ens.ts / erc8004.ts goes through one, so the same code path runs
// live (real transactions) or simulated (eth_simulateV1 against real Sepolia state, no ETH needed).
// ---------------------------------------------------------------------------------------------

export type Call = { to: Address; data: Hex; value?: bigint };
export type Sent = { hash: Hex; logs: Log[]; gasUsed: bigint };
export type TraceStep = { what: string; from: Address; to: Address; gasUsed: bigint; hash: Hex };

export interface Exec {
  readonly kind: "live" | "sim";
  /** eth_call against current state (simulated state in sim mode); throws a decoded revert */
  call(c: Call, from?: Address): Promise<Hex>;
  /** send and wait; throws a decoded revert */
  send(from: LocalAccount, c: Call, what: string): Promise<Sent>;
  /** latest block timestamp */
  now(): Promise<bigint>;
  /** live: wait in real time; sim: the next simulated block is `seconds` later */
  sleep(seconds: number): Promise<void>;
  balance(a: Address): Promise<bigint>;
  /** every transaction sent so far */
  readonly trace: TraceStep[];
}

/** every custom error the ENSv2 contracts we touch can raise, for readable reverts */
const ERRORS = [
  ...eacErrors,
  ...ethRegistrarErrors,
  ...permissionedResolverErrors,
  { type: "error", name: "EACUnauthorizedAccountRoles", inputs: [{ name: "resource", type: "uint256" }, { name: "roleBitmap", type: "uint256" }, { name: "account", type: "address" }] },
  { type: "error", name: "LabelAlreadyRegistered", inputs: [{ name: "label", type: "string" }] },
  { type: "error", name: "LabelAlreadyReserved", inputs: [{ name: "label", type: "string" }] },
  { type: "error", name: "LabelExpired", inputs: [{ name: "tokenId", type: "uint256" }] },
  { type: "error", name: "CannotSetPastExpiry", inputs: [{ name: "expiry", type: "uint64" }] },
  { type: "error", name: "VerificationFailed", inputs: [{ name: "proxy", type: "address" }] },
  { type: "error", name: "ERC20InsufficientBalance", inputs: [{ name: "sender", type: "address" }, { name: "balance", type: "uint256" }, { name: "needed", type: "uint256" }] },
  { type: "error", name: "ERC20InsufficientAllowance", inputs: [{ name: "spender", type: "address" }, { name: "allowance", type: "uint256" }, { name: "needed", type: "uint256" }] },
  { type: "error", name: "ERC721NonexistentToken", inputs: [{ name: "tokenId", type: "uint256" }] },
] as const satisfies Abi;

/** a readable name for revert data */
export function explainRevert(data: Hex | undefined): string {
  if (!data || data === "0x") return "reverted without data";
  try {
    const e = decodeErrorResult({ abi: ERRORS, data });
    return `${e.errorName}(${(e.args ?? []).map(String).join(", ")})`;
  } catch {
    return `reverted with ${data.slice(0, 10)}`;
  }
}

/** the raw revert data inside a viem error, if any */
function revertData(e: unknown): Hex | undefined {
  let x: any = e;
  for (let i = 0; x && i < 8; i++, x = x.cause) {
    if (typeof x.data === "string" && x.data.startsWith("0x")) return x.data as Hex;
    if (typeof x.data?.data === "string") return x.data.data as Hex;
  }
  return undefined;
}

export class RevertError extends Error {
  constructor(public what: string, public data: Hex | undefined, detail?: string) {
    super(`${what}: ${detail ?? explainRevert(data)}`);
  }
}

export function liveExec(o: { log?: (line: string) => void } = {}): Exec {
  const { publicClient, wallet } = sepoliaClients();
  const wallets = new Map<Address, WalletClient>();
  const trace: TraceStep[] = [];
  let minBlock = 0n;
  return {
    kind: "live",
    trace,
    // reads never go behind the last receipt: a load-balanced RPC can answer from a lagging node
    async call(c, from) {
      for (let i = 0; ; i++) {
        try {
          const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
          const r = await publicClient.call({ to: c.to, data: c.data, value: c.value, account: from, blockNumber: latest > minBlock ? latest : minBlock });
          return r.data ?? "0x";
        } catch (e) {
          const d = revertData(e);
          if (d) throw new RevertError("call", d);
          if (i < 10 && /header not found|unknown block|block not found|missing trie node|cannot query unfinalized/i.test(String((e as Error)?.message))) {
            await new Promise((r) => setTimeout(r, 2000));
            continue;
          }
          throw e;
        }
      }
    },
    async send(from, c, what) {
      let w = wallets.get(from.address);
      if (!w) wallets.set(from.address, (w = wallet(from)));
      let hash: Hex;
      // Sepolia's base fee is tiny but jumpy. A tip between 0.001 and 0.1 gwei, and a max fee of
      // three times the current base: a base-fee jump can't strand the transaction (a stuck nonce
      // holds up every later one from the same key), and an agent's 0.0003 ETH still covers
      // hundreds of record writes (the balance must cover gas x max fee)
      const block = await publicClient.getBlock().catch(() => null);
      const est = await publicClient.estimateMaxPriorityFeePerGas().catch(() => MIN_TIP);
      const tip = est < MIN_TIP ? MIN_TIP : est > MAX_TIP ? MAX_TIP : est;
      const feeOpts = block?.baseFeePerGas != null ? { maxPriorityFeePerGas: tip, maxFeePerGas: block.baseFeePerGas * 3n + tip } : {};
      try {
        hash = await w.sendTransaction({ account: from, chain: sepolia, to: c.to, data: c.data, value: c.value, ...feeOpts });
      } catch (e) {
        const d = revertData(e);
        if (d) throw new RevertError(what, d);
        throw e;
      }
      const r = await publicClient.waitForTransactionReceipt({ hash, timeout: 300_000 });
      if (r.status !== "success") throw new RevertError(what, undefined, `reverted on-chain in ${hash}`);
      if (r.blockNumber > minBlock) minBlock = r.blockNumber;
      trace.push({ what, from: from.address, to: c.to, gasUsed: r.gasUsed, hash });
      o.log?.(`${what}: ${hash}`);
      return { hash, logs: r.logs, gasUsed: r.gasUsed };
    },
    async now() {
      return (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
    },
    sleep: (s) => new Promise((r) => setTimeout(r, Math.max(0, s) * 1000)),
    balance: (a) => publicClient.getBalance({ address: a }),
  };
}

type SimCall = { from: Address; to: Address; data: Hex; value?: bigint };

/**
 * A dry-run executor: every `send` is appended to a chain of eth_simulateV1 blocks on top of one
 * pinned Sepolia block, and the whole chain is re-simulated, so later reads and writes see earlier
 * ones. Every block has an explicit timestamp (12 s apart; `sleep` opens a later one for the
 * commit-reveal wait), and every re-run checks that the calls accepted before still succeed. Gas
 * is free here (validation off), so unfunded accounts can run the full flow.
 */
export function simExec(o: { publicClient?: PublicClient; log?: (line: string) => void } = {}): Exec {
  const pc = o.publicClient ?? sepoliaClients().publicClient;
  const blocks: { time: bigint; calls: SimCall[] }[] = [];
  const trace: TraceStep[] = [];
  let base: { number: bigint; timestamp: bigint } | undefined;
  const run = async (extra?: SimCall) => {
    if (!base) {
      const b = await pc.getBlock({ blockTag: "latest" });
      base = { number: b.number, timestamp: b.timestamp };
      blocks.push({ time: b.timestamp + 12n, calls: [] });
    }
    const last = blocks.length - 1;
    const res = await pc.simulateBlocks({
      blockNumber: base.number,
      blocks: blocks.map((b, i) => ({
        blockOverrides: { time: b.time },
        calls: [...b.calls, ...(i === last && extra ? [extra] : [])].map((c) => ({ account: c.from, to: c.to, data: c.data, value: c.value })),
      })),
    });
    // the chain must replay exactly as it was accepted
    res.forEach((b, i) =>
      b.calls.slice(0, blocks[i].calls.length).forEach((c, j) => {
        if (c.status !== "success") throw new RevertError(`replay of block ${i} call ${j}`, c.data);
      }),
    );
    return res;
  };
  const lastCall = (res: Awaited<ReturnType<typeof run>>) => res[res.length - 1].calls[res[res.length - 1].calls.length - 1];
  const now = async () => {
    if (!blocks.length) await run();
    return blocks[blocks.length - 1].time;
  };
  return {
    kind: "sim",
    trace,
    async call(c, from) {
      const res = await run({ from: from ?? "0x0000000000000000000000000000000000000001", ...c });
      const r = lastCall(res);
      if (r.status !== "success") throw new RevertError("call", r.data);
      return r.data;
    },
    async send(from, c, what) {
      const call: SimCall = { from: from.address, ...c };
      const res = await run(call);
      const r = lastCall(res);
      if (r.status !== "success") throw new RevertError(what, r.data);
      blocks[blocks.length - 1].calls.push(call);
      const hash = keccak256(toHex(`sim:${trace.length}:${what}`));
      trace.push({ what, from: from.address, to: c.to, gasUsed: r.gasUsed, hash });
      o.log?.(`${what}: simulated, ${r.gasUsed} gas`);
      return { hash, logs: r.logs ?? [], gasUsed: r.gasUsed };
    },
    now,
    async sleep(seconds) {
      const t = await now();
      blocks.push({ time: t + BigInt(Math.max(1, Math.ceil(seconds))), calls: [] });
    },
    balance: (a) => pc.getBalance({ address: a }),
  };
}

let shared: Exec | undefined;
/** the live executor used when a caller passes none */
export const defaultExec = (): Exec => (shared ??= liveExec());

/** options every write takes: an executor (default live) and the deployer (default SEPOLIA_KEY) */
export type Opts = { exec?: Exec; deployer?: LocalAccount };
export type Ctx = { exec: Exec; me: LocalAccount };
export const ctxOf = (o: Opts = {}): Ctx => ({ exec: o.exec ?? defaultExec(), me: o.deployer ?? deployerAccount() });

/** a typed view call through an executor (so reads see simulated state in sim mode) */
export async function read<const A extends Abi, F extends ContractFunctionName<A, "pure" | "view">>(
  exec: Exec,
  address: Address,
  abi: A,
  functionName: F,
  args: ContractFunctionArgs<A, "pure" | "view", F>,
): Promise<ContractFunctionReturnType<A, "pure" | "view", F>> {
  const data = encodeFunctionData({ abi, functionName, args } as any);
  const out = await exec.call({ to: address, data });
  return decodeFunctionResult({ abi, functionName, data: out } as any) as ContractFunctionReturnType<A, "pure" | "view", F>;
}

export const sameAddr = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

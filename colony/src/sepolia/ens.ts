/**
 * The colony's family tree as an ENSv2 subtree on Sepolia.
 *
 *   agentoscolony.eth                          ETHRegistry -> colony UserRegistry + colony resolver
 *   watcher-74a7.agentoscolony.eth             colony UserRegistry -> the agent's own resolver
 *   kid-1b2c.watcher-74a7.agentoscolony.eth    watcher's UserRegistry (made at its first child)
 *
 * Every agent gets its OWN PermissionedResolver: Enhanced Access Control roles cover every name a
 * resolver serves, so a shared resolver would let any agent rewrite any other agent. The deployer
 * keeps every role; the agent's EVM key (the same secp256k1 key as its Hedera ECDSA account) gets
 * root ROLE_SET_TEXT | ROLE_SET_DATA on its own resolver only, and loses them when it dies.
 *
 * Records: ENSIP-26 (agent-context, agent-endpoint[...]), ENSIP-25 (agent-registration[...]),
 * ENSIP-28 (accounts[<chain>] + consent proofs), ENSIP-31 (payment-preference), plus colony texts.
 *
 * Every write goes through an `Exec` (net.ts): live transactions by default, or eth_simulateV1.
 */
import {
  concat,
  decodeAbiParameters,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  hexToBigInt,
  hexToBytes,
  isAddress,
  keccak256,
  labelhash,
  namehash,
  pad,
  parseAbi,
  parseEventLogs,
  recoverTypedDataAddress,
  size,
  slice,
  stringToHex,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
  type LocalAccount,
} from "viem";
import { normalize, packetToBytes } from "viem/ens";
import {
  ethRegistrarAvailableSnippet,
  ethRegistrarCommitSnippet,
  ethRegistrarCommitmentsSnippet,
  ethRegistrarGetRegisterPriceSnippet,
  ethRegistrarMakeCommitmentSnippet,
  ethRegistrarRegisterSnippet,
} from "@ensdomains/ensjs-abi/v2/ethRegistrar";
import {
  permissionedRegistryGetResolverSnippet,
  permissionedRegistryGetStateSnippet,
  permissionedRegistryGetSubregistrySnippet,
} from "@ensdomains/ensjs-abi/v2/permissionedRegistry";
import {
  permissionedResolverGrantRootRolesSnippet,
  permissionedResolverHasRootRolesSnippet,
  permissionedResolverInitializeSnippet,
  permissionedResolverMulticallSnippet,
  permissionedResolverResolveSnippet,
  permissionedResolverRevokeRootRolesSnippet,
  permissionedResolverSetAddressSnippet,
  permissionedResolverSetDataSnippet,
  permissionedResolverSetTextSnippet,
} from "@ensdomains/ensjs-abi/v2/permissionedResolver";
import {
  userRegistryInitializeSnippet,
  userRegistryRegisterSnippet,
  userRegistrySetParentSnippet,
  userRegistrySetSubregistrySnippet,
} from "@ensdomains/ensjs-abi/v2/userRegistry";
import {
  proxyDeployedEventSnippet,
  verifiableFactoryDeployProxySnippet,
  verifiableFactoryVerifyContractSnippet,
} from "@ensdomains/ensjs-abi/v2/verifiableFactory";
import { universalResolverFindResolverSnippet, universalResolverResolveSnippet } from "@ensdomains/ensjs-abi/universalResolver";
import { RESOLVER_ALL_ROLES, RESOLVER_ROLE_SET_DATA, RESOLVER_ROLE_SET_TEXT } from "@ensdomains/ensjs/utils/v2";
import { ADDR, RevertError, SEPOLIA_CHAIN_ID, accountOf, ctxOf, defaultExec, hederaChainId, read, sameAddr, type Ctx, type Opts } from "./net.ts";

// ---------------------------------------------------------------------------------------------
// constants and ABIs the snippets do not cover
// ---------------------------------------------------------------------------------------------

/** every registry role and admin role (nybble-packed, same shape as ensjs' deploySubregistry default) */
export const REGISTRY_ALL_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111n;
/** what an agent may do on its own resolver: text and data records, nothing else */
export const AGENT_RESOLVER_ROLES = RESOLVER_ROLE_SET_TEXT | RESOLVER_ROLE_SET_DATA;
/**
 * Roles the agent gets on its own name token: none. It holds the token (the ENS app shows the agent
 * as owner) but cannot transfer it (no ROLE_CAN_TRANSFER_ADMIN) or repoint it; the colony's root
 * roles on the registry manage it, so dead ancestors stay in the tree.
 */
export const AGENT_TOKEN_ROLES = 0n;
export const STATUS = { AVAILABLE: 0, RESERVED: 1, REGISTERED: 2 } as const;
const YEAR = 365 * 86400;
const TWO_YEARS = 2 * YEAR;

const FACTORY_ABI = parseAbi(["function predictProxyAddress(address deployer, uint256 salt) view returns (address)"]);
const REGISTRY_EXTRA_ABI = parseAbi(["function getParent() view returns (address parent, string label)"]);
const REGISTRAR_AGE_ABI = parseAbi(["function MIN_COMMITMENT_AGE() view returns (uint64)", "function MAX_COMMITMENT_AGE() view returns (uint64)"]);
const USDC_ABI = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
]);
const RECORD_READ_ABI = parseAbi([
  "function text(bytes32 node, string key) view returns (string)",
  "function data(bytes32 node, string key) view returns (bytes)",
  "function addr(bytes32 node) view returns (address)",
  "function multicall(bytes[] data) returns (bytes[] results)",
]);

// ---------------------------------------------------------------------------------------------
// encoders (pure; unit-tested in test/ens.test.ts)
// ---------------------------------------------------------------------------------------------

/** DNS wire format, the `bytes name` every ENSv2 resolver setter takes */
export const dnsEncode = (name: string): Hex => toHex(packetToBytes(name));
/** the registry's label id (labelhash as uint256); any registry call taking `anyId` accepts it */
export const labelId = (label: string): bigint => hexToBigInt(labelhash(label));

export function assertLabel(label: string): void {
  let ok = false;
  try {
    ok = !!label && !label.includes(".") && normalize(label) === label;
  } catch {}
  if (!ok) throw new Error(`"${label}" is not a normalized single ENS label`);
}

/** ENSIP-11 coin type of an EVM chain */
export const evmCoinType = (chainId: number): bigint => (chainId === 1 ? 60n : 0x80000000n | BigInt(chainId));

/**
 * ERC-7930 interoperable address (v1, eip155 chain type 0x0000): version | chainType |
 * refLen | chainRef (big-endian, minimal) | addrLen | address. `address` omitted = a chain
 * identifier (ENSIP-31 uses it for the chain's native asset); `chainId` null = any chain.
 */
export function erc7930(chainId: number | bigint | null, address?: Address): Hex {
  let ref = "";
  if (chainId !== null) {
    const id = BigInt(chainId);
    if (id <= 0n) throw new Error(`bad chain id ${chainId}`);
    ref = id.toString(16);
    if (ref.length % 2) ref = "0" + ref;
  }
  if (address !== undefined && !isAddress(address, { strict: false })) throw new Error(`bad address ${address}`);
  const addr = address ? address.slice(2).toLowerCase() : "";
  if (!ref && !addr) throw new Error("an ERC-7930 address needs a chain, an address or both");
  const byte = (n: number) => n.toString(16).padStart(2, "0");
  return `0x00010000${byte(ref.length / 2)}${ref}${byte(addr.length / 2)}${addr}`;
}

export type Erc7930 = { chainType: number; chainRef: Hex; chainId: bigint | null; address: Hex | null; hex: Hex };

/** parse one ERC-7930 address at `offset` (bytes); throws on anything malformed */
export function parseErc7930(hex: Hex, offset = 0): Erc7930 & { end: number } {
  const b = hexToBytes(hex);
  const need = (n: number) => {
    if (b.length < n) throw new Error("truncated ERC-7930 address");
  };
  need(offset + 6);
  const version = (b[offset] << 8) | b[offset + 1];
  if (version !== 1) throw new Error(`unsupported ERC-7930 version ${version}`);
  const chainType = (b[offset + 2] << 8) | b[offset + 3];
  const refLen = b[offset + 4];
  need(offset + 5 + refLen + 1);
  const ref = b.slice(offset + 5, offset + 5 + refLen);
  const addrLen = b[offset + 5 + refLen];
  const start = offset + 6 + refLen;
  need(start + addrLen);
  if (refLen === 0 && addrLen === 0) throw new Error("ERC-7930 address with neither chain nor address");
  if (chainType === 0) {
    if (refLen > 0 && ref[0] === 0) throw new Error("eip155 chain reference has a leading zero");
    if (addrLen !== 0 && addrLen !== 20) throw new Error(`eip155 address of ${addrLen} bytes`);
  }
  const end = start + addrLen;
  return {
    chainType,
    chainRef: toHex(ref),
    chainId: chainType === 0 && refLen > 0 ? hexToBigInt(toHex(ref)) : null,
    address: addrLen ? toHex(b.slice(start, end)) : null,
    hex: toHex(b.slice(offset, end)),
    end,
  };
}

/** ENSIP-31 `payment-preference`: ERC-7930 entries concatenated, most preferred chain first per asset */
export const encodePaymentPreference = (entries: Hex[]): Hex => (entries.length ? concat(entries) : "0x");

/** parse an ENSIP-31 record; null when any entry is malformed (the spec says ignore the whole record) */
export function decodePaymentPreference(hex: Hex): Erc7930[] | null {
  if (hex === "0x") return [];
  const out: Erc7930[] = [];
  try {
    for (let at = 0, n = size(hex); at < n; ) {
      const e = parseErc7930(hex, at);
      out.push({ chainType: e.chainType, chainRef: e.chainRef, chainId: e.chainId, address: e.address, hex: e.hex });
      at = e.end;
    }
  } catch {
    return null;
  }
  return out;
}

/** ENSIP-26 */
export const agentEndpointKey = (protocol: string): string => `agent-endpoint[${protocol}]`;

/** ENSIP-25: `agent-registration[<ERC-7930 registry>][<agentId>]` */
export function agentRegistrationKey(registry7930: Hex, agentId: bigint | number | string): string {
  const id = String(agentId);
  if (!id || /[[\]]/.test(id)) throw new Error(`bad agent id ${id}`);
  return `agent-registration[${registry7930.toLowerCase()}][${id}]`;
}

/** the ERC-8004 IdentityRegistry on Sepolia as an ERC-7930 address */
export const IDENTITY_REGISTRY_7930: Hex = erc7930(SEPOLIA_CHAIN_ID, ADDR.identityRegistry);

/** ENSIP-25 text record proving the name belongs to ERC-8004 agent `agentId` on Sepolia: [key, "1"] */
export const agentRegistrationRecord = (agentId: bigint | number | string): [string, string] => [agentRegistrationKey(IDENTITY_REGISTRY_7930, agentId), "1"];

/** ENSIP-28 keys */
export const accountsKey = (chainId: number | bigint): string => `accounts[${BigInt(chainId)}]`;
export const accountProofKey = (chainId: number | bigint, account: Address): string => `accounts[${BigInt(chainId)}][${account.toLowerCase()}]`;
export const ACCOUNTS_CHAINS_KEY = "accounts-chains";

/** ENSIP-28 listing: consecutive 32-byte words, address in the low 20 bytes (abi.encode(a1, a2, ...), no length prefix) */
export const encodeAccounts = (accounts: Address[]): Hex => (accounts.length ? concat(accounts.map((a) => pad(a.toLowerCase() as Hex, { size: 32 }))) : "0x");
export function decodeAccounts(hex: Hex): Address[] {
  const n = size(hex);
  if (n % 32) throw new Error("accounts record is not a whole number of words");
  const out: Address[] = [];
  for (let i = 0; i < n; i += 32) out.push(getAddress(slice(hex, i + 12, i + 32)));
  return out;
}
/** ENSIP-28 `accounts-chains`: abi.encode(uint256 c1, uint256 c2, ...) */
export const encodeChainIds = (ids: (number | bigint)[]): Hex => (ids.length ? concat(ids.map((c) => pad(toHex(BigInt(c)), { size: 32 }))) : "0x");

/** ENSIP-28 proof: abi.encode(uint256 expiresAt, bytes signature) */
export const encodeAccountProof = (expiresAt: bigint, signature: Hex): Hex =>
  encodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], [expiresAt, signature]);
export function decodeAccountProof(hex: Hex): { expiresAt: bigint; signature: Hex } {
  const [expiresAt, signature] = decodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], hex);
  return { expiresAt, signature };
}

export const CONSENT_TYPES = {
  Consent: [
    { name: "node", type: "bytes32" },
    { name: "accountChainId", type: "uint256" },
    { name: "account", type: "address" },
    { name: "expiresAt", type: "uint256" },
  ],
} as const;

/** ENSIP-28 EIP-712 consent; the domain's chainId is the chain the NAME's records are on (Sepolia) */
export function consentTypedData(name: string, accountChainId: number | bigint, account: Address, expiresAt: bigint, recordsChainId: number = SEPOLIA_CHAIN_ID) {
  return {
    domain: { name: "ENS Name Owned Accounts", version: "1", chainId: recordsChainId },
    types: CONSENT_TYPES,
    primaryType: "Consent" as const,
    message: { node: namehash(name), accountChainId: BigInt(accountChainId), account: getAddress(account), expiresAt },
  };
}

/** an account's signed consent to be listed by `name` (ENSIP-28) */
export type AccountsConsent = { name: string; chainId: number; account: Address; expiresAt: bigint; signature: Hex };

/**
 * The agent signs, with its own key, its consent to be listed as `name`'s account on Hedera
 * (`hederaChainId` 296 testnet / 295 mainnet). The agent's Hedera ECDSA account and its EVM alias
 * share the key, so `agentEvm` is the alias; it has no code, so verifiers use ecrecover.
 */
export async function signAccountsConsent(
  agentKey: string,
  name: string,
  hederaChainId: number,
  agentEvm: Address,
  o: { expiresAt?: bigint; ttlSeconds?: number; recordsChainId?: number } = {},
): Promise<AccountsConsent> {
  const acct = accountOf(agentKey);
  if (!sameAddr(acct.address, agentEvm)) throw new Error(`the key does not control ${agentEvm}`);
  const ttl = o.ttlSeconds ?? YEAR;
  if (ttl <= 0 || ttl > TWO_YEARS) throw new Error("ENSIP-28 proofs last at most two years");
  const expiresAt = o.expiresAt ?? BigInt(Math.floor(Date.now() / 1000) + ttl);
  const signature = await acct.signTypedData(consentTypedData(name, hederaChainId, acct.address, expiresAt, o.recordsChainId));
  return { name, chainId: hederaChainId, account: acct.address, expiresAt, signature };
}

/** ENSIP-28 verification for an EOA-style account (ecrecover); the expiry rules are the spec's */
export async function verifyAccountsConsent(c: AccountsConsent & { recordsChainId?: number; now?: number }): Promise<boolean> {
  const now = BigInt(c.now ?? Math.floor(Date.now() / 1000));
  if (c.expiresAt === 0n || c.signature === "0x" || now >= c.expiresAt || c.expiresAt - now > BigInt(TWO_YEARS)) return false;
  try {
    const who = await recoverTypedDataAddress({ ...consentTypedData(c.name, c.chainId, c.account, c.expiresAt, c.recordsChainId), signature: c.signature });
    return who !== zeroAddress && sameAddr(who, c.account);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// records
// ---------------------------------------------------------------------------------------------

export type AgentRecords = {
  /** ENSIP-26 agent-context (free text / markdown) */
  context?: string;
  /** ENSIP-26 agent-endpoint[<protocol>] URLs */
  endpoints?: Partial<Record<"web" | "mcp" | "a2a", string>>;
  description?: string;
  url?: string;
  avatar?: string;
  species?: string;
  /** genome text (genome.ts dnaString) */
  dna?: string;
  generation?: number;
  /** parents' ENS names */
  parents?: string[];
  status?: "alive" | "dead";
  cause?: string;
  /** Hedera account id, 0.0.N */
  hedera?: string;
  /** ENSIP-25: ERC-8004 agent id on the Sepolia IdentityRegistry */
  agentId?: bigint | number | string;
  /** any other text records (fitness, books, ...) */
  texts?: Record<string, string>;
  /** ENSIP-28 consents (from signAccountsConsent) */
  accounts?: AccountsConsent[];
  /** ENSIP-31 entries (ERC-7930), e.g. [erc7930(296, usdcEvm), erc7930(296)] = USDC then HBAR on Hedera testnet */
  paymentPreference?: Hex[];
  /** address records: EVM address per coin type (60 = ETH; evmCoinType(296) = Hedera testnet) */
  addresses?: { coinType: bigint; address: Address }[];
};

/** the text records the colony reads back (readAgent) */
export const AGENT_TEXT_KEYS = [
  "agent-context",
  agentEndpointKey("web"),
  agentEndpointKey("mcp"),
  agentEndpointKey("a2a"),
  "description",
  "url",
  "avatar",
  "species",
  "dna",
  "generation",
  "parents",
  "status",
  "cause",
  "died",
  "hedera",
  "fitness",
  "books",
] as const;

export function textRecords(r: AgentRecords): [string, string][] {
  const out: [string, string][] = [];
  const put = (k: string, v: string | number | undefined) => {
    if (v !== undefined) out.push([k, String(v)]);
  };
  put("agent-context", r.context);
  for (const [p, url] of Object.entries(r.endpoints ?? {})) put(agentEndpointKey(p), url);
  put("description", r.description);
  put("url", r.url);
  put("avatar", r.avatar);
  put("species", r.species);
  put("dna", r.dna);
  put("generation", r.generation);
  if (r.parents) put("parents", r.parents.join(","));
  put("status", r.status);
  put("cause", r.cause);
  put("hedera", r.hedera);
  if (r.agentId !== undefined) out.push(agentRegistrationRecord(r.agentId));
  for (const [k, v] of Object.entries(r.texts ?? {})) put(k, v);
  return out;
}

export function dataRecords(r: AgentRecords): [string, Hex][] {
  const out: [string, Hex][] = [];
  if (r.accounts?.length) {
    const byChain = new Map<number, AccountsConsent[]>();
    for (const c of r.accounts) byChain.set(c.chainId, [...(byChain.get(c.chainId) ?? []), c]);
    for (const [chain, cs] of byChain) {
      out.push([accountsKey(chain), encodeAccounts(cs.map((c) => c.account))]);
      for (const c of cs) out.push([accountProofKey(chain, c.account), encodeAccountProof(c.expiresAt, c.signature)]);
    }
    out.push([ACCOUNTS_CHAINS_KEY, encodeChainIds([...byChain.keys()])]);
  }
  if (r.paymentPreference) {
    if (decodePaymentPreference(encodePaymentPreference(r.paymentPreference)) === null) throw new Error("malformed payment-preference entry");
    out.push(["payment-preference", encodePaymentPreference(r.paymentPreference)]);
  }
  return out;
}

/** resolver setter calldata for `name` (setText / setData / setAddress), for a multicall or an initializer */
export function recordCalls(name: string, r: AgentRecords): Hex[] {
  const dns = dnsEncode(name);
  return [
    ...textRecords(r).map(([key, value]) => encodeFunctionData({ abi: permissionedResolverSetTextSnippet, functionName: "setText", args: [dns, key, value] })),
    ...dataRecords(r).map(([key, value]) => encodeFunctionData({ abi: permissionedResolverSetDataSnippet, functionName: "setData", args: [dns, key, value] })),
    ...(r.addresses ?? []).map(({ coinType, address }) =>
      encodeFunctionData({ abi: permissionedResolverSetAddressSnippet, functionName: "setAddress", args: [dns, coinType, address.toLowerCase() as Hex] }),
    ),
  ];
}

/** `PermissionedResolver.initialize(grants, calls)`: root grants, then the calls run unchecked */
export const resolverInitData = (grants: { account: Address; roleBitmap: bigint }[], calls: Hex[]): Hex =>
  encodeFunctionData({ abi: permissionedResolverInitializeSnippet, functionName: "initialize", args: [grants, calls] });

/** `UserRegistry.initialize(grants)` */
export const registryInitData = (admin: Address): Hex =>
  encodeFunctionData({ abi: userRegistryInitializeSnippet, functionName: "initialize", args: [[{ account: admin, roleBitmap: REGISTRY_ALL_ROLES }]] });

/** deterministic factory salt, so a crashed run finds what it already deployed */
export const proxySalt = (kind: "registry" | "resolver", name: string): bigint => hexToBigInt(keccak256(stringToHex(`agent-os/${kind}/${name}`)));

// ---------------------------------------------------------------------------------------------
// names
// ---------------------------------------------------------------------------------------------

export type NameInfo = {
  name: string;
  label: string;
  /** the registry holding `label` (the ETHRegistry for the colony name) */
  parentRegistry: Address;
  /** this name's own UserRegistry, where its children live (agents get one at their first child) */
  registry?: Address;
  /** this name's own PermissionedResolver */
  resolver: Address;
  /** ERC-1155 token id in `parentRegistry`, decimal (JSON-safe) */
  tokenId: string;
  owner: Address;
  /** the agent's EVM address (holds text/data roles on `resolver` while alive) */
  agent?: Address;
  /** unix seconds */
  expiry: number;
};
export type ColonyName = NameInfo & { registry: Address };

const send = async (c: Ctx, from: LocalAccount, to: Address, data: Hex, what: string): Promise<Hex> => (await c.exec.send(from, { to, data }, what)).hash;

async function isFactoryProxy(c: Ctx, proxy: Address): Promise<boolean> {
  try {
    await read(c.exec, ADDR.factory, verifiableFactoryVerifyContractSnippet, "verifyContract", [proxy]);
    return true;
  } catch (e) {
    if (e instanceof RevertError) return false;
    throw e;
  }
}

/** deploy a verifiable proxy at the deployer's deterministic address for (kind, name), unless it is there */
async function ensureProxy(c: Ctx, kind: "registry" | "resolver", name: string, impl: Address, initData: Hex): Promise<{ address: Address; hash?: Hex }> {
  const salt = proxySalt(kind, name);
  const address = await read(c.exec, ADDR.factory, FACTORY_ABI, "predictProxyAddress", [c.me.address, salt]);
  if (await isFactoryProxy(c, address)) return { address };
  const s = await c.exec.send(
    c.me,
    { to: ADDR.factory, data: encodeFunctionData({ abi: verifiableFactoryDeployProxySnippet, functionName: "deployProxy", args: [impl, salt, initData] }) },
    `deploy ${kind} for ${name}`,
  );
  const ev = parseEventLogs({ abi: proxyDeployedEventSnippet, logs: s.logs, eventName: "ProxyDeployed" })[0];
  if (ev && !sameAddr(ev.args.proxyAddress, address)) throw new Error(`factory deployed ${ev.args.proxyAddress}, predicted ${address}`);
  return { address, hash: s.hash };
}

/** one setter directly, several through the resolver's multicall */
async function writeRecords(c: Ctx, from: LocalAccount, resolver: Address, calls: Hex[], what: string): Promise<Hex[]> {
  if (!calls.length) return [];
  const data = calls.length === 1 ? calls[0] : encodeFunctionData({ abi: permissionedResolverMulticallSnippet, functionName: "multicall", args: [calls] });
  return [await send(c, from, resolver, data, what)];
}

async function ensureParentPointer(c: Ctx, registry: Address, parent: Address, label: string): Promise<Hex[]> {
  const [p, l] = await read(c.exec, registry, REGISTRY_EXTRA_ABI, "getParent", []);
  if (sameAddr(p, parent) && l === label) return [];
  const data = encodeFunctionData({ abi: userRegistrySetParentSnippet, functionName: "setParent", args: [parent, label] });
  return [await send(c, c.me, registry, data, `set parent of ${label}'s registry`)];
}

async function readName(c: Ctx, parentRegistry: Address, label: string, name: string, agent?: Address): Promise<NameInfo> {
  const st = await read(c.exec, parentRegistry, permissionedRegistryGetStateSnippet, "getState", [labelId(label)]);
  if (st.status !== STATUS.REGISTERED) throw new Error(`${name} is not registered (status ${st.status})`);
  const resolver = await read(c.exec, parentRegistry, permissionedRegistryGetResolverSnippet, "getResolver", [label]);
  const sub = await read(c.exec, parentRegistry, permissionedRegistryGetSubregistrySnippet, "getSubregistry", [label]);
  return {
    name,
    label,
    parentRegistry,
    ...(sub !== zeroAddress ? { registry: sub } : {}),
    resolver,
    tokenId: st.tokenId.toString(),
    owner: st.latestOwner,
    ...(agent ? { agent } : {}),
    expiry: Number(st.expiry),
  };
}

/**
 * Register `<label>.eth` for the deployer: MockUSDC minted and approved as needed, commit, wait
 * out the 60 s commitment age (polling block time), register with a fresh UserRegistry (deployer
 * holds every role) and a colony PermissionedResolver carrying `o.records`. Idempotent: if the
 * deployer already owns it, returns what exists; a crashed run reuses its proxies and commitment.
 */
export async function registerColonyName(label: string, years = 1, o: Opts & { records?: AgentRecords } = {}): Promise<ColonyName & { txs: Hex[] }> {
  assertLabel(label);
  const c = ctxOf(o);
  const name = `${label}.eth`;
  const txs: Hex[] = [];
  const st = await read(c.exec, ADDR.ethRegistry, permissionedRegistryGetStateSnippet, "getState", [labelId(label)]);
  if (st.status === STATUS.REGISTERED) {
    if (!sameAddr(st.latestOwner, c.me.address)) throw new Error(`${name} is registered to ${st.latestOwner}`);
    const info = await readName(c, ADDR.ethRegistry, label, name);
    if (!info.registry) throw new Error(`${name} has no subregistry`);
    txs.push(...(await ensureParentPointer(c, info.registry, ADDR.ethRegistry, label)));
    return { ...info, registry: info.registry, txs };
  }
  if (!(await read(c.exec, ADDR.ethRegistrar, ethRegistrarAvailableSnippet, "isAvailable", [label]))) throw new Error(`${name} is not available (status ${st.status})`);
  const duration = BigInt(Math.round(years * YEAR));
  const [base, premium] = await read(c.exec, ADDR.ethRegistrar, ethRegistrarGetRegisterPriceSnippet, "getRegisterPrice", [label, duration, ADDR.usdc]);
  const price = base + premium;

  const registry = await ensureProxy(c, "registry", name, ADDR.userRegistryImpl, registryInitData(c.me.address));
  if (registry.hash) txs.push(registry.hash);
  const calls = recordCalls(name, o.records ?? {});
  const resolver = await ensureProxy(c, "resolver", name, ADDR.resolverImpl, resolverInitData([{ account: c.me.address, roleBitmap: RESOLVER_ALL_ROLES }], calls));
  if (resolver.hash) txs.push(resolver.hash);
  else txs.push(...(await writeRecords(c, c.me, resolver.address, calls, `records for ${name}`)));

  const bal = await read(c.exec, ADDR.usdc, USDC_ABI, "balanceOf", [c.me.address]);
  if (bal < price) txs.push(await send(c, c.me, ADDR.usdc, encodeFunctionData({ abi: USDC_ABI, functionName: "mint", args: [c.me.address, price - bal] }), "mint MockUSDC"));
  const allowance = await read(c.exec, ADDR.usdc, USDC_ABI, "allowance", [c.me.address, ADDR.ethRegistrar]);
  if (allowance < price) txs.push(await send(c, c.me, ADDR.usdc, encodeFunctionData({ abi: USDC_ABI, functionName: "approve", args: [ADDR.ethRegistrar, price] }), "approve MockUSDC"));

  // commit-reveal; the secret is a deterministic signature hash, so a rerun finds its commitment
  const secret = keccak256(await c.me.signMessage({ message: `agent-os commit ${name} ${duration}` }));
  const commitment = await read(c.exec, ADDR.ethRegistrar, ethRegistrarMakeCommitmentSnippet, "makeCommitment", [label, c.me.address, secret, registry.address, resolver.address, duration, zeroHash]);
  const minAge = await read(c.exec, ADDR.ethRegistrar, REGISTRAR_AGE_ABI, "MIN_COMMITMENT_AGE", []);
  const maxAge = await read(c.exec, ADDR.ethRegistrar, REGISTRAR_AGE_ABI, "MAX_COMMITMENT_AGE", []);
  let t0 = await read(c.exec, ADDR.ethRegistrar, ethRegistrarCommitmentsSnippet, "commitmentAt", [commitment]);
  if (t0 === 0n || t0 + maxAge <= (await c.exec.now()) + 120n) {
    txs.push(await send(c, c.me, ADDR.ethRegistrar, encodeFunctionData({ abi: ethRegistrarCommitSnippet, functionName: "commit", args: [commitment] }), `commit ${name}`));
    t0 = await read(c.exec, ADDR.ethRegistrar, ethRegistrarCommitmentsSnippet, "commitmentAt", [commitment]);
    if (t0 === 0n) throw new Error(`the commitment for ${name} is not visible after the commit`);
  }
  for (const ready = t0 + minAge + 1n; ; ) {
    const t = await c.exec.now();
    if (t >= ready) break;
    await c.exec.sleep(Number(ready - t) + (c.exec.kind === "live" ? 2 : 0));
  }
  txs.push(
    await send(
      c,
      c.me,
      ADDR.ethRegistrar,
      encodeFunctionData({ abi: ethRegistrarRegisterSnippet, functionName: "register", args: [label, c.me.address, secret, registry.address, resolver.address, duration, ADDR.usdc, zeroHash] }),
      `register ${name}`,
    ),
  );
  txs.push(...(await ensureParentPointer(c, registry.address, ADDR.ethRegistry, label)));
  const info = await readName(c, ADDR.ethRegistry, label, name);
  return { ...info, registry: registry.address, txs };
}

async function ensureSubregistryC(c: Ctx, info: NameInfo): Promise<{ info: NameInfo & { registry: Address }; txs: Hex[] }> {
  const txs: Hex[] = [];
  let reg = await read(c.exec, info.parentRegistry, permissionedRegistryGetSubregistrySnippet, "getSubregistry", [info.label]);
  if (reg === zeroAddress) {
    const p = await ensureProxy(c, "registry", info.name, ADDR.userRegistryImpl, registryInitData(c.me.address));
    if (p.hash) txs.push(p.hash);
    reg = p.address;
    const data = encodeFunctionData({ abi: userRegistrySetSubregistrySnippet, functionName: "setSubregistry", args: [labelId(info.label), reg] });
    txs.push(await send(c, c.me, info.parentRegistry, data, `attach registry to ${info.name}`));
  }
  txs.push(...(await ensureParentPointer(c, reg, info.parentRegistry, info.label)));
  return { info: { ...info, registry: reg }, txs };
}

/** give `info` a UserRegistry for children (createAgentName does this lazily); returns the updated info */
export async function ensureSubregistry(info: NameInfo, o: Opts = {}): Promise<{ info: NameInfo & { registry: Address }; txs: Hex[] }> {
  return ensureSubregistryC(ctxOf(o), info);
}

/**
 * Name an agent `<label>.<parent or colony>`: its own PermissionedResolver (deployer: every role;
 * agentEvm: root text/data roles) initialised with the records in the same transaction, then the
 * label registered in the parent's UserRegistry, owned by the agent with no token roles (see
 * AGENT_TOKEN_ROLES). A parent without a registry gets one first; the updated parent comes back
 * as `parent` (persist it). Defaults: status=alive, addr(60) and the Hedera coin type = agentEvm.
 * Idempotent: an existing name is returned as is.
 */
export async function createAgentName(
  colony: NameInfo,
  a: { label: string; agentEvm: Address; records: AgentRecords; parent?: NameInfo; owner?: Address },
  o: Opts = {},
): Promise<{ info: NameInfo; parent?: NameInfo; txs: Hex[] }> {
  assertLabel(a.label);
  const c = ctxOf(o);
  const txs: Hex[] = [];
  let up = a.parent ?? colony;
  let parentOut: NameInfo | undefined;
  if (!up.registry) {
    const r = await ensureSubregistryC(c, up);
    txs.push(...r.txs);
    up = parentOut = r.info;
  }
  const registry = up.registry!;
  const name = `${a.label}.${up.name}`;
  const st = await read(c.exec, registry, permissionedRegistryGetStateSnippet, "getState", [labelId(a.label)]);
  if (st.status === STATUS.REGISTERED) return { info: await readName(c, registry, a.label, name, a.agentEvm), parent: parentOut, txs };

  const records: AgentRecords = {
    status: "alive",
    addresses: [
      { coinType: 60n, address: a.agentEvm },
      { coinType: evmCoinType(hederaChainId()), address: a.agentEvm },
    ],
    ...a.records,
  };
  const calls = recordCalls(name, records);
  const grants = [
    { account: c.me.address, roleBitmap: RESOLVER_ALL_ROLES },
    { account: a.agentEvm, roleBitmap: AGENT_RESOLVER_ROLES },
  ];
  const resolver = await ensureProxy(c, "resolver", name, ADDR.resolverImpl, resolverInitData(grants, calls));
  if (resolver.hash) txs.push(resolver.hash);
  else {
    // deployed by a crashed earlier run: write the records and make sure the agent holds its roles
    const extra = [...calls];
    if (!(await read(c.exec, resolver.address, permissionedResolverHasRootRolesSnippet, "hasRootRoles", [AGENT_RESOLVER_ROLES, a.agentEvm])))
      extra.push(encodeFunctionData({ abi: permissionedResolverGrantRootRolesSnippet, functionName: "grantRootRoles", args: [AGENT_RESOLVER_ROLES, a.agentEvm] }));
    txs.push(...(await writeRecords(c, c.me, resolver.address, extra, `records for ${name}`)));
  }
  const data = encodeFunctionData({
    abi: userRegistryRegisterSnippet,
    functionName: "register",
    args: [a.label, a.owner ?? a.agentEvm, zeroAddress, resolver.address, AGENT_TOKEN_ROLES, BigInt(up.expiry)],
  });
  txs.push(await send(c, c.me, registry, data, `register ${name}`));
  return { info: await readName(c, registry, a.label, name, a.agentEvm), parent: parentOut, txs };
}

/**
 * Update records on an agent's resolver: signed by the agent's own key when given (it holds
 * root text/data roles there; its Sepolia EOA needs gas, see fundAgentGas), else by the deployer.
 */
export async function setAgentRecords(info: NameInfo, records: AgentRecords, signerKey?: string, o: Opts = {}): Promise<Hex[]> {
  const c = ctxOf(o);
  const signer = signerKey ? accountOf(signerKey) : c.me;
  if (signerKey && records.addresses?.length) throw new Error("an agent key can set text and data records only");
  return writeRecords(c, signer, info.resolver, recordCalls(info.name, records), `records for ${info.name}`);
}

/** status=dead + cause + died, and the agent's resolver roles revoked; the name stays in the tree */
export async function retireAgentName(info: NameInfo, cause: string, o: Opts & { at?: Date } = {}): Promise<Hex[]> {
  const c = ctxOf(o);
  const calls = recordCalls(info.name, { status: "dead", cause, texts: { died: (o.at ?? new Date()).toISOString() } });
  if (info.agent && (await read(c.exec, info.resolver, permissionedResolverHasRootRolesSnippet, "hasRootRoles", [AGENT_RESOLVER_ROLES, info.agent])))
    calls.push(encodeFunctionData({ abi: permissionedResolverRevokeRootRolesSnippet, functionName: "revokeRootRoles", args: [AGENT_RESOLVER_ROLES, info.agent] }));
  return writeRecords(c, c.me, info.resolver, calls, `retire ${info.name}`);
}

/** top up an agent's Sepolia EOA from the deployer so it can sign its own record updates */
export async function fundAgentGas(agentEvm: Address, o: Opts & { min?: bigint; target?: bigint } = {}): Promise<Hex[]> {
  const c = ctxOf(o);
  const min = o.min ?? 1_000_000_000_000_000n; // 0.001 ETH
  const target = o.target ?? 3n * min;
  const bal = await c.exec.balance(agentEvm);
  if (bal >= min) return [];
  return [(await c.exec.send(c.me, { to: agentEvm, data: "0x", value: target - bal }, `gas for ${agentEvm}`)).hash];
}

// ---------------------------------------------------------------------------------------------
// reading (through the Universal Resolver, as any ENS client would)
// ---------------------------------------------------------------------------------------------

export type AgentView = {
  name: string;
  resolver: Address | null;
  /** non-empty text records among the keys asked */
  texts: Record<string, string>;
  /** addr(60) */
  addr: Address | null;
  /** ENSIP-28 accounts on the Hedera chain, each with its proof checked */
  accounts: { chainId: number; account: Address; expiresAt: bigint; verified: boolean }[];
  /** ENSIP-31 entries; null when the record is malformed */
  paymentPreference: Erc7930[] | null;
  /** ENSIP-25, when an agentId was given: is agent-registration[...][agentId] set */
  registered?: boolean;
};

/** batch-resolve `calls` for `name` via the Universal Resolver (falls back to the resolver itself) */
export async function resolveMany(name: string, calls: Hex[], o: Pick<Opts, "exec"> = {}): Promise<{ resolver: Address | null; results: Hex[] }> {
  const exec = o.exec ?? defaultExec();
  const dns = dnsEncode(name);
  const multi = encodeFunctionData({ abi: RECORD_READ_ABI, functionName: "multicall", args: [calls] });
  const unpack = (out: Hex) => decodeAbiParameters([{ type: "bytes[]" }], out)[0] as Hex[];
  try {
    const [out, resolver] = await read(exec, ADDR.universalResolver, universalResolverResolveSnippet, "resolve", [dns, multi]);
    return { resolver, results: unpack(out) };
  } catch (e) {
    if (!(e instanceof RevertError)) throw e;
  }
  try {
    const [resolver] = await read(exec, ADDR.universalResolver, universalResolverFindResolverSnippet, "findResolver", [dns]);
    if (resolver === zeroAddress) return { resolver: null, results: calls.map(() => "0x") };
    const out = await read(exec, resolver, permissionedResolverResolveSnippet, "resolve", [dns, multi]);
    return { resolver, results: unpack(out) };
  } catch (e) {
    if (!(e instanceof RevertError)) throw e;
    return { resolver: null, results: calls.map(() => "0x") };
  }
}

const ok = (h: Hex) => h !== "0x" && (size(h) % 32 === 0);

/** read an agent's records the way a web page would; proofs verified, payment preference parsed */
export async function readAgent(
  name: string,
  o: Pick<Opts, "exec"> & { agentId?: bigint | number | string; texts?: string[]; hederaChainId?: number; now?: number } = {},
): Promise<AgentView> {
  const node = namehash(name);
  const hc = o.hederaChainId ?? hederaChainId();
  const regKey = o.agentId !== undefined ? agentRegistrationRecord(o.agentId)[0] : undefined;
  const keys = [...new Set<string>([...AGENT_TEXT_KEYS, ...(o.texts ?? []), ...(regKey ? [regKey] : [])])];
  const calls = [
    ...keys.map((k) => encodeFunctionData({ abi: RECORD_READ_ABI, functionName: "text", args: [node, k] })),
    encodeFunctionData({ abi: RECORD_READ_ABI, functionName: "addr", args: [node] }),
    encodeFunctionData({ abi: RECORD_READ_ABI, functionName: "data", args: [node, accountsKey(hc)] }),
    encodeFunctionData({ abi: RECORD_READ_ABI, functionName: "data", args: [node, "payment-preference"] }),
  ];
  const { resolver, results } = await resolveMany(name, calls, o);
  const texts: Record<string, string> = {};
  keys.forEach((k, i) => {
    if (!ok(results[i])) return;
    const v = decodeAbiParameters([{ type: "string" }], results[i])[0];
    if (v) texts[k] = v;
  });
  const at = keys.length;
  const addrHex = results[at];
  const addr = ok(addrHex) ? decodeAbiParameters([{ type: "address" }], addrHex)[0] : null;
  const bytes = (h: Hex): Hex => (ok(h) ? decodeAbiParameters([{ type: "bytes" }], h)[0] : "0x");
  let listed: Address[] = [];
  try {
    listed = decodeAccounts(bytes(results[at + 1]));
  } catch {}
  const pref = bytes(results[at + 2]);
  const view: AgentView = {
    name,
    resolver,
    texts,
    addr: addr && addr !== zeroAddress ? addr : null,
    accounts: [],
    paymentPreference: decodePaymentPreference(pref),
    ...(regKey ? { registered: !!texts[regKey] } : {}),
  };
  if (listed.length) {
    const proofs = await resolveMany(name, listed.map((a) => encodeFunctionData({ abi: RECORD_READ_ABI, functionName: "data", args: [node, accountProofKey(hc, a)] })), o);
    for (let i = 0; i < listed.length; i++) {
      const raw = bytes(proofs.results[i]);
      let p = { expiresAt: 0n, signature: "0x" as Hex };
      try {
        if (raw !== "0x") p = decodeAccountProof(raw);
      } catch {}
      const verified = raw !== "0x" && (await verifyAccountsConsent({ name, chainId: hc, account: listed[i], ...p, now: o.now }));
      view.accounts.push({ chainId: hc, account: listed[i], expiresAt: p.expiresAt, verified });
    }
  }
  return view;
}

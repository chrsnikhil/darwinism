/**
 * Each agent's identity on Hedera itself:
 * - an ERC-8004 registration on Hedera's own IdentityRegistry (0x8004A818...BD9e, the reference
 *   deployment, at the same address as on the other testnets), registered by the agent from its own
 *   account: its ECDSA key (the one that also signs its Sepolia records) signs, and its own HBAR pays;
 * - an HCS-14 Universal Agent ID (`uaid:aid`), computed from its canonical metadata (SHA-384 of the
 *   six fields as sorted-key JSON, Base58), with no network call.
 * The Sepolia identity (linked from its ENS name) stays; this one lives where the agent lives.
 */
import crypto from "node:crypto";
import { createPublicClient, createWalletClient, encodeFunctionData, http, parseAbi, parseEventLogs, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hedera, hederaTestnet } from "viem/chains";
import type { Agent, Colony, Keystore } from "../colony/state.ts";
import type { Events, ColonyEvent } from "../events.ts";

export const IDENTITY_REGISTRY: Address = "0x8004A818BFB912233c491871b3d84c89A494BD9e";
const ABI = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);
const NET = {
  testnet: { chain: hederaTestnet, rpc: "https://testnet.hashio.io/api" },
  mainnet: { chain: hedera, rpc: "https://mainnet.hashio.io/api" },
};

/** HCS-11 capabilities: 6 summarisation, 9 market intelligence, 10 transaction analytics */
export const SKILLS: Record<string, number[]> = { reader: [6, 9, 10], watcher: [9, 10], swapper: [9, 10] };

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function base58(buf: Uint8Array): string {
  let n = BigInt("0x" + (Buffer.from(buf).toString("hex") || "0"));
  let out = "";
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of buf) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}

/** HCS-14 `uaid:aid`: the hash covers exactly the six canonical fields; `uid` is a routing parameter */
export function uaid(o: { name: string; version: string; nativeId: string; skills: number[]; registry?: string; protocol?: string; uid?: string }): string {
  const registry = (o.registry ?? "erc-8004").trim().toLowerCase();
  const protocol = (o.protocol ?? "a2a").trim().toLowerCase();
  const fields = { name: o.name.trim(), version: o.version.trim(), nativeId: o.nativeId.trim(), registry, protocol, skills: [...o.skills].sort((a, b) => a - b) };
  for (const [k, v] of Object.entries(fields)) if (Array.isArray(v) ? !v.length : !v) throw new Error(`HCS-14: ${k} is empty`);
  const canonical = JSON.stringify(Object.fromEntries(Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : 1))));
  const hash = base58(crypto.createHash("sha384").update(canonical, "utf8").digest());
  return `uaid:aid:${hash};uid=${o.uid ?? "0"};registry=${registry};proto=${protocol};nativeId=${fields.nativeId}`;
}

export function agentUaid(a: Agent, network: "testnet" | "mainnet", agentId?: bigint | string) {
  return uaid({ name: a.name, version: a.dna, nativeId: `hedera:${network}:${a.id}`, skills: SKILLS[a.species] ?? [9], uid: agentId !== undefined ? String(agentId) : "0" });
}

/** the ERC-8004 registration file, kept small: it is stored on-chain, and storage is most of the gas */
export function registrationFile(a: Agent, network: "testnet" | "mainnet", topic: string) {
  const chainId = network === "mainnet" ? 295 : 296;
  const file = {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: a.name,
    description: `Darwinism: a ${a.species} that trades on Hedera and must earn its living (gen ${a.gen})`,
    services: [
      { name: "agentWallet", endpoint: `eip155:${chainId}:${a.evm}` },
      { name: "hedera", endpoint: `hedera:${network}:${a.id}` },
      { name: "HCS", endpoint: `hedera:${network}:${topic}` },
      { name: "UAID", endpoint: agentUaid(a, network) },
    ],
    x402Support: a.species === "reader",
    active: true,
  };
  return `data:application/json;base64,${Buffer.from(JSON.stringify(file)).toString("base64")}`;
}

/** the agent registers itself: signed by its own key, gas from its own HBAR */
export async function registerOnHedera(keyHex: string, agentURI: string, network: "testnet" | "mainnet" = "testnet") {
  const n = NET[network];
  const account = privateKeyToAccount((keyHex.startsWith("0x") ? keyHex : `0x${keyHex}`) as Hex);
  const pub = createPublicClient({ chain: n.chain, transport: http(n.rpc) });
  const wallet = createWalletClient({ account, chain: n.chain, transport: http(n.rpc) });
  const data = encodeFunctionData({ abi: ABI, functionName: "register", args: [agentURI] });
  // Hedera charges at least 80% of the gas limit, so the limit stays close to the estimate
  const gas = ((await pub.estimateGas({ account: account.address, to: IDENTITY_REGISTRY, data })) * 110n) / 100n;
  const hash = await wallet.sendTransaction({ to: IDENTITY_REGISTRY, data, gas });
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 90_000 });
  if (receipt.status !== "success") throw new Error(`register reverted: ${hash}`);
  const ev = parseEventLogs({ abi: ABI, logs: receipt.logs, eventName: "Registered" })[0];
  if (!ev) throw new Error(`no Registered event in ${hash}`);
  return { agentId: ev.args.agentId, owner: ev.args.owner, hash };
}

/**
 * Every newborn registers on Hedera; living agents without an identity (born before this existed,
 * or while the engine was down) register at startup. Queued, one at a time; a failure is logged and
 * the colony goes on.
 */
export function wireHederaIdentity(events: Events, keys: Keystore, getColony: () => Colony | null, network: "testnet" | "mainnet" = "testnet") {
  let queue: Promise<unknown> = Promise.resolve();
  const scan = network === "mainnet" ? "https://hashscan.io/mainnet" : "https://hashscan.io/testnet";
  const register = (a: Agent) => {
    queue = queue.then(async () => {
      const c = getColony();
      if (!c || a.died || a.hederaId) return;
      const r = await registerOnHedera(keys.get(a.id).split("|")[0], registrationFile(a, network, c.topics.colony), network);
      a.hederaId = r.agentId.toString();
      await events.record("identity", {
        agent: a.name, chain: `hedera:${network}`, registry: `eip155:${network === "mainnet" ? 295 : 296}:${IDENTITY_REGISTRY}`,
        agentId: r.agentId.toString(), owner: r.owner, uaid: agentUaid(a, network, r.agentId), tx: r.hash, link: `${scan}/transaction/${r.hash}`,
      });
    }).catch((e) => console.warn(`hedera identity ${a.name} failed:`, (e as Error).message.slice(0, 160)));
  };
  const waiting = (getColony()?.agents ?? []).filter((a) => !a.died && !a.hederaId).sort((x, y) => x.bornTick - y.bornTick);
  for (const a of waiting) register(a);
  if (waiting.length) console.log(`hedera identity: registering ${waiting.length} living agent(s) on ERC-8004`);
  events.on("event", (e: ColonyEvent) => {
    if (e.kind !== "birth") return;
    const a = getColony()?.agents.find((x) => x.name === e.agent);
    if (a) register(a);
  });
}

/**
 * ERC-8004 agent identities on Sepolia (IdentityRegistry 0x8004A818...BD9e, an ERC-721 proxy,
 * "AgentIdentity" v2.0.0). Each agent's identity points at its ENS name through the registration
 * file's ENS service, and the ENS name points back through the ENSIP-25 text record
 * `agent-registration[<ERC-7930 registry>][<agentId>]` (agentRegistrationRecord).
 */
import { encodeFunctionData, parseAbi, parseEventLogs, type Address, type Hex } from "viem";
import { ADDR, SEPOLIA_CHAIN_ID, accountOf, ctxOf, defaultExec, read, type Opts } from "./net.ts";
import { agentRegistrationRecord } from "./ens.ts";

export { agentRegistrationRecord, IDENTITY_REGISTRY_7930 } from "./ens.ts";

export const IDENTITY_ABI = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function transferFrom(address from, address to, uint256 tokenId)",
  "function getAgentWallet(uint256 agentId) view returns (address)",
  "function name() view returns (string)",
  "function getVersion() pure returns (string)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);

/** `{namespace}:{chainId}:{identityRegistry}` as the registration file's `registrations[].agentRegistry` */
export const AGENT_REGISTRY = `eip155:${SEPOLIA_CHAIN_ID}:${ADDR.identityRegistry}`;

/**
 * An ERC-8004 registration file as a base64 `data:` URI (fully on-chain; ~20k gas per 32 bytes),
 * with the ENS name as a service. Pass `agentId` (after registering) to list the registration,
 * then point the identity at it with setAgentURI. An https URL served by the engine works as well.
 */
export function agentRegistrationFile(o: {
  name: string;
  description: string;
  ens: string;
  image?: string;
  web?: string;
  mcp?: string;
  a2a?: string;
  agentId?: bigint | number;
  x402?: boolean;
  active?: boolean;
}): string {
  const services: { name: string; endpoint: string; version?: string }[] = [{ name: "ENS", endpoint: o.ens, version: "v1" }];
  if (o.web) services.push({ name: "web", endpoint: o.web });
  if (o.mcp) services.push({ name: "MCP", endpoint: o.mcp });
  if (o.a2a) services.push({ name: "A2A", endpoint: o.a2a });
  const file = {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: o.name,
    description: o.description,
    ...(o.image ? { image: o.image } : {}),
    services,
    x402Support: o.x402 ?? false,
    active: o.active ?? true,
    registrations: o.agentId !== undefined ? [{ agentId: Number(o.agentId), agentRegistry: AGENT_REGISTRY }] : [],
  };
  return `data:application/json;base64,${Buffer.from(JSON.stringify(file)).toString("base64")}`;
}

/**
 * Register an ERC-8004 identity: signed by `signerKey` (the agent's own key; its Sepolia EOA then
 * owns the identity and needs gas) or, when undefined, the deployer. `transferTo` hands a
 * deployer-registered identity to the agent afterwards.
 */
export async function registerAgentIdentity(
  signerKey: string | undefined,
  agentURI: string,
  o: Opts & { transferTo?: Address } = {},
): Promise<{ agentId: bigint; owner: Address; record: [string, string]; txs: Hex[] }> {
  const c = ctxOf(o);
  const signer = signerKey ? accountOf(signerKey) : c.me;
  const s = await c.exec.send(signer, { to: ADDR.identityRegistry, data: encodeFunctionData({ abi: IDENTITY_ABI, functionName: "register", args: [agentURI] }) }, "register ERC-8004 identity");
  const ev = parseEventLogs({ abi: IDENTITY_ABI, logs: s.logs, eventName: "Registered" })[0];
  if (!ev) throw new Error(`no Registered event in ${s.hash}`);
  const txs: Hex[] = [s.hash];
  let owner = ev.args.owner;
  if (o.transferTo) {
    const data = encodeFunctionData({ abi: IDENTITY_ABI, functionName: "transferFrom", args: [signer.address, o.transferTo, ev.args.agentId] });
    txs.push((await c.exec.send(signer, { to: ADDR.identityRegistry, data }, `hand identity ${ev.args.agentId} to ${o.transferTo}`)).hash);
    owner = o.transferTo;
  }
  return { agentId: ev.args.agentId, owner, record: agentRegistrationRecord(ev.args.agentId), txs };
}

/** point an identity at a new registration file (the owner signs: `signerKey`, else the deployer) */
export async function setAgentURI(signerKey: string | undefined, agentId: bigint, agentURI: string, o: Opts = {}): Promise<Hex[]> {
  const c = ctxOf(o);
  const signer = signerKey ? accountOf(signerKey) : c.me;
  const data = encodeFunctionData({ abi: IDENTITY_ABI, functionName: "setAgentURI", args: [agentId, agentURI] });
  return [(await c.exec.send(signer, { to: ADDR.identityRegistry, data }, `set URI of identity ${agentId}`)).hash];
}

export async function readAgentIdentity(agentId: bigint, o: Pick<Opts, "exec"> = {}): Promise<{ owner: Address; uri: string }> {
  const exec = o.exec ?? defaultExec();
  const owner = await read(exec, ADDR.identityRegistry, IDENTITY_ABI, "ownerOf", [agentId]);
  const uri = await read(exec, ADDR.identityRegistry, IDENTITY_ABI, "tokenURI", [agentId]);
  return { owner, uri };
}

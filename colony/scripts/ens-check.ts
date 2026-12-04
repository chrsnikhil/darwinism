/**
 * Dry-run checker for the ENSv2 + ERC-8004 module. Safe with an unfunded deployer: it sends nothing.
 *
 *   1. read-only calls against Sepolia (contracts, price, availability, the ERC-8004 registry)
 *   2. the whole colony flow under eth_simulateV1: the real deployed contracts run every write the
 *      live code would send (same calldata, same senders, the 60 s commit wait as a later block),
 *      with state carried from step to step, then the records are read back through the
 *      Universal Resolver
 *
 * Usage: node --import tsx scripts/ens-check.ts [colony-label]
 */
import { createPublicClient, formatEther, formatUnits, http, parseAbi, type Address, type LocalAccount } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { cfg } from "../src/config.ts";
import {
  ADDR,
  RevertError,
  deployerAccount,
  liveExec,
  read,
  simExec,
  type Exec,
} from "../src/sepolia/net.ts";
import {
  STATUS,
  createAgentName,
  erc7930,
  labelId,
  proxySalt,
  readAgent,
  recordCalls,
  registerColonyName,
  retireAgentName,
  setAgentRecords,
  signAccountsConsent,
  type NameInfo,
} from "../src/sepolia/ens.ts";
import { agentRegistrationFile, IDENTITY_ABI, readAgentIdentity, registerAgentIdentity } from "../src/sepolia/erc8004.ts";
import { permissionedRegistryGetResolverSnippet, permissionedRegistryGetStateSnippet, permissionedRegistryGetSubregistrySnippet } from "@ensdomains/ensjs-abi/v2/permissionedRegistry";
import { ethRegistrarAvailableSnippet, ethRegistrarGetRegisterPriceSnippet } from "@ensdomains/ensjs-abi/v2/ethRegistrar";

const label = process.argv[2] ?? "agentoscolony";
const HEDERA = 296;
const USDC_HEDERA_TESTNET: Address = "0x0000000000000000000000000000000000001549"; // 0.0.5449, SaucerSwap testnet USDC

let failures = 0;
const msg = (e: unknown) => (e instanceof Error ? e.message.split("\n")[0] : String(e));
async function check<T>(what: string, fn: () => Promise<T>, show?: (v: T) => string): Promise<T | undefined> {
  try {
    const v = await fn();
    console.log(`  ok    ${what}${show ? `: ${show(v)}` : ""}`);
    return v;
  } catch (e) {
    failures++;
    console.log(`  FAIL  ${what}: ${msg(e)}`);
    return undefined;
  }
}
function expect(cond: boolean, what: string) {
  if (!cond) throw new Error(`expected ${what}`);
}
async function expectRevert(what: string, fn: () => Promise<unknown>, errorName: string) {
  await check(what, async () => {
    try {
      await fn();
    } catch (e) {
      if (e instanceof RevertError && e.message.includes(errorName)) return e.message.replace(/^[^:]*: /, "");
      throw e;
    }
    throw new Error("it did not revert");
  }, (m) => `reverted with ${m.slice(0, 60)}...`);
}

const pc = createPublicClient({ chain: sepolia, transport: http(cfg.SEPOLIA_RPC, { retryCount: 4, timeout: 60_000 }) });
let deployer: LocalAccount;
try {
  deployer = deployerAccount();
} catch {
  deployer = privateKeyToAccount(generatePrivateKey());
  console.log("SEPOLIA_KEY is not set; the dry run uses a throwaway deployer");
}
console.log(`deployer ${deployer.address}   colony ${label}.eth   rpc ${new URL(cfg.SEPOLIA_RPC).host}\n`);

// ---------------------------------------------------------------- 1. read-only
console.log("1. read-only calls against Sepolia");
const live: Exec = liveExec();
for (const [k, a] of Object.entries(ADDR)) await check(`code at ${k} ${a}`, async () => {
  const code = await pc.getCode({ address: a });
  expect(!!code && code.length > 2, "code");
  return (code!.length - 2) / 2;
}, (n) => `${n} bytes`);
const available = await check(`isAvailable("${label}")`, () => read(live, ADDR.ethRegistrar, ethRegistrarAvailableSnippet, "isAvailable", [label]), String);
if (available) await check("getRegisterPrice(1 year, MockUSDC)", () => read(live, ADDR.ethRegistrar, ethRegistrarGetRegisterPriceSnippet, "getRegisterPrice", [label, 365n * 86400n, ADDR.usdc]), ([b, p]) => `${formatUnits(b + p, 6)} USDC (base ${b}, premium ${p})`);
await check("MIN/MAX_COMMITMENT_AGE", async () => {
  const abi = parseAbi(["function MIN_COMMITMENT_AGE() view returns (uint64)", "function MAX_COMMITMENT_AGE() view returns (uint64)", "function MIN_REGISTER_DURATION() view returns (uint64)"]);
  return [await read(live, ADDR.ethRegistrar, abi, "MIN_COMMITMENT_AGE", []), await read(live, ADDR.ethRegistrar, abi, "MAX_COMMITMENT_AGE", []), await read(live, ADDR.ethRegistrar, abi, "MIN_REGISTER_DURATION", [])];
}, ([a, b, c]) => `${a} s / ${b} s, min duration ${Number(c) / 86400} days`);
await check(`ETHRegistry state of "test" (a migrated v1 name)`, async () => {
  const st = await read(live, ADDR.ethRegistry, permissionedRegistryGetStateSnippet, "getState", [labelId("test")]);
  const res = await read(live, ADDR.ethRegistry, permissionedRegistryGetResolverSnippet, "getResolver", ["test"]);
  const sub = await read(live, ADDR.ethRegistry, permissionedRegistryGetSubregistrySnippet, "getSubregistry", ["test"]);
  return `status ${Object.keys(STATUS)[st.status]}, resolver ${res}, subregistry ${sub}`;
}, String);
await check("factory.predictProxyAddress for the colony registry", () => read(live, ADDR.factory, parseAbi(["function predictProxyAddress(address,uint256) view returns (address)"]), "predictProxyAddress", [deployer.address, proxySalt("registry", `${label}.eth`)]), String);
await check("ERC-8004 IdentityRegistry name/version", async () => `${await read(live, ADDR.identityRegistry, IDENTITY_ABI, "name", [])} ${await read(live, ADDR.identityRegistry, IDENTITY_ABI, "getVersion", [])}`, String);
const gasPrice = (await check("gas price", () => pc.getGasPrice(), (g) => `${formatUnits(g, 9)} gwei`)) ?? 0n;
await check("deployer balances", async () => {
  const eth = await pc.getBalance({ address: deployer.address });
  const usdc = await read(live, ADDR.usdc, parseAbi(["function balanceOf(address) view returns (uint256)"]), "balanceOf", [deployer.address]);
  return `${formatEther(eth)} ETH, ${formatUnits(usdc, 6)} MockUSDC`;
}, String);

// ---------------------------------------------------------------- 2. simulated flow
console.log("\n2. the colony flow under eth_simulateV1 (real contracts, simulated state, no ETH spent)");
const sim = simExec({ publicClient: pc as never, log: (l) => console.log(`        tx  ${l}`) });
const o = { exec: sim, deployer };
const founderKey = generatePrivateKey(), childKey = generatePrivateKey(), child2Key = generatePrivateKey();
const founderEvm = privateKeyToAccount(founderKey).address, childEvm = privateKeyToAccount(childKey).address, child2Evm = privateKeyToAccount(child2Key).address;

const colony = await check(`registerColonyName("${label}")`, () => registerColonyName(label, 1, { ...o, records: { context: "Agent OS colony: evolving trading agents on Hedera. Every agent is a subname here.", description: "Agent OS colony", url: "https://agentos.example" } }), (c) => `${c.name} registry ${c.registry} resolver ${c.resolver} expiry ${new Date(c.expiry * 1000).toISOString().slice(0, 10)} (${c.txs.length} txs)`);
if (!colony) {
  console.log(`\n${failures} check(s) failed; the rest of the flow needs the colony name`);
  process.exit(1);
}
const founderName = `watcher-74a7.${colony.name}`;
const identity = await check("registerAgentIdentity (ERC-8004, deployer-signed, handed to the agent)", () =>
  registerAgentIdentity(undefined, agentRegistrationFile({ name: "watcher-74a7", description: "Agent OS founder", ens: founderName, web: "https://agentos.example/agents/watcher-74a7", x402: true }), { ...o, transferTo: founderEvm }),
  (r) => `agentId ${r.agentId}, owner ${r.owner}`);
const consent = await check("signAccountsConsent (the founder's own key, Hedera testnet)", () => signAccountsConsent(founderKey, founderName, HEDERA, founderEvm), (c) => `expires ${new Date(Number(c.expiresAt) * 1000).toISOString().slice(0, 10)}`);

const founder = await check(`createAgentName ${founderName} (own resolver + records in one tx)`, () =>
  createAgentName(colony, {
    label: "watcher-74a7",
    agentEvm: founderEvm,
    records: {
      context: "# watcher-74a7\nA founder of the Agent OS colony. Trades HBAR/USDC on SaucerSwap.",
      endpoints: { web: "https://agentos.example/agents/watcher-74a7" },
      species: "watcher",
      dna: "risk=0.2;stop=0.05;take=0.1",
      generation: 0,
      parents: [],
      hedera: "0.0.5005",
      ...(identity ? { agentId: identity.agentId } : {}),
      ...(consent ? { accounts: [consent] } : {}),
      paymentPreference: [erc7930(HEDERA, USDC_HEDERA_TESTNET), erc7930(HEDERA)],
    },
  }, o), (r) => `resolver ${r.info.resolver} owner ${r.info.owner} (${r.txs.length} txs)`);
if (!founder) process.exit(1);

let founderInfo: NameInfo = founder.info;
const kid = await check(`createAgentName kid-1b2c.${founderName} (founder's registry made lazily)`, () =>
  createAgentName(colony, { label: "kid-1b2c", agentEvm: childEvm, parent: founderInfo, records: { species: "watcher", dna: "risk=0.25;stop=0.04;take=0.12", generation: 1, parents: [founderName], hedera: "0.0.5006" } }, o),
  (r) => `parent registry ${r.parent?.registry ?? "(none made!)"} (${r.txs.length} txs)`);
if (kid?.parent) founderInfo = kid.parent;
await check("the founder's registry was attached", async () => expect(!!kid?.parent?.registry, "a new parent registry"));
const kid2 = await check(`createAgentName kid-9f3e.${founderName} (registry reused)`, () =>
  createAgentName(colony, { label: "kid-9f3e", agentEvm: child2Evm, parent: founderInfo, records: { species: "watcher", generation: 1, parents: [founderName] } }, o),
  (r) => `${r.txs.length} txs${r.parent ? " (made ANOTHER registry!)" : ""}`);
await check("no second registry for the founder", async () => expect(!!kid2 && !kid2.parent && kid2.txs.length === 2, "2 txs and no new parent registry"));

if (kid) {
  await check("setAgentRecords signed by the child's own key", () => setAgentRecords(kid.info, { texts: { fitness: "1.07", books: '{"rent":0.4,"trades":3}' } }, childKey, o), (t) => `${t.length} tx`);
  await expectRevert("the child cannot write the founder's records", () => setAgentRecords(founderInfo, { texts: { fitness: "99" } }, childKey, o), "EACUnauthorizedAccountRoles");
  await expectRevert("the child cannot set an address record on its own resolver (text/data roles only)", () =>
    sim.send(privateKeyToAccount(childKey), { to: kid.info.resolver, data: recordCalls(kid.info.name, { addresses: [{ coinType: 60n, address: deployer.address }] })[0] }, "agent setAddress"),
    "EACUnauthorizedAccountRoles");
}
await check("setAgentRecords by the deployer", () => setAgentRecords(founderInfo, { texts: { fitness: "0.93" } }, undefined, o), (t) => `${t.length} tx`);
await check("retireAgentName(founder, starved)", () => retireAgentName(founderInfo, "starved", { ...o, at: new Date("2026-12-08T12:00:00Z") }), (t) => `${t.length} tx`);
await expectRevert("the dead founder can no longer write", () => setAgentRecords(founderInfo, { texts: { fitness: "1" } }, founderKey, o), "EACUnauthorizedAccountRoles");

console.log("   read back through the Universal Resolver (simulated state)");
await check(`readAgent ${founderName}`, async () => {
  const v = await readAgent(founderName, { exec: sim, ...(identity ? { agentId: identity.agentId } : {}) });
  expect(v.texts.status === "dead" && v.texts.cause === "starved" && v.texts.died === "2026-12-08T12:00:00.000Z", "status=dead, cause, died");
  expect(v.texts.fitness === "0.93" && v.texts.species === "watcher" && v.texts.hedera === "0.0.5005", "texts");
  expect(v.texts["agent-endpoint[web]"] === "https://agentos.example/agents/watcher-74a7", "ENSIP-26 endpoint");
  expect(!!v.texts["agent-context"]?.startsWith("# watcher-74a7"), "ENSIP-26 context");
  if (identity) expect(v.registered === true, "ENSIP-25 agent-registration record");
  expect(v.addr?.toLowerCase() === founderEvm.toLowerCase(), "addr(60) = agent");
  expect(v.accounts.length === 1 && v.accounts[0].verified && v.accounts[0].account === founderEvm, "ENSIP-28 account with a verified proof");
  expect(v.paymentPreference?.length === 2 && v.paymentPreference[0].chainId === 296n && v.paymentPreference[1].address === null, "ENSIP-31 entries");
  return v;
}, (v) => `resolver ${v.resolver}; ${Object.keys(v.texts).length} texts; ENSIP-25 ${v.registered}; ENSIP-28 verified ${v.accounts[0]?.verified}; ENSIP-31 ${v.paymentPreference?.length} entries`);
if (kid) await check(`readAgent kid-1b2c.${founderName} (nested, resolved through the founder's registry)`, async () => {
  const v = await readAgent(kid.info.name, { exec: sim });
  expect(v.resolver?.toLowerCase() === kid.info.resolver.toLowerCase(), "the child's own resolver");
  expect(v.texts.status === "alive" && v.texts.fitness === "1.07" && v.texts.parents === founderName && v.texts.generation === "1", "texts");
  return v;
}, (v) => `status ${v.texts.status}, fitness ${v.texts.fitness}, parents ${v.texts.parents}`);
await check(`readAgent ${colony.name}`, async () => {
  const v = await readAgent(colony.name, { exec: sim });
  expect(v.texts.description === "Agent OS colony", "colony description");
  return v;
}, (v) => `description "${v.texts.description}"`);
if (identity) await check("ERC-8004 identity read back", async () => {
  const r = await readAgentIdentity(identity.agentId, { exec: sim });
  expect(r.owner === founderEvm && r.uri.startsWith("data:application/json;base64,"), "owner = founder, data URI");
  return r;
}, (r) => `owner ${r.owner}`);

console.log("   idempotency");
await check("registerColonyName again returns what exists", async () => {
  const again = await registerColonyName(label, 1, o);
  expect(again.txs.length === 0 && again.resolver === colony.resolver && again.registry === colony.registry, "no txs, same contracts");
}, () => "0 txs");
await check("createAgentName again returns what exists", async () => {
  const again = await createAgentName(colony, { label: "watcher-74a7", agentEvm: founderEvm, records: {} }, o);
  expect(again.txs.length === 0 && again.info.resolver === founderInfo.resolver, "no txs, same resolver");
}, () => "0 txs");

// ---------------------------------------------------------------- summary
const total = sim.trace.reduce((s, t) => s + t.gasUsed, 0n);
console.log(`\nsimulated transactions (${sim.trace.length}):`);
for (const t of sim.trace) console.log(`  ${t.gasUsed.toString().padStart(9)} gas  ${t.from === deployer.address ? "deployer" : "agent   "}  ${t.what}`);
console.log(`  ${total.toString().padStart(9)} gas in all, ~${formatEther(total * gasPrice)} ETH at ${formatUnits(gasPrice, 9)} gwei`);
console.log("\nnot verifiable without Sepolia ETH: real inclusion (nonces, fees, receipts), the wall-clock 60 s commit wait, and RPC behaviour under load.");
console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);

import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, domainSeparator, keccak256, namehash, toFunctionSelector, toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { labelToCanonicalId } from "@ensdomains/ensjs/utils/v2";
import { permissionedResolverInitializeSnippet, permissionedResolverSetAddressSnippet, permissionedResolverSetDataSnippet, permissionedResolverSetTextSnippet } from "@ensdomains/ensjs-abi/v2/permissionedResolver";
import {
  ACCOUNTS_CHAINS_KEY,
  AGENT_RESOLVER_ROLES,
  accountProofKey,
  accountsKey,
  agentEndpointKey,
  agentRegistrationKey,
  agentRegistrationRecord,
  assertLabel,
  consentTypedData,
  dataRecords,
  decodeAccountProof,
  decodeAccounts,
  decodePaymentPreference,
  dnsEncode,
  encodeAccountProof,
  encodeAccounts,
  encodePaymentPreference,
  erc7930,
  evmCoinType,
  labelId,
  parseErc7930,
  proxySalt,
  recordCalls,
  registryInitData,
  resolverInitData,
  signAccountsConsent,
  textRecords,
  verifyAccountsConsent,
} from "../src/sepolia/ens.ts";
import { AGENT_REGISTRY, agentRegistrationFile } from "../src/sepolia/erc8004.ts";
import { toPrivateKey } from "../src/sepolia/net.ts";

// a well-known public test key (anvil/hardhat account 0); never a real one
const TEST_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const TEST_ADDR = privateKeyToAccount(TEST_KEY).address;
const NAME = "kid-1b2c.watcher-74a7.agentoscolony.eth";
const NOW = 1_796_000_000;

test("ERC-7930 matches the ENSIP-25 and ENSIP-31 examples", () => {
  assert.equal(erc7930(1, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432"), "0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432");
  const usdcEth = erc7930(1, "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
  const usdcBase = erc7930(8453, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
  const eth = erc7930(1);
  assert.equal(usdcEth, "0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48");
  assert.equal(usdcBase, "0x0001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda02913");
  assert.equal(eth, "0x00010000010100");
  const record = encodePaymentPreference([usdcEth, usdcBase, eth]);
  assert.equal(record, "0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb480001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100");
  assert.equal((record.length - 2) / 2, 62);
});

test("ERC-7930 for Hedera, Sepolia and chainless addresses", () => {
  const a: Address = "0x00000000000000000000000000000000000015a9";
  assert.equal(erc7930(296, a), "0x0001" + "0000" + "02" + "0128" + "14" + a.slice(2));
  assert.equal(erc7930(295), "0x0001000002012700");
  assert.equal(erc7930(11155111, "0x8004A818BFB912233c491871b3d84c89A494BD9e"), "0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e");
  // ERC-7930 example 3: an EVM address without a chain reference
  assert.equal(erc7930(null, "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045"), "0x000100000014d8da6bf26964af9d7eed9e03e53415d37aa96045");
  assert.throws(() => erc7930(null));
  assert.throws(() => erc7930(0));
});

test("ERC-7930 parsing round-trips and rejects malformed records", () => {
  const usdc = erc7930(296, "0x0000000000000000000000000000000000001549");
  const p = parseErc7930(usdc);
  assert.equal(p.chainId, 296n);
  assert.equal(p.address, "0x0000000000000000000000000000000000001549");
  assert.equal(p.end, 28);
  const entries = decodePaymentPreference(encodePaymentPreference([usdc, erc7930(296)]));
  assert.deepEqual(entries?.map((e) => [e.chainId, e.address]), [[296n, "0x0000000000000000000000000000000000001549"], [296n, null]]);
  assert.deepEqual(decodePaymentPreference("0x"), []);
  assert.equal(decodePaymentPreference(usdc.slice(0, -2) as Hex), null, "truncated");
  assert.equal(decodePaymentPreference("0x0002000001010100"), null, "version 2");
  assert.equal(decodePaymentPreference("0x000100000200010100" as Hex), null, "leading zero in the chain reference");
  assert.equal(decodePaymentPreference("0x00010000000000"), null, "neither chain nor address");
  assert.throws(() => dataRecords({ paymentPreference: ["0x0001" as Hex] }));
});

test("ENSIP-25 keys", () => {
  assert.equal(
    agentRegistrationKey("0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432", 167),
    "agent-registration[0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432][167]",
  );
  assert.deepEqual(agentRegistrationRecord(7n), ["agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][7]", "1"]);
  assert.throws(() => agentRegistrationKey("0x00", "1]"));
});

test("ENSIP-28 consent type hash and domain separators match the spec", () => {
  assert.equal(keccak256(toHex("Consent(bytes32 node,uint256 accountChainId,address account,uint256 expiresAt)")), "0x8dff32c14409d396587044aa7663b77f60b1d374ec13710f3f0acdc3a810a94d");
  assert.equal(domainSeparator({ domain: consentTypedData(NAME, 296, TEST_ADDR, 1n).domain }), "0x0e8de794261382cbb6e04b05bebc36d7e32e3461ee7f992d81fb7236a1419cd6");
  assert.equal(domainSeparator({ domain: consentTypedData(NAME, 296, TEST_ADDR, 1n, 1).domain }), "0xefbd5fd6831eeaf1b039217878898cb25c5afb12a1789321e1e4b870d56bdab0");
  assert.equal(consentTypedData(NAME, 296, TEST_ADDR, 1n).message.node, namehash(NAME));
});

test("ENSIP-28 consent: the agent signs, verification recovers it, copies fail", async () => {
  const expiresAt = BigInt(NOW + 365 * 86400);
  const c = await signAccountsConsent(TEST_KEY, NAME, 296, TEST_ADDR, { expiresAt });
  assert.equal(c.account, TEST_ADDR);
  assert.equal(c.chainId, 296);
  assert.equal(await verifyAccountsConsent({ ...c, now: NOW }), true);
  assert.equal(await verifyAccountsConsent({ ...c, name: "other.agentoscolony.eth", now: NOW }), false, "another name");
  assert.equal(await verifyAccountsConsent({ ...c, chainId: 295, now: NOW }), false, "another account chain");
  assert.equal(await verifyAccountsConsent({ ...c, recordsChainId: 1, now: NOW }), false, "another ENS deployment");
  assert.equal(await verifyAccountsConsent({ ...c, account: "0x0000000000000000000000000000000000000001", now: NOW }), false, "another account");
  assert.equal(await verifyAccountsConsent({ ...c, now: Number(expiresAt) }), false, "expired");
  assert.equal(await verifyAccountsConsent({ ...c, now: Number(expiresAt) - 3 * 365 * 86400 }), false, "more than two years ahead");
  assert.equal(await verifyAccountsConsent({ ...c, expiresAt: 0n, now: NOW }), false, "zero expiry");
  await assert.rejects(signAccountsConsent(TEST_KEY, NAME, 296, "0x0000000000000000000000000000000000000001"));
  await assert.rejects(signAccountsConsent(TEST_KEY, NAME, 296, TEST_ADDR, { ttlSeconds: 3 * 365 * 86400 }));
});

test("ENSIP-28 record encodings", async () => {
  // the ENSIP-28 example listing: two accounts as consecutive 32-byte words
  const listing = encodeAccounts(["0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", "0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5"]);
  assert.equal(listing, "0x000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045000000000000000000000000b8c2c29ee19d8307cb7255e1cd9cbde883a267d5");
  assert.deepEqual(decodeAccounts(listing), ["0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", "0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5"]);
  assert.throws(() => decodeAccounts("0x1234"));
  assert.equal(accountsKey(296), "accounts[296]");
  assert.equal(accountProofKey(296, TEST_ADDR), "accounts[296][0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266]");
  const proof = encodeAccountProof(1798761600n, "0xabcdef");
  assert.equal(proof.slice(0, 66), "0x" + (1798761600).toString(16).padStart(64, "0"));
  assert.deepEqual(decodeAccountProof(proof), { expiresAt: 1798761600n, signature: "0xabcdef" });

  const c = await signAccountsConsent(TEST_KEY, NAME, 296, TEST_ADDR, { expiresAt: BigInt(NOW + 1000) });
  const recs = dataRecords({ accounts: [c] });
  assert.deepEqual(recs.map(([k]) => k), ["accounts[296]", accountProofKey(296, TEST_ADDR), ACCOUNTS_CHAINS_KEY]);
  assert.deepEqual(decodeAccounts(recs[0][1]), [TEST_ADDR]);
  assert.equal(recs[2][1], "0x" + (296).toString(16).padStart(64, "0"));
});

test("DNS encoding, label ids and labels", () => {
  assert.equal(dnsEncode("agentoscolony.eth"), "0x0d6167656e746f73636f6c6f6e790365746800");
  const nested = dnsEncode(NAME);
  assert.ok(nested.startsWith("0x086b69642d31623263" + "0c" + toHex("watcher-74a7").slice(2)));
  assert.ok(nested.endsWith("0365746800"));
  for (const l of ["agentoscolony", "watcher-74a7"]) {
    const id = labelId(l);
    assert.equal(labelToCanonicalId(l), id ^ (id & 0xffffffffn));
  }
  assertLabel("watcher-74a7");
  for (const bad of ["Watcher", "a.b", ""]) assert.throws(() => assertLabel(bad));
  assert.equal(evmCoinType(296), 0x80000128n);
  assert.equal(evmCoinType(1), 60n);
  assert.notEqual(proxySalt("resolver", NAME), proxySalt("registry", NAME));
  assert.equal(proxySalt("resolver", NAME), proxySalt("resolver", NAME));
});

test("agent records become the expected text keys and resolver calls", () => {
  const recs = textRecords({
    context: "I trade HBAR.",
    endpoints: { web: "https://agentos.example/agents/0.0.5" },
    dna: "risk=0.2;stop=0.05",
    generation: 3,
    parents: ["a.agentoscolony.eth", "b.agentoscolony.eth"],
    status: "alive",
    species: "watcher",
    hedera: "0.0.5",
    agentId: 9,
    texts: { fitness: "1.07" },
  });
  assert.deepEqual(recs, [
    ["agent-context", "I trade HBAR."],
    [agentEndpointKey("web"), "https://agentos.example/agents/0.0.5"],
    ["species", "watcher"],
    ["dna", "risk=0.2;stop=0.05"],
    ["generation", "3"],
    ["parents", "a.agentoscolony.eth,b.agentoscolony.eth"],
    ["status", "alive"],
    ["hedera", "0.0.5"],
    agentRegistrationRecord(9),
    ["fitness", "1.07"],
  ]);

  const calls = recordCalls(NAME, { status: "dead", paymentPreference: [erc7930(296)], addresses: [{ coinType: evmCoinType(296), address: TEST_ADDR }] });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].slice(0, 10), "0xc7279f88"); // setText(bytes,string,string), per ensjs-abi
  assert.equal(calls[1].slice(0, 10), toFunctionSelector("setData(bytes,string,bytes)"));
  assert.equal(calls[2].slice(0, 10), "0xb4436dde"); // setAddress(bytes,uint256,bytes)
  const t = decodeFunctionData({ abi: permissionedResolverSetTextSnippet, data: calls[0] });
  assert.deepEqual(t.args, [dnsEncode(NAME), "status", "dead"]);
  const d = decodeFunctionData({ abi: permissionedResolverSetDataSnippet, data: calls[1] });
  assert.deepEqual(d.args, [dnsEncode(NAME), "payment-preference", "0x0001000002012800"]);
  const a = decodeFunctionData({ abi: permissionedResolverSetAddressSnippet, data: calls[2] });
  assert.deepEqual(a.args, [dnsEncode(NAME), 0x80000128n, TEST_ADDR.toLowerCase()]);
});

test("proxy initializers have the deployed selectors", () => {
  const init = resolverInitData([{ account: TEST_ADDR, roleBitmap: AGENT_RESOLVER_ROLES }], ["0x1234"]);
  assert.equal(init.slice(0, 10), "0x33cc44a0");
  const back = decodeFunctionData({ abi: permissionedResolverInitializeSnippet, data: init });
  assert.deepEqual(back.args, [[{ account: TEST_ADDR, roleBitmap: AGENT_RESOLVER_ROLES }], ["0x1234"]]);
  assert.equal(AGENT_RESOLVER_ROLES, (1n << 4n) | (1n << 24n));
  assert.equal(registryInitData(TEST_ADDR).slice(0, 10), "0x37cb53a8");
});

test("private keys: raw, 0x and DER forms; errors never echo the input", () => {
  const raw = TEST_KEY.slice(2);
  assert.equal(toPrivateKey(raw), TEST_KEY);
  assert.equal(toPrivateKey(TEST_KEY.toUpperCase().replace("0X", "0x")), TEST_KEY);
  assert.equal(toPrivateKey("3030020100300706052b8104000a04220420" + raw), TEST_KEY);
  const secretish = "deadbeef".repeat(7);
  assert.throws(() => toPrivateKey(secretish), (e: Error) => !e.message.includes(secretish));
});

test("ERC-8004 registration file names the ENS name and the registry", () => {
  const uri = agentRegistrationFile({ name: "watcher-74a7", description: "a trading agent", ens: "watcher-74a7.agentoscolony.eth", web: "https://agentos.example", agentId: 12, x402: true });
  assert.ok(uri.startsWith("data:application/json;base64,"));
  const f = JSON.parse(Buffer.from(uri.split(",")[1], "base64").toString("utf8"));
  assert.equal(f.type, "https://eips.ethereum.org/EIPS/eip-8004#registration-v1");
  assert.deepEqual(f.services[0], { name: "ENS", endpoint: "watcher-74a7.agentoscolony.eth", version: "v1" });
  assert.deepEqual(f.registrations, [{ agentId: 12, agentRegistry: AGENT_REGISTRY }]);
  assert.equal(AGENT_REGISTRY, "eip155:11155111:0x8004A818BFB912233c491871b3d84c89A494BD9e");
  assert.equal(f.x402Support, true);
});

test("ENSIP-25 for the agent's identity on Hedera: the registry's ERC-7930 address carries chain 296", async () => {
  const { erc7930: e7930, agentRegistrationKey: regKey } = await import("../src/sepolia/ens.ts");
  const key = regKey(e7930(296, "0x8004A818BFB912233c491871b3d84c89A494BD9e"), 420);
  // version 0001, eip155 chain type 0000, chain reference length 02, chain 296 = 0x0128, address length 14
  assert.equal(key, "agent-registration[0x0001000002012814" + "8004a818bfb912233c491871b3d84c89a494bd9e][420]");
});

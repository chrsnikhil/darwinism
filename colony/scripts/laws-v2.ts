/**
 * ColonyLaws v2 on Sepolia: the rules of selection enforced by the contract, behind the colony's
 * Bloxchain governed account.
 *   npx tsx scripts/laws-v2.ts deploy   deploy v2, owned by the account (data/laws-v2.json)
 *   npx tsx scripts/laws-v2.ts setup    register its functions with the account's guard, whitelist v2, grant the referee
 *   npx tsx scripts/laws-v2.ts proof    run the rules live through the account; every step's tx goes to docs/laws-v2-proof.json
 */
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createWalletClient, encodeFunctionData, http, toFunctionSelector, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  TxAction, GuardConfigActionType, RoleConfigActionType, GUARD_CONTROLLER_FUNCTION_SELECTORS as GC,
  encodeRegisterFunction, encodeAddTargetToWhitelist, encodeAddFunctionToRole, resolveHandlerForSelectors, explainError, ALL_ERROR_ABI,
} from "@bloxchain/sdk";
import { keccak256, toBytes } from "viem";
import { SepoliaSide } from "../src/sepolia/bridge.ts";
import { Keystore, Store } from "../src/colony/state.ts";
import { cfg } from "../src/config.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const V2 = JSON.parse(fs.readFileSync(path.join(ROOT, "contracts/ColonyLawsV2.json"), "utf8")) as { abi: any[]; bytecode: Hex };
const SAVED = path.join(cfg.DATA_DIR, "laws-v2.json");
const PROOF = path.resolve(ROOT, "../docs/laws-v2-proof.json");
const ETHERSCAN = "https://sepolia.etherscan.io";
const SIG = {
  recordBirth: "recordBirth(string,string,string,string)",
  recordDeath: "recordDeath(string,string)",
  recordFitness: "recordFitness(string,int256,int256,int256)",
  setLaw: "setLaw(bytes32,int256)",
} as const;
type Fn = keyof typeof SIG;
const SEL = Object.fromEntries(Object.entries(SIG).map(([k, v]) => [k, toFunctionSelector(v)])) as Record<Fn, Hex>;
const role = (n: string) => keccak256(toBytes(n));
const R = { BROADCASTER: role("BROADCASTER_ROLE"), REFEREE: role("COLONY_REFEREE") };
const bit = (...a: number[]) => a.reduce((m, x) => m | (1 << x), 0);
const params = (fn: Fn, args: unknown[]) => encodeFunctionData({ abi: V2.abi, functionName: fn, args }).replace(/^0x[0-9a-f]{8}/, "0x") as Hex;
const ERRORS = [...(ALL_ERROR_ABI as any[]), ...V2.abi.filter((x) => x.type === "error")];

async function main() {
  const cmd = process.argv[2];
  const c = new Store(cfg.DATA_DIR).load()!;
  const keys = new Keystore(path.join(cfg.DATA_DIR, "keys.json"));
  const side = SepoliaSide.load(new EventEmitter() as any, keys, () => c);
  if (!side) throw new Error("the Sepolia side is not set up");
  const gov = side.gov as any;
  const pc = gov.pc;
  const saved = fs.existsSync(SAVED) ? JSON.parse(fs.readFileSync(SAVED, "utf8")) : {};

  if (cmd === "deploy") {
    const hash = await gov.owner.wallet.deployContract({ abi: V2.abi, bytecode: V2.bytecode, args: [gov.account], account: gov.owner.wallet.account, chain: sepolia });
    const r = await pc.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error("deploy reverted");
    fs.writeFileSync(SAVED, JSON.stringify({ address: r.contractAddress, deployTx: hash, account: gov.account }, null, 2));
    console.log(`ColonyLaws v2 ${r.contractAddress}, owned by the account ${gov.account}: ${ETHERSCAN}/tx/${hash}`);
    return;
  }
  const laws = saved.address as Hex;
  if (!laws) throw new Error("deploy first");

  if (cmd === "setup") {
    const gc = gov.gc();
    const lower = (xs: string[]) => xs.map((x) => x.toLowerCase());
    const have = lower(await gc.getSupportedFunctions());
    const recordActs = [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE];
    if (!have.includes(SEL.recordFitness.toLowerCase())) {
      const r = await gov.guardBatch([{ actionType: GuardConfigActionType.REGISTER_FUNCTION, data: encodeRegisterFunction(pc, gov.defs.guard, SIG.recordFitness, "COLONY_RECORD", recordActs) }]);
      console.log("registered recordFitness(string,int256,int256,int256):", r.ok, r.inner, `${ETHERSCAN}/tx/${r.hash}`);
      await gov.until(async () => lower(await gc.getSupportedFunctions()).includes(SEL.recordFitness.toLowerCase()), "registration");
    }
    const missing: Fn[] = [];
    for (const k of Object.keys(SIG) as Fn[]) if (!lower(await gc.getFunctionWhitelistTargets(SEL[k])).includes(laws.toLowerCase())) missing.push(k);
    if (missing.length) {
      const r = await gov.guardBatch(missing.map((k) => ({ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pc, gov.defs.guard, SEL[k], laws) })));
      console.log(`whitelisted v2 for ${missing.join(", ")}:`, r.ok, r.inner, `${ETHERSCAN}/tx/${r.hash}`);
      await gov.until(async () => lower(await gc.getFunctionWhitelistTargets(SEL[missing.at(-1)!])).includes(laws.toLowerCase()), "whitelist");
    }
    const self = await resolveHandlerForSelectors(gc, SEL.recordFitness);
    const granted = async (r: Hex) => lower(((await gc.getActiveRolePermissions(r).catch(() => [])) as any[]).map((x) => x.functionSelector));
    const acts: any[] = [];
    const grant = (r: Hex, a: number[]) => ({ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pc, gov.defs.rbac, r, { functionSelector: SEL.recordFitness, grantedActionsBitmap: bit(...a), handlerForSelectors: self as Hex[] }) });
    if (!(await granted(R.REFEREE)).includes(SEL.recordFitness.toLowerCase())) acts.push(grant(R.REFEREE, [TxAction.SIGN_META_REQUEST_AND_APPROVE]));
    if (!(await granted(R.BROADCASTER)).includes(SEL.recordFitness.toLowerCase())) acts.push(grant(R.BROADCASTER, [TxAction.EXECUTE_META_REQUEST_AND_APPROVE]));
    if (acts.length) {
      const r = await gov.roleBatch(acts);
      console.log("granted the referee (sign) and broadcaster (submit) on the new recordFitness:", r.ok, r.inner, `${ETHERSCAN}/tx/${r.hash}`);
    }
    fs.writeFileSync(SAVED, JSON.stringify({ ...saved, setup: true }, null, 2));
    console.log("setup done");
    return;
  }

  // what the account and v2 did with a relayed request, read back from its receipt
  const classify = async (hash: Hex): Promise<{ status: string; outcome: string }> => {
    const r = await pc.waitForTransactionReceipt({ hash });
    if (r.status !== "success") {
      // replay it to name the account's reason
      const tx = await pc.getTransaction({ hash });
      const why = await pc.call({ account: tx.from, to: tx.to!, data: tx.input, gas: tx.gas, blockNumber: r.blockNumber - 1n }).then(() => "reverted", (e: any) => explainError(e).errorName ?? "reverted");
      return { status: "reverted", outcome: why };
    }
    const inner = gov.gc().readInnerOutcomes(r, { abi: ERRORS });
    const failed = inner.find((o: any) => o.statusName === "FAILED");
    if (!failed) return { status: "allowed", outcome: inner.map((o: any) => o.statusName).join(",") || "COMPLETED" };
    const f = failed.failure ?? {};
    const args = f.args ? Object.values(f.args).map(String).join(", ") : "";
    return { status: "refused", outcome: `${f.errorName ?? "FAILED"}(${args})` };
  };

  if (cmd === "recheck") {
    const j = JSON.parse(fs.readFileSync(PROOF, "utf8"));
    for (const s of j.steps) {
      if (!s.tx) continue;
      Object.assign(s, await classify(s.tx.split("/").pop() as Hex));
      s.ok = s.expect === "allowed" ? s.status === "allowed" : s.status !== "allowed" && s.outcome.includes(s.expect);
      console.log(`${s.ok ? "ok  " : "FAIL"} ${s.label}: ${s.status} ${s.outcome}  ${s.tx}`);
    }
    fs.writeFileSync(PROOF, JSON.stringify(j, null, 2));
    console.log(`${j.steps.filter((s: any) => s.ok).length}/${j.steps.length} as expected`);
    return;
  }

  // the referee's own key calls v2 directly, skipping the account: v2 refuses anyone but the account
  if (cmd === "bypass") {
    const j = JSON.parse(fs.readFileSync(PROOF, "utf8"));
    j.steps = j.steps.filter((s: any) => s.expect !== "OnlyColony");
    const victim = j.steps[0].args[0];
    const data = encodeFunctionData({ abi: V2.abi, functionName: "recordDeath", args: [victim, "the engine skips the account"] });
    const why = await pc.simulateContract({ account: gov.referee.address, address: laws, abi: V2.abi, functionName: "recordDeath", args: [victim, "the engine skips the account"] })
      .then(() => "no revert", (e: any) => e.walk?.((x: any) => x?.data?.errorName)?.data?.errorName ?? explainError(e).errorName ?? "reverted");
    // the referee only signs, so it holds no ETH: the relayer gives it enough for this one transaction
    if ((await pc.getBalance({ address: gov.referee.address })) < 300_000_000_000_000n) {
      const fund = await gov.relayer.wallet.sendTransaction({ to: gov.referee.address, value: 300_000_000_000_000n, account: gov.relayer.wallet.account, chain: sepolia });
      await pc.waitForTransactionReceipt({ hash: fund });
    }
    const hash = await gov.referee.wallet.sendTransaction({ to: laws, data, gas: 200_000n, account: gov.referee.wallet.account, chain: sepolia });
    const r = await pc.waitForTransactionReceipt({ hash });
    const step = { label: "the engine's referee key calls v2 directly, skipping the account", fn: "recordDeath", args: [victim, "the engine skips the account"], expect: "OnlyColony", status: r.status === "success" ? "allowed" : "reverted", outcome: why, tx: `${ETHERSCAN}/tx/${hash}`, ok: r.status !== "success" && why === "OnlyColony" };
    j.steps.push(step);
    fs.writeFileSync(PROOF, JSON.stringify(j, null, 2));
    console.log(`${step.ok ? "ok  " : "FAIL"} ${step.label}: ${step.status} ${step.outcome}  ${step.tx}`);
    return;
  }

  if (cmd === "proof") {
    const steps: any[] = fs.existsSync(PROOF) ? JSON.parse(fs.readFileSync(PROOF, "utf8")).steps ?? [] : [];
    const tag = process.argv[3] ?? Date.now().toString(36).slice(-4);
    const n = (s: string) => `proof-${s}-${tag}`;
    // the referee asks the account to call v2 (the allowed path); the contract decides
    const ask = async (fn: Fn, args: unknown[], expect: string | null, label: string, signer = gov.referee) => {
      const opType = (await gov.gc().getFunctionSchema(SEL[fn])).operationType as Hex;
      const m = await gov.signNew(signer, { handler: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, target: laws, opType, execSel: SEL[fn], params: params(fn, args), gasLimit: 1_500_000n });
      let hash: Hex | undefined, outcome: string, status: string;
      try {
        const res = await gov.gc().requestAndApproveExecution(m, { from: gov.relayer.address, gas: gov.relayerGas, simulationMode: "skip" } as any);
        hash = res.hash as Hex;
        ({ status, outcome } = await classify(hash));
      } catch (e: any) {
        status = "reverted"; outcome = explainError(e).errorName ?? (e?.shortMessage ?? e?.message ?? "").slice(0, 120);
      }
      const ok = expect ? status !== "allowed" && outcome.includes(expect) : status === "allowed";
      const step = { label, fn, args: args.map(String), expect: expect ?? "allowed", status, outcome, tx: hash ? `${ETHERSCAN}/tx/${hash}` : null, ok };
      steps.push(step);
      console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${status} ${outcome}  ${step.tx ?? ""}`);
      fs.writeFileSync(PROOF, JSON.stringify({ contract: laws, account: gov.account, steps }, null, 2));
    };
    const F = n("founder"), C = n("child"), C2 = n("child2"), G = n("grandchild");
    await ask("recordBirth", [F, "dna", "", "proof"], null, "a founder is born");
    await ask("recordBirth", [C, "dna", F, "proof"], "NoReport", "a child before its parent has a report");
    await ask("recordFitness", [F, 30_000n, 1_030_000n, 20_000_000n], null, "the founder is reported 3% ahead of holding");
    await ask("recordBirth", [C, "dna", F, "proof"], null, "a fit parent has a child");
    await ask("recordBirth", [C2, "dna", F, "proof"], "NoFreshReport", "a second child on the same report");
    await ask("recordFitness", [C, -20_000n, 980_000n, 5_000_000n], null, "the child is reported 2% behind holding");
    await ask("recordDeath", [C, "outcompeted"], "NotDying", "the engine asks to kill an agent only 2% behind");
    await ask("recordBirth", [G, "dna", C, "proof"], "ParentUnfit", "a child from a parent 2% behind");
    await ask("recordBirth", [F, "dna", "", "proof"], "AlreadyBorn", "a second agent with the same name");
    await ask("recordFitness", [C, -70_000n, 930_000n, 5_000_000n], null, "the child is reported 7% behind holding");
    await ask("recordDeath", [C, "outcompeted (-7% vs holding)"], null, "the engine asks to kill an agent 7% behind");
    await ask("recordDeath", [C, "again"], "AlreadyDead", "killing it twice");
    // an agent, not the referee, tries to kill the founder: the account rejects the signer
    const a = c.agents.find((x) => !x.died);
    if (a) {
      const acct = privateKeyToAccount(("0x" + keys.get(a.id).split("|")[0]) as Hex);
      const agent = { address: acct.address, wallet: createWalletClient({ account: acct, chain: sepolia, transport: http(cfg.SEPOLIA_RPC) }) };
      await ask("recordDeath", [F, "a rival wants it gone"], "", `an agent (${a.name}) signs a death itself`, agent);
    }
    const lawsNow = await Promise.all(["dieEdge", "dieAt", "starveAt", "birthEdge", "birthFloor", "maxPop"].map(async (k) => [k, String(await pc.readContract({ address: laws, abi: V2.abi, functionName: "law", args: [("0x" + Buffer.from(k).toString("hex").padEnd(64, "0")) as Hex] }))]));
    fs.writeFileSync(PROOF, JSON.stringify({ contract: laws, account: gov.account, laws: Object.fromEntries(lawsNow), steps }, null, 2));
    console.log(`laws on-chain: ${JSON.stringify(Object.fromEntries(lawsNow))}; ${steps.filter((s) => s.ok).length}/${steps.length} as expected`);
    return;
  }
  console.log("usage: deploy | setup | proof");
}

main().catch((e) => { console.error(e?.shortMessage ?? e?.message ?? e); process.exit(1); });

import fs from "node:fs";
import path from "node:path";
import { encodeFunctionData, keccak256, toBytes, toFunctionSelector, type Address, type Chain, type Hex, type PublicClient, type WalletClient } from "viem";
import {
  BasicFactory, GuardController, RuntimeRBAC, MetaTransactionSigner, TxAction, GuardConfigActionType, RoleConfigActionType,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as GC, GUARD_CONTROLLER_OPERATION_TYPES as GCOP,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RB, RUNTIME_RBAC_OPERATION_TYPES as RBOP,
  guardConfigBatchExecutionParams, encodeAddTargetToWhitelist, encodeRegisterFunction,
  roleConfigBatchExecutionParams, encodeAddFunctionToRole, encodeCreateRole, encodeAddWallet, encodeRevokeWallet,
  resolveHandlerForSelectors, metaTxDeadlineFor, txIdFromReceipt, explainError, ALL_ERROR_ABI,
} from "@bloxchain/sdk";

export type Actor = { address: Address; wallet: WalletClient };

const LAWS = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../contracts/ColonyLaws.json"), "utf8")) as { abi: any[]; bytecode: Hex };
export const LAWS_ABI = LAWS.abi;

const SIG = {
  recordBirth: "recordBirth(string,string,string,string)",
  recordDeath: "recordDeath(string,string)",
  recordFitness: "recordFitness(string,int256)",
  setLaw: "setLaw(bytes32,int256)",
} as const;
type RefereeFn = "recordBirth" | "recordDeath" | "recordFitness";
const SEL = Object.fromEntries(Object.entries(SIG).map(([k, v]) => [k, toFunctionSelector(v)])) as Record<keyof typeof SIG, Hex>;
const role = (name: string) => keccak256(toBytes(name));
const R = { OWNER: role("OWNER_ROLE"), BROADCASTER: role("BROADCASTER_ROLE"), REFEREE: role("COLONY_REFEREE"), AGENT: role("COLONY_AGENT") };
const bit = (...acts: number[]) => acts.reduce((m, a) => m | (1 << a), 0);
const params = (fn: keyof typeof SIG, args: unknown[]) => encodeFunctionData({ abi: LAWS.abi, functionName: fn, args }).replace(/^0x[0-9a-f]{8}/, "0x") as Hex;
export const lawKey = (name: string) => keccak256(toBytes(name));

export type Outcome = { ok: boolean; hash?: Hex; gas?: bigint; inner?: string; error?: string; txId?: bigint };

/**
 * The colony's Bloxchain governed account and the ColonyLaws register it owns. Who may act:
 * - owner (the colony's owner key; recovery is Chris's Ledger): approves held actions, changes laws
 * - relayer (broadcaster): submits signed meta-transactions, pays gas
 * - referee (code): may sign recordBirth / recordDeath / recordFitness, nothing else
 * - agents: may only REQUEST a law change (time-locked); they cannot record anything
 */
export class Governance {
  account?: Address;
  laws?: Address;
  /**
   * Gas for the relayer's submissions. Sepolia prices storage far above a local chain (Bloxchain's
   * notes show a mint at ~77M gas there vs ~16M locally), and an estimate that is too tight lets the
   * inner execution run out of gas while the outer transaction still "succeeds".
   */
  /**
   * Every relayed call reserves 30M gas. The SDK's estimates run short on Sepolia, and a lower cap
   * fails inside the account: a birth record uses 2.8M, yet under a 4M limit its inner call fails.
   */
  relayerGas = 30_000_000n;
  constructor(
    readonly pc: PublicClient,
    readonly chain: Chain,
    readonly owner: Actor,
    readonly relayer: Actor,
    readonly referee: Actor,
    readonly defs: { guard: Address; rbac: Address },
    opts: { account?: Address; laws?: Address } = {},
  ) {
    this.account = opts.account;
    this.laws = opts.laws;
  }

  private gc(w: WalletClient = this.relayer.wallet) {
    return new GuardController(this.pc as any, w as any, this.account!, this.chain);
  }
  private rbac() {
    return new RuntimeRBAC(this.pc as any, this.relayer.wallet as any, this.account!, this.chain);
  }

  /** mint the colony account through the official BasicFactory */
  async mintAccount(factory: Address, recovery: Address, gasLimit?: bigint): Promise<Address> {
    const f = new BasicFactory(this.pc as any, this.owner.wallet as any, factory, this.chain, gasLimit);
    const res = await f.cloneBlox({ initialOwner: this.owner.address, broadcaster: this.relayer.address, recovery, timeLockPeriodSec: 86_400n }, { from: this.owner.address });
    const r = await res.wait();
    const acct = f.cloneAddressFromReceipt(r);
    if (!acct) throw new Error("the factory did not report the new account");
    this.account = acct;
    return acct;
  }

  /** deploy ColonyLaws, owned by the colony account */
  async deployLaws(deployer: Actor): Promise<Address> {
    const hash = await deployer.wallet.deployContract({ abi: LAWS.abi, bytecode: LAWS.bytecode, args: [this.account], account: deployer.wallet.account!, chain: this.chain });
    const r = await this.pc.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error("ColonyLaws deploy reverted");
    this.laws = r.contractAddress!;
    return this.laws;
  }

  private async signNew(signer: Actor, o: { handler: Hex; target: Address; opType: Hex; execSel: Hex; params: Hex; gasLimit?: bigint; wrapper?: any }) {
    const w = o.wrapper ?? this.gc();
    const deadline = await metaTxDeadlineFor(this.pc as any, 3600);
    const mp = await w.createMetaTxParams(this.account, o.handler, TxAction.SIGN_META_REQUEST_AND_APPROVE, deadline, 0n, signer.address);
    const unsigned = await w.generateUnsignedMetaTransactionForNew(signer.address, o.target, 0n, o.gasLimit ?? 300_000n, o.opType, o.execSel, o.params, mp);
    return new MetaTransactionSigner(this.pc as any, signer.wallet as any, this.account!, this.chain).signMetaTransactionWithWallet(unsigned);
  }

  private async signExisting(signer: Actor, txId: bigint, handler: Hex, action: number) {
    const gc = this.gc();
    const deadline = await metaTxDeadlineFor(this.pc as any, 3600);
    const mp = await gc.createMetaTxParams(this.account!, handler, action as TxAction, deadline, 0n, signer.address);
    const unsigned = await gc.generateUnsignedMetaTransactionForExisting(txId, mp);
    return new MetaTransactionSigner(this.pc as any, signer.wallet as any, this.account!, this.chain).signMetaTransactionWithWallet(unsigned);
  }

  private async settle(res: any): Promise<Outcome> {
    const r = await res.wait();
    const inner = this.gc().readInnerOutcomes(r, { abi: ALL_ERROR_ABI });
    const failed = inner.find((o: any) => o.statusName === "FAILED");
    return { ok: r.status === "success" && !failed, hash: r.transactionHash, gas: r.gasUsed, inner: inner.map((o: any) => `${o.statusName}${o.failure ? " " + o.failure.errorName : ""}`).join("; "), txId: txIdFromReceipt(r, { address: this.account }) ?? undefined };
  }

  private async guardBatch(actions: { actionType: number; data: Hex }[]) {
    const p = guardConfigBatchExecutionParams(this.pc as any, this.defs.guard, actions);
    const m = await this.signNew(this.owner, { handler: GC.GUARD_CONFIG_BATCH_META_SELECTOR, target: this.account!, opType: GCOP.CONTROLLER_CONFIG_BATCH, execSel: GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR, params: p, gasLimit: 0n });
    return this.settle(await this.gc().guardConfigBatchRequestAndApprove(m, { from: this.relayer.address, gas: this.relayerGas } as any));
  }

  private async roleBatch(actions: { actionType: number; data: Hex }[]) {
    const p = roleConfigBatchExecutionParams(this.pc as any, this.defs.rbac, actions);
    const m = await this.signNew(this.owner, { handler: RB.ROLE_CONFIG_BATCH_META_SELECTOR, target: this.account!, opType: RBOP.ROLE_CONFIG_BATCH, execSel: RB.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR, params: p, gasLimit: 0n, wrapper: this.rbac() });
    return this.settle(await this.rbac().roleConfigBatchRequestAndApprove(m, { from: this.relayer.address, gas: this.relayerGas } as any));
  }

  /** poll until a read reflects a write (public RPCs are load-balanced and can lag a block) */
  private async until(check: () => Promise<boolean>, what: string, tries = 20) {
    for (let i = 0; i < tries; i++) {
      if (await check().catch(() => false)) return;
      await new Promise((r) => setTimeout(r, 3000));
    }
    throw new Error(`timed out waiting for ${what}`);
  }

  /**
   * The colony's rules: register ColonyLaws' functions with the account, whitelist ColonyLaws as
   * their only target, and grant the roles. Idempotent: it reads what is already there and adds
   * only what is missing, so a setup that stopped half-way can simply be run again. Each batch is
   * checked inside (a failed batch still mines as a success, so `settle` reads the inner outcome).
   */
  async setup(): Promise<Outcome[]> {
    const pc = this.pc as any, G = this.defs.guard, B = this.defs.rbac;
    const gc = this.gc();
    const lower = (xs: readonly string[]) => xs.map((x) => x.toLowerCase());
    const recordActs = [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE];
    const lawActs = [TxAction.EXECUTE_TIME_DELAY_REQUEST, TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL, TxAction.SIGN_META_APPROVE, TxAction.EXECUTE_META_APPROVE, TxAction.SIGN_META_CANCEL, TxAction.EXECUTE_META_CANCEL, TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE];
    const keys = Object.keys(SIG) as (keyof typeof SIG)[];
    const out: Outcome[] = [];

    // 1. register the functions that are not registered yet
    const registered = async () => lower((await gc.getSupportedFunctions()) as string[]);
    const have = await registered();
    const toRegister = keys.filter((k) => !have.includes(SEL[k].toLowerCase()));
    if (toRegister.length) {
      out.push(await this.guardBatch(toRegister.map((k) => ({
        actionType: GuardConfigActionType.REGISTER_FUNCTION,
        data: encodeRegisterFunction(pc, G, SIG[k], k === "setLaw" ? "COLONY_LAW" : "COLONY_RECORD", k === "setLaw" ? lawActs : recordActs),
      }))));
      await this.until(async () => (await registered()).includes(SEL[toRegister.at(-1)!].toLowerCase()), "the functions to register");
    }

    // 2. whitelist ColonyLaws for each of them
    const missingWl: (keyof typeof SIG)[] = [];
    for (const k of keys) if (!lower((await gc.getFunctionWhitelistTargets(SEL[k])) as string[]).includes(this.laws!.toLowerCase())) missingWl.push(k);
    if (missingWl.length) {
      out.push(await this.guardBatch(missingWl.map((k) => ({ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pc, G, SEL[k], this.laws!) }))));
      await this.until(async () => lower((await gc.getFunctionWhitelistTargets(SEL[missingWl.at(-1)!])) as string[]).includes(this.laws!.toLowerCase()), "the whitelist");
    }

    // 3. roles and grants that are not there yet
    const rae = GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, ewt = GC.EXECUTE_WITH_TIMELOCK_SELECTOR;
    const roles = lower((await gc.getSupportedRoles()) as string[]);
    const granted = async (role: Hex) => (roles.includes(role.toLowerCase()) || role === R.OWNER || role === R.BROADCASTER)
      ? lower(((await gc.getActiveRolePermissions(role).catch(() => [])) as any[]).map((x) => x.functionSelector))
      : [];
    const grant = (r: Hex, sel: Hex, acts: number[], handlers: readonly Hex[]) => ({ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pc, B, r, { functionSelector: sel, grantedActionsBitmap: bit(...acts), handlerForSelectors: handlers as Hex[] }) });
    const acts: { actionType: number; data: Hex }[] = [];
    const want: { role: Hex; sel: Hex; acts: number[]; handlers: readonly Hex[] }[] = [];
    want.push({ role: R.REFEREE, sel: rae, acts: [TxAction.SIGN_META_REQUEST_AND_APPROVE], handlers: await resolveHandlerForSelectors(gc, rae) });
    want.push({ role: R.AGENT, sel: ewt, acts: [TxAction.EXECUTE_TIME_DELAY_REQUEST], handlers: await resolveHandlerForSelectors(gc, ewt) });
    // functions registered at runtime must name themselves as their handler (Bloxchain's rule)
    for (const fn of ["recordBirth", "recordDeath", "recordFitness"] as RefereeFn[]) {
      const self = await resolveHandlerForSelectors(gc, SEL[fn]);
      want.push({ role: R.REFEREE, sel: SEL[fn], acts: [TxAction.SIGN_META_REQUEST_AND_APPROVE], handlers: self });
      want.push({ role: R.BROADCASTER, sel: SEL[fn], acts: [TxAction.EXECUTE_META_REQUEST_AND_APPROVE], handlers: self });
    }
    const lawSelf = await resolveHandlerForSelectors(gc, SEL.setLaw);
    want.push({ role: R.OWNER, sel: SEL.setLaw, acts: [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.SIGN_META_APPROVE, TxAction.SIGN_META_CANCEL, TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL], handlers: lawSelf });
    want.push({ role: R.BROADCASTER, sel: SEL.setLaw, acts: [TxAction.EXECUTE_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_APPROVE, TxAction.EXECUTE_META_CANCEL], handlers: lawSelf });
    want.push({ role: R.AGENT, sel: SEL.setLaw, acts: [TxAction.EXECUTE_TIME_DELAY_REQUEST], handlers: lawSelf });

    if (!roles.includes(R.REFEREE.toLowerCase())) acts.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pc, B, "COLONY_REFEREE", 2n) });
    if (!roles.includes(R.REFEREE.toLowerCase()) || !lower((await gc.getAuthorizedWallets(R.REFEREE).catch(() => [])) as string[]).includes(this.referee.address.toLowerCase()))
      acts.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(pc, B, R.REFEREE, this.referee.address) });
    if (!roles.includes(R.AGENT.toLowerCase())) acts.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pc, B, "COLONY_AGENT", 15n) });
    const cache = new Map<string, string[]>();
    for (const w of want) {
      if (!cache.has(w.role)) cache.set(w.role, await granted(w.role));
      if (!cache.get(w.role)!.includes(w.sel.toLowerCase())) acts.push(grant(w.role, w.sel, w.acts, w.handlers));
    }
    if (acts.length) out.push(await this.roleBatch(acts));
    return out;
  }

  /** a newborn joins the AGENT role (request-only) */
  async addAgent(agent: Address): Promise<Outcome> {
    return this.roleBatch([{ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(this.pc as any, this.defs.rbac, R.AGENT, agent) }]);
  }

  /** dead agents' keys leave the AGENT role: it holds 15 wallets, and the living need the room */
  async removeAgents(agents: Address[]): Promise<Outcome | null> {
    if (!agents.length) return null;
    return this.roleBatch(agents.map((a) => ({ actionType: RoleConfigActionType.REVOKE_WALLET, data: encodeRevokeWallet(this.pc as any, this.defs.rbac, R.AGENT, a) })));
  }

  /** the keys in the AGENT role now */
  async agentWallets(): Promise<string[]> {
    return ((await this.gc(this.owner.wallet).getAuthorizedWallets(R.AGENT).catch(() => [])) as string[]).map((w) => w.toLowerCase());
  }

  /** whether an agent's key is in the AGENT role (read as the owner: the account's views need an authorized caller) */
  async isAgent(agent: Address): Promise<boolean> {
    const ws = (await this.gc(this.owner.wallet).getAuthorizedWallets(R.AGENT).catch(() => [])) as string[];
    return ws.map((w) => w.toLowerCase()).includes(agent.toLowerCase());
  }

  /** the referee records a birth, a death or a fitness score: signed by the referee, relayed */
  async record(fn: RefereeFn, args: unknown[]): Promise<Outcome> {
    const opType = (await this.gc().getFunctionSchema(SEL[fn])).operationType as Hex;
    const m = await this.signNew(this.referee, { handler: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, target: this.laws!, opType, execSel: SEL[fn], params: params(fn, args) });
    return this.settle(await this.gc().requestAndApproveExecution(m, { from: this.relayer.address, gas: this.relayerGas } as any));
  }

  /**
   * The referee writes into another register the account whitelists (ColonyLaws v2), signed and
   * relayed like `record`. A refusal by the register mines as a success of the account, with the
   * register's error as the inner call's result: `failure` carries it, decoded with the register's ABI.
   */
  async recordTo(target: Address, abi: any[], fn: string, args: unknown[]): Promise<Outcome & { failure?: { errorName?: string; args?: Record<string, unknown> }; logs?: any[] }> {
    const sel = toFunctionSelector(abi.find((x) => x.type === "function" && x.name === fn));
    const opType = (await this.gc().getFunctionSchema(sel)).operationType as Hex;
    const p = encodeFunctionData({ abi, functionName: fn, args }).replace(/^0x[0-9a-f]{8}/, "0x") as Hex;
    const m = await this.signNew(this.referee, { handler: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, target, opType, execSel: sel, params: p, gasLimit: 1_500_000n });
    const res: any = await this.gc().requestAndApproveExecution(m, { from: this.relayer.address, gas: this.relayerGas, simulationMode: "skip" } as any);
    const r = await res.wait();
    const inner = this.gc().readInnerOutcomes(r, { abi: [...(ALL_ERROR_ABI as any[]), ...abi.filter((x) => x.type === "error")] } as any);
    const failed: any = inner.find((o: any) => o.statusName === "FAILED");
    return { ok: r.status === "success" && !failed, hash: r.transactionHash, gas: r.gasUsed, inner: inner.map((o: any) => o.statusName).join("; "), failure: failed?.failure, logs: r.logs };
  }

  /**
   * An agent tries to write its own fitness. The agent signs the request itself; the account
   * rejects it on-chain (the agent role holds no right on recordFitness). Sent past the SDK's
   * pre-flight so the rejection is a mined, linkable transaction.
   */
  async agentCheats(agent: Actor, name: string, fitness: bigint): Promise<Outcome> {
    try {
      const opType = (await this.gc().getFunctionSchema(SEL.recordFitness)).operationType as Hex;
      const m = await this.signNew(agent, { handler: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, target: this.laws!, opType, execSel: SEL.recordFitness, params: params("recordFitness", [name, fitness]) });
      const res: any = await this.gc().requestAndApproveExecution(m, { from: this.relayer.address, simulationMode: "skip", gas: 3_000_000n } as any);
      const r = await this.pc.waitForTransactionReceipt({ hash: res.hash });
      return { ok: r.status === "success", hash: res.hash, gas: r.gasUsed, error: r.status === "success" ? undefined : "rejected on-chain" };
    } catch (e) {
      const x = explainError(e);
      return { ok: false, error: x.errorName ?? (e as Error).message.slice(0, 160) };
    }
  }

  /**
   * An agent aims a law change at a contract that is not the colony's register (say, a copy it
   * controls). The account reverts it on-chain with TargetNotWhitelisted; the transaction is
   * mined so the rejection has an explorer link.
   */
  async agentStrays(agent: Actor, target: Address): Promise<Outcome> {
    const opType = (await this.gc().getFunctionSchema(SEL.setLaw)).operationType as Hex;
    // sent raw, past the SDK's pre-flight, so the account itself rejects it in a mined transaction
    const data = encodeFunctionData({
      abi: [{ type: "function", name: "executeWithTimeLock", stateMutability: "nonpayable", inputs: [{ name: "target", type: "address" }, { name: "value", type: "uint256" }, { name: "functionSelector", type: "bytes4" }, { name: "params", type: "bytes" }, { name: "gasLimit", type: "uint256" }, { name: "operationType", type: "bytes32" }], outputs: [{ type: "uint256" }] }],
      functionName: "executeWithTimeLock",
      args: [target, 0n, SEL.setLaw, params("setLaw", [lawKey("rent"), 0n]), 200_000n, opType],
    });
    let error = "reverted";
    try {
      await this.pc.call({ account: agent.address, to: this.account, data });
    } catch (e) {
      error = explainError(e).errorName ?? "reverted";
    }
    const hash = await agent.wallet.sendTransaction({ to: this.account!, data, gas: 2_000_000n, account: agent.wallet.account!, chain: this.chain });
    const r = await this.pc.waitForTransactionReceipt({ hash });
    return { ok: r.status === "success", hash, gas: r.gasUsed, error: r.status === "success" ? undefined : error };
  }

  /** an agent requests a law change: held behind the time-lock until the owner approves or cancels */
  async proposeLaw(agent: Actor, key: string, value: bigint): Promise<Outcome> {
    const opType = (await this.gc().getFunctionSchema(SEL.setLaw)).operationType as Hex;
    const gc = this.gc(agent.wallet);
    return this.settle(await gc.executeWithTimeLock(this.laws!, 0n, SEL.setLaw, params("setLaw", [lawKey(key), value]), 200_000n, opType, { from: agent.address, gas: this.relayerGas } as any));
  }

  /** the owner approves a held law change now (signed approval, relayed: no waiting for the time-lock) */
  async approveLaw(txId: bigint): Promise<Outcome> {
    const m = await this.signExisting(this.owner, txId, GC.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_APPROVE);
    return this.settle(await this.gc().approveTimeLockExecutionWithMetaTx(m, { from: this.relayer.address, gas: this.relayerGas } as any));
  }

  async cancelLaw(txId: bigint): Promise<Outcome> {
    const m = await this.signExisting(this.owner, txId, GC.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_CANCEL);
    return this.settle(await this.gc().cancelTimeLockExecutionWithMetaTx(m, { from: this.relayer.address, gas: this.relayerGas } as any));
  }

  async lifeOf(name: string) {
    return this.pc.readContract({ address: this.laws!, abi: LAWS.abi, functionName: "life", args: [name] }) as Promise<any>;
  }
  async lawOf(key: string) {
    return this.pc.readContract({ address: this.laws!, abi: LAWS.abi, functionName: "law", args: [lawKey(key)] }) as Promise<bigint>;
  }
}

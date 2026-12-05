import { AccountAllowanceApproveTransaction, Hbar, TokenAssociateTransaction, TokenId, TransactionId, TransferTransaction } from "@hiero-ledger/sdk";
import { createAccount, balances, sendHbar, deleteAccount } from "./hedera/accounts.ts";
import { proposeTransfer, signSchedule, scheduleStatus } from "./hedera/schedule.ts";
import { publish } from "./hedera/hcs.ts";
import { swap, SAUCER, type SwapResult } from "./hedera/saucer.ts";
import { clientFor, parseKey, submit, type Signer } from "./hedera/net.ts";
import { retry } from "./retry.ts";
import type { Keystore } from "./colony/state.ts";

/** Everything the colony asks of the ledger. `liveChain` is Hedera; tests use `fakeChain`. */
export interface Chain {
  network: string;
  treasuryId: string;
  /** a new agent account funded by `from` (the treasury or a parent) */
  createAgent(from: string, hbar: number, memo: string): Promise<{ id: string; evm: string }>;
  balances(id: string): Promise<{ hbar: number; usdc: number }>;
  send(from: string, to: string, hbar: number, memo?: string): Promise<string>;
  sendUsdc(from: string, to: string, usdc: number): Promise<string>;
  /** the agent signs the treasury an allowance (its rent mandate) */
  signMandate(agentId: string, hbar: number): Promise<string>;
  /** the treasury collects under the mandate; fails on-chain past it */
  collect(agentId: string, hbar: number, memo: string): Promise<string>;
  swap(agentId: string, from: "HBAR" | "USDC", amount: number): Promise<SwapResult>;
  /**
   * The colony bank: the agent sells `usdc` to the treasury for `hbar` in one atomic transfer the
   * treasury pays the fee for, so an agent with no HBAR left for fees can still eat.
   */
  bankSwap(agentId: string, usdc: number, hbar: number): Promise<SwapResult>;
  /** schedule a transfer of extra capital treasury -> agent; runs only when the owner signs */
  proposeCapital(agentId: string, hbar: number, memo: string): Promise<string>;
  /** the owner signs; `ok` is the scheduled transfer's own result */
  approveSchedule(scheduleId: string): Promise<{ tx: string; ok: boolean; status: string }>;
  scheduleStatus(scheduleId: string): Promise<"pending" | "executed" | "deleted" | "expired">;
  /** apoptosis: tokens home, dissociate, delete into the treasury */
  kill(agentId: string): Promise<string[]>;
  publish(topic: string, msg: object): Promise<number>;
}

export function liveChain(o: { network: string; treasury: Signer; keys: Keystore }): Chain {
  const t = o.treasury;
  const signer = (id: string): Signer & { evm: string } => {
    const [key, evm] = o.keys.get(id).split("|");
    return { id, key: parseKey(key), evm };
  };
  const anySigner = (id: string): Signer => (id === t.id ? t : signer(id));
  return {
    network: o.network,
    treasuryId: t.id,
    async createAgent(from, hbar, memo) {
      const a = await createAccount(anySigner(from), hbar, memo);
      o.keys.put(a.id, `${a.key}|${a.evm}`);
      // associate USDC up front: auto-association inside a swap costs ~700K extra gas
      const s = signer(a.id);
      const c = clientFor(s);
      await retry(async () => (await (await new TokenAssociateTransaction().setAccountId(a.id).setTokenIds([TokenId.fromString(SAUCER.usdc)]).freezeWith(c).sign(s.key)).execute(c)).getReceipt(c));
      return { id: a.id, evm: a.evm };
    },
    async balances(id) {
      const b = await balances(null, id);
      return { hbar: b.hbar, usdc: (b.tokens[SAUCER.usdc] ?? 0) / 10 ** SAUCER.usdcDecimals };
    },
    send: (from, to, hbar, memo) => sendHbar(anySigner(from), to, hbar, memo),
    async sendUsdc(from, to, usdc) {
      const s = anySigner(from);
      const c = clientFor(s);
      const amt = Math.floor(usdc * 10 ** SAUCER.usdcDecimals);
      const tx = await new TransferTransaction().addTokenTransfer(TokenId.fromString(SAUCER.usdc), from, -amt).addTokenTransfer(TokenId.fromString(SAUCER.usdc), to, amt).execute(c);
      await tx.getReceipt(c);
      return tx.transactionId.toString();
    },
    async signMandate(agentId, hbar) {
      const s = signer(agentId);
      const c = clientFor(s);
      const tx = await retry(() => new AccountAllowanceApproveTransaction().approveHbarAllowance(agentId, t.id, new Hbar(hbar)).execute(c));
      await tx.getReceipt(c);
      return tx.transactionId.toString();
    },
    async collect(agentId, hbar, memo) {
      const c = clientFor(t);
      const tiny = Math.round(hbar * 1e8);
      const tx = await new TransferTransaction()
        .addApprovedHbarTransfer(agentId, Hbar.fromTinybars(-tiny))
        .addHbarTransfer(t.id, Hbar.fromTinybars(tiny))
        .setTransactionId(TransactionId.generate(t.id))
        .setTransactionMemo(memo.slice(0, 100))
        .execute(c);
      await tx.getReceipt(c);
      return tx.transactionId.toString();
    },
    swap: (agentId, from, amount) => swap(signer(agentId), from, amount),
    async bankSwap(agentId, usdc, hbar) {
      try {
        const c = clientFor(t);
        const units = Math.floor(usdc * 10 ** SAUCER.usdcDecimals);
        const tiny = Math.round(hbar * 1e8);
        const token = TokenId.fromString(SAUCER.usdc);
        const tx = new TransferTransaction()
          .addTokenTransfer(token, agentId, -units)
          .addTokenTransfer(token, t.id, units)
          .addHbarTransfer(t.id, Hbar.fromTinybars(-tiny))
          .addHbarTransfer(agentId, Hbar.fromTinybars(tiny))
          .setTransactionId(TransactionId.generate(t.id))
          .setTransactionMemo("colony bank")
          .freezeWith(c);
        await tx.sign(signer(agentId).key);
        const { id } = await submit(tx, c);
        return { ok: true, out: hbar, tx: id, fee: 0 };
      } catch (e) {
        return { ok: false, out: 0, error: String((e as any)?.status ?? (e as Error).message).slice(0, 160) };
      }
    },
    proposeCapital: (agentId, hbar, memo) => proposeTransfer(signer(agentId), t.id, agentId, hbar, memo),
    approveSchedule: (id) => signSchedule(t, id),
    scheduleStatus: (id) => scheduleStatus(t, id),
    async kill(agentId) {
      const steps: string[] = [];
      // the treasury pays the fees, so an agent that starved to zero HBAR can still be retired
      await deleteAccount(signer(agentId), t.id, steps, t);
      return steps;
    },
    publish: (topic, msg) => publish(t, topic, msg),
  };
}

import { Hbar, ScheduleCreateTransaction, ScheduleId, ScheduleInfoQuery, ScheduleSignTransaction, Timestamp, TransactionReceiptQuery, TransferTransaction } from "@hiero-ledger/sdk";
import { clientFor, submit, type Signer } from "./net.ts";
import { retry } from "../retry.ts";

/**
 * A big move waits for its owner: the agent schedules a transfer of extra capital from the
 * treasury to itself. It runs only when the treasury signs, and expires after `hours`.
 */
export async function proposeTransfer(payer: Signer, from: string, to: string, hbar: number, memo: string, hours = 24): Promise<string> {
  const c = clientFor(payer);
  const tiny = Math.round(hbar * 1e8);
  const inner = new TransferTransaction().addHbarTransfer(from, Hbar.fromTinybars(-tiny)).addHbarTransfer(to, Hbar.fromTinybars(tiny));
  const tx = new ScheduleCreateTransaction()
    .setScheduledTransaction(inner)
    .setScheduleMemo(memo.slice(0, 100))
    .setExpirationTime(Timestamp.fromDate(new Date(Date.now() + hours * 3600_000)))
    .freezeWith(c);
  const { receipt } = await submit(tx, c);
  return receipt.scheduleId!.toString();
}

/**
 * The owner's approval. The signature can succeed while the scheduled transfer itself fails (say
 * the treasury is short), so the scheduled transaction's own receipt decides `ok`.
 */
export async function signSchedule(signer: Signer, id: string): Promise<{ tx: string; ok: boolean; status: string }> {
  const c = clientFor(signer);
  const sign = await new ScheduleSignTransaction().setScheduleId(ScheduleId.fromString(id)).freezeWith(c).sign(signer.key);
  const { id: tx } = await submit(sign, c);
  const info = await retry(() => new ScheduleInfoQuery().setScheduleId(ScheduleId.fromString(id)).execute(c));
  if (!info.executed || !info.scheduledTransactionId) return { tx, ok: false, status: "NOT_EXECUTED" };
  let status = "UNKNOWN";
  try {
    status = String((await new TransactionReceiptQuery().setTransactionId(info.scheduledTransactionId).execute(c)).status);
  } catch (e: any) {
    status = String(e?.status ?? e?.message ?? "UNKNOWN");
  }
  return { tx, ok: status === "SUCCESS", status };
}

export async function scheduleStatus(payer: Signer, id: string): Promise<"pending" | "executed" | "deleted" | "expired"> {
  const c = clientFor(payer);
  const info = await retry(() => new ScheduleInfoQuery().setScheduleId(ScheduleId.fromString(id)).execute(c));
  if (info.executed) return "executed";
  if (info.deleted) return "deleted";
  if (info.expirationTime && info.expirationTime.toDate().getTime() < Date.now()) return "expired";
  return "pending";
}

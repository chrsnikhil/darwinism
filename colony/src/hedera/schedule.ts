import { Hbar, ScheduleCreateTransaction, ScheduleId, ScheduleInfoQuery, ScheduleSignTransaction, Timestamp, TransferTransaction } from "@hiero-ledger/sdk";
import { clientFor, type Signer } from "./net.ts";
import { retry } from "../retry.ts";

/**
 * A big move waits for its owner: the agent schedules a transfer of extra capital from the
 * treasury to itself. It runs only when the treasury signs, and expires after `hours`.
 */
export async function proposeTransfer(payer: Signer, from: string, to: string, hbar: number, memo: string, hours = 24): Promise<string> {
  const c = clientFor(payer);
  const tiny = Math.round(hbar * 1e8);
  const inner = new TransferTransaction().addHbarTransfer(from, Hbar.fromTinybars(-tiny)).addHbarTransfer(to, Hbar.fromTinybars(tiny));
  const tx = await retry(() => new ScheduleCreateTransaction()
    .setScheduledTransaction(inner)
    .setScheduleMemo(memo.slice(0, 100))
    .setExpirationTime(Timestamp.fromDate(new Date(Date.now() + hours * 3600_000)))
    .execute(c));
  const r = await tx.getReceipt(c);
  return r.scheduleId!.toString();
}

/** the owner's approval */
export async function signSchedule(signer: Signer, id: string): Promise<string> {
  const c = clientFor(signer);
  const tx = await (await new ScheduleSignTransaction().setScheduleId(ScheduleId.fromString(id)).freezeWith(c).sign(signer.key)).execute(c);
  await tx.getReceipt(c);
  return tx.transactionId.toString();
}

export async function scheduleStatus(payer: Signer, id: string): Promise<"pending" | "executed" | "deleted" | "expired"> {
  const c = clientFor(payer);
  const info = await retry(() => new ScheduleInfoQuery().setScheduleId(ScheduleId.fromString(id)).execute(c));
  if (info.executed) return "executed";
  if (info.deleted) return "deleted";
  if (info.expirationTime && info.expirationTime.toDate().getTime() < Date.now()) return "expired";
  return "pending";
}

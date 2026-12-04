import { AccountAllowanceApproveTransaction, Hbar, TransactionId, TransferTransaction } from "@hiero-ledger/sdk";
import { clientFor, type Signer } from "./net.ts";
import { retry } from "../retry.ts";

/** The treasury lets an agent draw up to `hbar` of food. Replaces any earlier allowance. */
export async function grantFood(treasury: Signer, agentId: string, hbar: number): Promise<string> {
  const c = clientFor(treasury);
  const tx = await retry(() => new AccountAllowanceApproveTransaction().approveHbarAllowance(treasury.id, agentId, new Hbar(hbar)).execute(c));
  await tx.getReceipt(c);
  return tx.transactionId.toString();
}

/** The agent draws food from the treasury under its allowance. Fails on-chain past the limit. */
export async function pullFood(agent: Signer, treasuryId: string, hbar: number): Promise<string> {
  const c = clientFor(agent);
  const tiny = Math.round(hbar * 1e8);
  const tx = await new TransferTransaction()
    .addApprovedHbarTransfer(treasuryId, Hbar.fromTinybars(-tiny))
    .addHbarTransfer(agent.id, Hbar.fromTinybars(tiny))
    .setTransactionId(TransactionId.generate(agent.id))
    .execute(c);
  await tx.getReceipt(c);
  return tx.transactionId.toString();
}

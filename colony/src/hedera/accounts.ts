import {
  AccountBalanceQuery, AccountCreateTransaction, AccountDeleteTransaction, AccountId, Hbar, HbarUnit,
  PrivateKey, TokenDissociateTransaction, TokenId, TransferTransaction,
} from "@hiero-ledger/sdk";
import { clientFor, mirror, type Signer } from "./net.ts";
import { retry } from "../retry.ts";

export type NewAccount = { id: string; evm: string; key: string };

/**
 * A new ECDSA account with an EVM alias (so it can also sign EIP-712 consents) and unlimited
 * automatic token associations (so swap outputs land without a separate associate call).
 */
export async function createAccount(payer: Signer, hbar: number, memo = ""): Promise<NewAccount> {
  const key = PrivateKey.generateECDSA();
  const c = clientFor(payer);
  const r = await retry(async () => (await new AccountCreateTransaction()
    .setECDSAKeyWithAlias(key)
    .setInitialBalance(new Hbar(hbar))
    .setMaxAutomaticTokenAssociations(-1)
    .setAccountMemo(memo.slice(0, 100))
    .execute(c)).getReceipt(c));
  const id = r.accountId!.toString();
  return { id, evm: "0x" + key.publicKey.toEvmAddress(), key: key.toStringRaw() };
}

/** HBAR from the network (instant), tokens from the mirror node (a few seconds behind) */
export async function balances(payer: Signer, id: string): Promise<{ hbar: number; tokens: Record<string, number> }> {
  const c = clientFor(payer);
  const b = await retry(() => new AccountBalanceQuery().setAccountId(id).execute(c));
  const tokens: Record<string, number> = {};
  try {
    const t = await mirror<{ tokens: { token_id: string; balance: number }[] }>(`/accounts/${id}/tokens?limit=50`);
    for (const x of t.tokens) tokens[x.token_id] = x.balance;
  } catch {
    /* the mirror can lag or rate-limit; HBAR is what matters most */
  }
  return { hbar: b.hbars.to(HbarUnit.Hbar).toNumber(), tokens };
}

/** HBAR transfer, `from` signs */
export async function sendHbar(from: Signer, to: string, hbar: number, memo = ""): Promise<string> {
  const c = clientFor(from);
  const tiny = Math.round(hbar * 1e8);
  const tx = await retry(() => new TransferTransaction().addHbarTransfer(from.id, Hbar.fromTinybars(-tiny)).addHbarTransfer(to, Hbar.fromTinybars(tiny)).setTransactionMemo(memo.slice(0, 100)).execute(c));
  await tx.getReceipt(c);
  return tx.transactionId.toString();
}

/** token transfer in the token's smallest unit, `from` signs */
export async function sendToken(from: Signer, token: string, to: string, amount: number): Promise<string> {
  const c = clientFor(from);
  const tx = await retry(() => new TransferTransaction().addTokenTransfer(TokenId.fromString(token), from.id, -amount).addTokenTransfer(TokenId.fromString(token), to, amount).execute(c));
  await tx.getReceipt(c);
  return tx.transactionId.toString();
}

/**
 * Apoptosis: send every token home, dissociate, then delete the account so its remaining HBAR goes
 * to `home`. Hedera refuses to delete an account that still holds tokens.
 */
export async function deleteAccount(agent: Signer, home: string, steps: string[] = []): Promise<string> {
  const c = clientFor(agent);
  const t = await mirror<{ tokens: { token_id: string; balance: number }[] }>(`/accounts/${agent.id}/tokens?limit=50`);
  const held = t.tokens.filter((x) => x.balance > 0);
  for (const x of held) {
    try {
      await sendToken(agent, x.token_id, home, x.balance);
      steps.push(`sent ${x.token_id} home`);
    } catch (e) {
      steps.push(`could not send ${x.token_id}: ${(e as Error).message}`);
    }
  }
  if (t.tokens.length) {
    try {
      const d = await new TokenDissociateTransaction().setAccountId(agent.id).setTokenIds(t.tokens.map((x) => TokenId.fromString(x.token_id))).freezeWith(c).sign(agent.key);
      await (await d.execute(c)).getReceipt(c);
      steps.push("dissociated tokens");
    } catch (e) {
      steps.push(`dissociate: ${(e as Error).message}`);
    }
  }
  const del = await new AccountDeleteTransaction().setAccountId(AccountId.fromString(agent.id)).setTransferAccountId(AccountId.fromString(home)).freezeWith(c).sign(agent.key);
  const resp = await del.execute(c);
  await resp.getReceipt(c);
  steps.push("deleted");
  return resp.transactionId.toString();
}

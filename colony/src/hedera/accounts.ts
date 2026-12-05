import {
  AccountCreateTransaction, AccountDeleteTransaction, AccountId, Hbar,
  PrivateKey, TokenDissociateTransaction, TokenId, TransferTransaction,
} from "@hiero-ledger/sdk";
import { clientFor, mirror, submit, type Signer } from "./net.ts";

export type NewAccount = { id: string; evm: string; key: string };

/**
 * A new ECDSA account with an EVM alias (so it can also sign EIP-712 consents) and unlimited
 * automatic token associations (so swap outputs land without a separate associate call).
 */
export async function createAccount(payer: Signer, hbar: number, memo = ""): Promise<NewAccount> {
  const key = PrivateKey.generateECDSA();
  const c = clientFor(payer);
  const tx = await new AccountCreateTransaction()
    .setECDSAKeyWithAlias(key)
    .setInitialBalance(new Hbar(hbar))
    .setMaxAutomaticTokenAssociations(-1)
    .setAccountMemo(memo.slice(0, 100))
    .freezeWith(c);
  const { receipt } = await submit(tx, c);
  const id = receipt.accountId!.toString();
  return { id, evm: "0x" + key.publicKey.toEvmAddress(), key: key.toStringRaw() };
}

/**
 * Balances from the mirror node (a few seconds behind consensus; the SDK's balance query is
 * deprecated). Tokens are in their smallest unit.
 */
export async function balances(_payer: Signer | null, id: string): Promise<{ hbar: number; tokens: Record<string, number> }> {
  const a = await mirror<{ balance: { balance: number; tokens: { token_id: string; balance: number }[] } }>(`/accounts/${id}`);
  const tokens: Record<string, number> = {};
  for (const x of a.balance.tokens) tokens[x.token_id] = x.balance;
  return { hbar: a.balance.balance / 1e8, tokens };
}

/** HBAR transfer, `from` signs */
export async function sendHbar(from: Signer, to: string, hbar: number, memo = ""): Promise<string> {
  const c = clientFor(from);
  const tiny = Math.round(hbar * 1e8);
  const tx = new TransferTransaction().addHbarTransfer(from.id, Hbar.fromTinybars(-tiny)).addHbarTransfer(to, Hbar.fromTinybars(tiny)).setTransactionMemo(memo.slice(0, 100)).freezeWith(c);
  return (await submit(tx, c)).id;
}

/** token transfer in the token's smallest unit, `from` signs */
export async function sendToken(from: Signer, token: string, to: string, amount: number): Promise<string> {
  const c = clientFor(from);
  const tx = new TransferTransaction().addTokenTransfer(TokenId.fromString(token), from.id, -amount).addTokenTransfer(TokenId.fromString(token), to, amount).freezeWith(c);
  return (await submit(tx, c)).id;
}

/**
 * Apoptosis: send every token home, dissociate, then delete the account so its remaining HBAR goes
 * to `home`. Hedera refuses to delete an account that still holds tokens.
 */
export async function deleteAccount(agent: Signer, home: string, steps: string[] = [], feePayer?: Signer): Promise<string> {
  // with a fee payer (the treasury), the agent only signs: it may have no HBAR left for fees
  const payer = feePayer ?? agent;
  const c = clientFor(payer);
  const sign = async <T extends { sign: (k: any) => Promise<T> }>(tx: T): Promise<T> => (feePayer ? tx.sign(agent.key) : tx);
  const t = await mirror<{ tokens: { token_id: string; balance: number }[] }>(`/accounts/${agent.id}/tokens?limit=50`);
  const held = t.tokens.filter((x) => x.balance > 0);
  for (const x of held) {
    try {
      const t = new TransferTransaction().addTokenTransfer(TokenId.fromString(x.token_id), agent.id, -x.balance).addTokenTransfer(TokenId.fromString(x.token_id), home, x.balance).freezeWith(c);
      await submit(await sign(t as any), c);
      steps.push(`sent ${x.token_id} home`);
    } catch (e) {
      steps.push(`could not send ${x.token_id}: ${(e as Error).message}`);
    }
  }
  if (t.tokens.length) {
    try {
      const d = await new TokenDissociateTransaction().setAccountId(agent.id).setTokenIds(t.tokens.map((x) => TokenId.fromString(x.token_id))).freezeWith(c).sign(agent.key);
      await submit(d, c);
      steps.push("dissociated tokens");
    } catch (e) {
      steps.push(`dissociate: ${(e as Error).message}`);
    }
  }
  const del = await new AccountDeleteTransaction().setAccountId(AccountId.fromString(agent.id)).setTransferAccountId(AccountId.fromString(home)).freezeWith(c).sign(agent.key);
  const { id } = await submit(del, c);
  steps.push("deleted");
  return id;
}

import { AccountId, Client, PrivateKey, TransactionReceiptQuery, type Transaction, type TransactionReceipt } from "@hiero-ledger/sdk";
import { cfg, MIRROR } from "../config.ts";
import { getJson, retry } from "../retry.ts";

/** a raw-hex ECDSA key (64 hex characters, optional 0x) or a DER-encoded key */
export function parseKey(s: string): PrivateKey {
  const k = s.trim().replace(/^0x/, "");
  if (/^[0-9a-fA-F]{64}$/.test(k)) return PrivateKey.fromStringECDSA(k);
  return PrivateKey.fromStringDer(k);
}

/** an account we can sign for */
export type Signer = { id: string; key: PrivateKey };

const clients = new Map<string, Client>();

/** one SDK client per paying account */
export function clientFor(s: Signer): Client {
  let c = clients.get(s.id);
  if (!c) {
    c = (cfg.NETWORK === "mainnet" ? Client.forMainnet() : Client.forTestnet()).setOperator(AccountId.fromString(s.id), s.key);
    c.setMaxAttempts(6);
    clients.set(s.id, c);
  }
  return c;
}

export function operator(): Signer {
  if (!cfg.OPERATOR_ID || !cfg.OPERATOR_KEY) throw new Error("OPERATOR_ID and OPERATOR_KEY must be set in colony/.env");
  return { id: cfg.OPERATOR_ID, key: parseKey(cfg.OPERATOR_KEY) };
}

/** the long-zero EVM address of a 0.0.N entity */
export function longZero(id: string): string {
  return "0x" + BigInt(id.split(".")[2]).toString(16).padStart(40, "0");
}

export function mirror<T = any>(p: string): Promise<T> {
  return getJson<T>(`${MIRROR}/api/v1${p}`);
}

export function closeClients() {
  for (const c of clients.values()) c.close();
  clients.clear();
}

/**
 * Submit a frozen (and signed) transaction. Retries resubmit the SAME transaction id, so a retry
 * after an attempt that actually landed is rejected as a duplicate instead of paying twice; a
 * duplicate is then treated as landed and its receipt fetched.
 */
export async function submit(tx: Transaction, c: Client): Promise<{ id: string; receipt: TransactionReceipt }> {
  try {
    const resp = await retry(() => tx.execute(c));
    return { id: resp.transactionId.toString(), receipt: await resp.getReceipt(c) };
  } catch (e) {
    if (/DUPLICATE_TRANSACTION/.test(String((e as any)?.status ?? (e as Error).message)) && tx.transactionId) {
      const receipt = await new TransactionReceiptQuery().setTransactionId(tx.transactionId).execute(c);
      return { id: tx.transactionId.toString(), receipt };
    }
    throw e;
  }
}

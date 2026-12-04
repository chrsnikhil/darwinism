import { AccountId, Client, PrivateKey } from "@hiero-ledger/sdk";
import { cfg, MIRROR } from "../config.ts";
import { getJson } from "../retry.ts";

/** a DER or raw-hex ECDSA key */
export function parseKey(s: string): PrivateKey {
  const k = s.trim();
  try {
    return PrivateKey.fromStringDer(k);
  } catch {
    return PrivateKey.fromStringECDSA(k);
  }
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

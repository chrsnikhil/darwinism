import crypto from "node:crypto";

/**
 * News Reader's read is the product it sells, so on the public log it goes sealed: AES-256-GCM
 * under SIGNAL_KEY (shared only with the web deploy that sells it), with the SHA-256 of the
 * plaintext so a buyer can check what they paid for. When the next read comes, the previous one is
 * published in the clear (`revealed`), so anyone can audit every read a few minutes later.
 * `web/api/signal.js` opens it the same way.
 */
export type Sealed = { iv: string; data: string; tag: string };

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export function seal(plain: string, keyHex: string): Sealed {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { iv: iv.toString("base64"), data: data.toString("base64"), tag: c.getAuthTag().toString("base64") };
}

export function open(s: Sealed, keyHex: string): string {
  const d = crypto.createDecipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), Buffer.from(s.iv, "base64"));
  d.setAuthTag(Buffer.from(s.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(s.data, "base64")), d.final()]).toString("utf8");
}

/** a usable key: 32 bytes as 64 hex characters */
export const isKey = (k?: string): k is string => !!k && /^[0-9a-fA-F]{64}$/.test(k);

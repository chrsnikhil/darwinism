import { PrivateKey, TopicCreateTransaction, TopicId, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { clientFor, mirror, submit, type Signer } from "./net.ts";
import { retry } from "../retry.ts";

export async function createTopic(payer: Signer, memo: string, submitKey?: PrivateKey): Promise<string> {
  const c = clientFor(payer);
  const t = new TopicCreateTransaction().setTopicMemo(memo.slice(0, 100));
  if (submitKey) t.setSubmitKey(submitKey.publicKey);
  const r = await retry(async () => (await t.execute(c)).getReceipt(c));
  return r.topicId!.toString();
}

/** one JSON message; returns its sequence number. Large messages are chunked by the SDK. */
export async function publish(payer: Signer, topicId: string, msg: object, submitKey?: PrivateKey): Promise<number> {
  const c = clientFor(payer);
  const body = JSON.stringify(msg);
  const tx = new TopicMessageSubmitTransaction().setTopicId(TopicId.fromString(topicId)).setMessage(body).setMaxChunks(20);
  if (body.length > 1000) {
    // chunked: the SDK sends one transaction per chunk itself
    if (submitKey) await tx.freezeWith(c).sign(submitKey);
    const resp = await tx.execute(c);
    return Number((await resp.getReceipt(c)).topicSequenceNumber);
  }
  tx.freezeWith(c);
  if (submitKey) await tx.sign(submitKey);
  const { receipt } = await submit(tx, c);
  return Number(receipt.topicSequenceNumber);
}

export type TopicMessage = { seq: number; at: string; body: any };

/** messages after `sinceSeq`, oldest first, from the mirror node (chunked messages reassembled) */
export async function readTopic(topicId: string, sinceSeq = 0, limit = 100): Promise<TopicMessage[]> {
  const out: TopicMessage[] = [];
  const parts = new Map<string, string[]>();
  let next: string | null = `/topics/${topicId}/messages?sequencenumber=gte:${sinceSeq + 1}&limit=${limit}&order=asc`;
  while (next && out.length < limit) {
    const page: any = await mirror(next.replace(/^\/api\/v1/, ""));
    for (const m of page.messages) {
      const text = Buffer.from(m.message, "base64").toString();
      if (m.chunk_info && m.chunk_info.total > 1) {
        const id = m.chunk_info.initial_transaction_id?.transaction_valid_start ?? String(m.sequence_number);
        const arr = parts.get(id) ?? [];
        arr[m.chunk_info.number - 1] = text;
        parts.set(id, arr);
        if (arr.filter(Boolean).length < m.chunk_info.total) continue;
        out.push(parse(m, arr.join("")));
        parts.delete(id);
      } else {
        out.push(parse(m, text));
      }
    }
    next = page.links?.next ?? null;
  }
  return out;
}

function parse(m: any, text: string): TopicMessage {
  let body: any;
  try { body = JSON.parse(text); } catch { body = { text }; }
  return { seq: m.sequence_number, at: m.consensus_timestamp, body };
}

/** the newest `n` messages, oldest first (single page; chunked messages are skipped) */
export async function readLatest(topicId: string, n = 200): Promise<TopicMessage[]> {
  const page: any = await mirror(`/topics/${topicId}/messages?order=desc&limit=${Math.min(100, n)}`);
  const out: TopicMessage[] = [];
  for (const m of page.messages) {
    if (m.chunk_info && m.chunk_info.total > 1) continue;
    out.push(parse(m, Buffer.from(m.message, "base64").toString()));
  }
  return out.reverse();
}

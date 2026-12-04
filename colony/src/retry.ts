/** An error that carries an HTTP status (or a Hedera status string) so `retry` can decide. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const RETRYABLE = (e: unknown) => {
  if (e instanceof HttpError) return e.status === 429 || e.status >= 500;
  const m = String((e as Error)?.message ?? e);
  return /timeout|timed out|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|BUSY|PLATFORM_TRANSACTION_NOT_CREATED|429/i.test(m);
};

/** Retry rate limits, 5xx and network hiccups with exponential backoff; everything else fails fast. */
export async function retry<T>(fn: () => Promise<T>, o: { tries?: number; baseMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<T> {
  const tries = o.tries ?? 4, base = o.baseMs ?? 500;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (!RETRYABLE(e) || i === tries - 1) throw e;
      await sleep(base * 2 ** i);
    }
  }
  throw last;
}

/** fetch JSON with a timeout; non-2xx becomes an HttpError */
export async function getJson<T = any>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  return retry(async () => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 20_000) });
    if (!res.ok) throw new HttpError(res.status, `${res.status} ${url}`);
    return (await res.json()) as T;
  });
}

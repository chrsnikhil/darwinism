export type Headline = { title: string; source: string; at: number };

const FEEDS = [
  { source: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { source: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { source: "Decrypt", url: "https://decrypt.co/feed" },
];

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&#8217;|&#x2019;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/<[^>]+>/g, "").trim();

/** Recent crypto headlines from public RSS feeds, Hedera/HBAR stories first. */
export async function fetchHeadlines(maxAgeHours = 24): Promise<Headline[]> {
  const out: Headline[] = [];
  await Promise.all(FEEDS.map(async (f) => {
    try {
      const res = await fetch(f.url, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "agent-os-colony/0.1" } });
      if (!res.ok) return;
      const xml = await res.text();
      for (const item of xml.split(/<item[\s>]/).slice(1)) {
        const title = decode(item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
        const date = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1];
        const at = date ? Date.parse(date) : NaN;
        if (title && Number.isFinite(at)) out.push({ title, source: f.source, at });
      }
    } catch {
      /* a feed being down is normal */
    }
  }));
  const cutoff = Date.now() - maxAgeHours * 3600_000;
  const hedera = (h: Headline) => /hedera|hbar|hashgraph/i.test(h.title);
  return out
    .filter((h) => h.at >= cutoff)
    .sort((a, b) => Number(hedera(b)) - Number(hedera(a)) || b.at - a.at)
    .slice(0, 15);
}

import { z } from "zod";

type BudgetOptions = { url: string; serviceKey: string; now?: Date; fetcher?: typeof fetch };
export async function reserveDailyLegalResearch(options: BudgetOptions): Promise<{ id: string } | null> {
  const day = (options.now ?? new Date()).toISOString().slice(0, 10);
  try {
    const url = new URL(options.url);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    const headers = new Headers({ apikey: options.serviceKey, "Content-Type": "application/json", Prefer: "return=representation" });
    if (!options.serviceKey.startsWith("sb_secret_")) headers.set("Authorization", "Bearer " + options.serviceKey);
    const response = await (options.fetcher ?? fetch)(url.origin + "/rest/v1/firecrawl_legal_daily_reservations", {
      method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ day }),
    });
    if (response.status !== 201) return null;
    const rows: unknown = await response.json();
    if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.day !== day) return null;
    return { id: "legal-research:" + day };
  } catch { return null; }
}

const searchResponse = z.object({
  success: z.literal(true),
  data: z.object({ web: z.array(z.object({
    url: z.string().max(2048), title: z.string().optional(), description: z.string().optional(),
  })).max(100) }),
});
export async function searchOfficialDiscovery(query: string, key: string, fetcher: typeof fetch = fetch) {
  if (!key.trim() || !query.trim() || query.length > 500) throw new Error("FIRECRAWL_INVALID_INPUT");
  try {
    const response = await fetcher("https://api.firecrawl.dev/v2/search", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ query, limit: 3, safe: true, sources: [{ type: "web" }], timeout: 12000 }),
    });
    if (!response.ok || !response.body) throw new Error();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0, text = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 131072) { await reader.cancel(); throw new Error(); }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    const parsed = searchResponse.parse(JSON.parse(text));
    return {
      retrievedAt: new Date().toISOString(),
      sources: parsed.data.web.slice(0, 3).map(item => ({
        url: item.url, title: (item.title ?? "").slice(0, 300), excerpt: (item.description ?? "").slice(0, 1000),
      })),
    };
  } catch { throw new Error("FIRECRAWL_RESPONSE_UNVERIFIED"); }
}

import { searchPublicEvidence } from "../../tools/firecrawl/provider.mjs";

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

export async function searchOfficialDiscovery(query: string, key: string, fetcher: typeof fetch = fetch) {
  if (!key.trim() || !query.trim() || query.length > 500) throw new Error("FIRECRAWL_INVALID_INPUT");
  try {
    return await searchPublicEvidence({ publicQuery: query, approved: true, limit: 3 }, { enabled: true, apiKey: key }, fetcher);
  } catch { throw new Error("FIRECRAWL_RESPONSE_UNVERIFIED"); }
}

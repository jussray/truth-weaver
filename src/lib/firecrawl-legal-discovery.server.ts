import { z } from "zod";
import { resolveJurisdictionHint, sourceRegistryForUrl } from "./legal-navigator";

const requestSchema = z.object({
  jurisdiction: z.enum(["United States", "Pennsylvania", "Philadelphia", "United Kingdom", "Canada", "European Union", "Nigeria", "Thailand"]),
  topic: z.enum(["housing", "employment", "consumer protection", "civil procedure", "family law", "criminal procedure"]),
  consent: z.literal(true),
}).strict();

type Principal = { userId: string };
type SearchResult = { retrievedAt: string; sources: { url: string; title: string; excerpt: string }[] };
type Dependencies = {
  authenticate: () => Promise<Principal | null>;
  authorize: (principal: Principal) => Promise<boolean>;
  reserve: (principal: Principal, request: { provider: "firecrawl"; operation: "search"; maxResults: 3 }) => Promise<{ id: string } | null>;
  search: (publicQuery: string, apiKey: string) => Promise<SearchResult>;
};

/** Server-side discovery seam. Host must supply verified authentication,
 * authorization, atomic durable budget accounting and bounded provider adapter.
 * No raw legal questions, names, case facts or dates cross this boundary.
 */
export async function discoverOfficialLegalCandidates(
  raw: unknown,
  config: { enabled: boolean; apiKey?: string },
  deps: Dependencies,
) {
  if (!config.enabled || !config.apiKey?.trim()) throw new Error("FIRECRAWL_DISABLED");
  const input = requestSchema.parse(raw);
  const jurisdiction = resolveJurisdictionHint(input.jurisdiction);
  if (!jurisdiction.allowedDomains.length) throw new Error("JURISDICTION_UNKNOWN");
  const principal = await deps.authenticate();
  if (!principal?.userId?.trim()) throw new Error("AUTH_REQUIRED");
  if (await deps.authorize(principal) !== true) throw new Error("NOT_AUTHORIZED");
  const reservation = await deps.reserve(principal, { provider: "firecrawl", operation: "search", maxResults: 3 });
  if (!reservation?.id?.trim()) throw new Error("BUDGET_BLOCKED");

  const publicQuery = input.topic + " law (" + jurisdiction.allowedDomains.map(domain => "site:" + domain).join(" OR ") + ")";
  const result = await deps.search(publicQuery, config.apiKey);
  if (!Number.isFinite(Date.parse(result.retrievedAt)) || !Array.isArray(result.sources)) {
    throw new Error("INVALID_RESEARCH_RESPONSE");
  }
  const seen = new Set<string>();
  const sources = [];
  for (const candidate of result.sources.slice(0, 100)) {
    if (typeof candidate.url !== "string" || candidate.url.length > 2048) continue;
    let url: URL;
    try { url = new URL(candidate.url); } catch { continue; }
    if (url.protocol !== "https:" || url.username || url.password || url.port) continue;
    const registry = sourceRegistryForUrl(url.href);
    if (!registry || !jurisdiction.allowedDomains.includes(registry.domain)) continue;
    url.hash = "";
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    sources.push({
      url: url.href,
      title: typeof candidate.title === "string" ? candidate.title.slice(0, 300) : "",
      excerpt: typeof candidate.excerpt === "string" ? candidate.excerpt.slice(0, 1000) : "",
      retrievedAt: result.retrievedAt,
      jurisdiction: registry.jurisdiction,
      provider: "firecrawl" as const,
      verificationState: "UNKNOWN" as const,
      trust: "UNTRUSTED" as const,
    });
    if (sources.length === 3) break;
  }
  return { sources, reservationId: reservation.id, authorizing: false as const };
}

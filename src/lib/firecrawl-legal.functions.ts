import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isAllowedOwner } from "./owner-proof/contract";

/** Explicit owner-only pilot; disabled until its server credential and ledger exist. */
export const discoverOfficialLegalSources = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({
    jurisdiction: z.enum(["United States", "Pennsylvania", "Philadelphia", "United Kingdom", "Canada", "European Union", "Nigeria", "Thailand"]),
    topic: z.enum(["housing", "employment", "consumer protection", "civil procedure", "family law", "criminal procedure"]),
    consent: z.literal(true),
  }).strict())
  .handler(async ({ context, data }) => {
    if (!isAllowedOwner(context.userId, process.env["TRUTH_WEAVER_OWNER_USER_IDS"] ?? "")) {
      throw new Error("Project owner authorization required.");
    }
    const apiKey = process.env["FIRECRAWL_API_KEY"];
    const url = process.env["SUPABASE_URL"];
    const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
    if (process.env["TW_FIRECRAWL_ENABLED"] !== "true" || !apiKey || !url || !serviceKey) {
      throw new Error("Firecrawl legal discovery is disabled or not configured.");
    }
    const { discoverOfficialLegalCandidates } = await import("./firecrawl-legal-discovery.server");
    const { reserveDailyLegalResearch, searchOfficialDiscovery } = await import("./firecrawl-legal-runtime.server");
    return discoverOfficialLegalCandidates(data, { enabled: true, apiKey }, {
      authenticate: async () => ({ userId: context.userId }),
      authorize: async principal => isAllowedOwner(principal.userId, process.env["TRUTH_WEAVER_OWNER_USER_IDS"] ?? ""),
      reserve: async () => reserveDailyLegalResearch({ url, serviceKey }),
      search: searchOfficialDiscovery,
    });
  });

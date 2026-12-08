export type FirecrawlCandidate = {
  provider: "firecrawl";
  url: string;
  title: string;
  excerpt: string;
  retrievedAt: string;
  trust: "UNTRUSTED";
  verificationState: "UNKNOWN";
};
export function searchPublicEvidence(
  input: { publicQuery: string; approved: boolean; limit?: number },
  config: { enabled: boolean; apiKey: string },
  fetcher?: typeof fetch,
): Promise<{ provider: "firecrawl"; retrievedAt: string; authorizing: false; sources: FirecrawlCandidate[] }>;

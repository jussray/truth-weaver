import { describe, expect, it, vi } from "vitest";
import { discoverOfficialLegalCandidates } from "./firecrawl-legal-discovery.server";

const request = { jurisdiction: "Pennsylvania", topic: "housing", consent: true };
const config = { enabled: true, apiKey: "fixture-only" };
function deps() {
  return {
    authenticate: vi.fn(async () => ({ userId: "fixture-user" })),
    authorize: vi.fn(async () => true),
    reserve: vi.fn(async () => ({ id: "fixture-reservation" })),
    search: vi.fn(async (_query: string, _key: string) => ({
      retrievedAt: "2026-11-28T12:00:00.000Z",
      sources: [
        { url: "https://www.legis.state.pa.us/example", title: "Statute", excerpt: "Candidate" },
        { url: "https://legis.state.pa.us.example.com/fake", title: "Fake", excerpt: "" },
        { url: "https://justice.gov.ng/example", title: "Other jurisdiction", excerpt: "" },
        { url: "http://legis.state.pa.us/example", title: "Insecure", excerpt: "" },
      ],
    })),
  };
}
describe("official legal discovery", () => {
  it("sends only a catalog-derived public query and retains registered jurisdiction candidates", async () => {
    const d = deps();
    const result = await discoverOfficialLegalCandidates(request, config, d);
    expect(d.search).toHaveBeenCalledTimes(1);
    expect(d.search.mock.calls[0]?.[0]).toContain("site:legis.state.pa.us");
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]).toMatchObject({ verificationState: "UNKNOWN", trust: "UNTRUSTED" });
    expect(result.authorizing).toBe(false);
  });
  it("rejects private fields and arbitrary topics before any dependency call", async () => {
    const d = deps();
    for (const raw of [{ ...request, facts: "private" }, { ...request, topic: "private free text" }]) {
      await expect(discoverOfficialLegalCandidates(raw, config, d)).rejects.toThrow();
    }
    expect(d.authenticate).not.toHaveBeenCalled();
    expect(d.search).not.toHaveBeenCalled();
  });
  it("never searches without verified authorization and a durable budget reservation", async () => {
    const d = deps();
    d.authorize.mockResolvedValue(false);
    await expect(discoverOfficialLegalCandidates(request, config, d)).rejects.toThrow();
    expect(d.reserve).not.toHaveBeenCalled();
    d.authorize.mockResolvedValue(true);
    d.reserve.mockResolvedValue({ id: "" });
    await expect(discoverOfficialLegalCandidates(request, config, d)).rejects.toThrow();
    expect(d.search).not.toHaveBeenCalled();
  });
});

it("preserves official document IDs and rejects credential-bearing source queries", async () => {
  const d = deps();
  d.search.mockResolvedValue({
    retrievedAt: "2026-11-28T12:00:00.000Z",
    sources: [
      {url:"https://www.legis.state.pa.us/document?id=101",title:"First",excerpt:""},
      {url:"https://www.legis.state.pa.us/document?id=102",title:"Second",excerpt:""},
      {url:"https://www.legis.state.pa.us/document?token=fixture",title:"Unsafe",excerpt:""},
    ],
  });
  const result = await discoverOfficialLegalCandidates(request,config,d);
  expect(result.sources.map(source=>source.url)).toEqual([
    "https://www.legis.state.pa.us/document?id=101",
    "https://www.legis.state.pa.us/document?id=102",
  ]);
});

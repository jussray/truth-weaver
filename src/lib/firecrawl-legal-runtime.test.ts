import { describe, expect, it, vi } from "vitest";
import { reserveDailyLegalResearch, searchOfficialDiscovery } from "./firecrawl-legal-runtime.server";

describe("Firecrawl runtime adapters", () => {
  it("reserves a single global daily slot using an atomic insert and returns only the matching receipt", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({ day: "2026-11-28" });
      expect(init?.method).toBe("POST");
      return Response.json([{ day: body.day }], { status: 201 });
    });
    expect(await reserveDailyLegalResearch({ url: "https://example.org", serviceKey: "fixture", now: new Date("2026-11-28T12:00:00Z"), fetcher })).toEqual({ id: "legal-research:2026-11-28" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("fails closed on duplicate, failed or mismatched reservation", async () => {
    for (const response of [new Response(null, { status: 409 }), new Response(null, { status: 503 }), Response.json([{day:"2026-11-27"}], {status:201})]) {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
      expect(await reserveDailyLegalResearch({ url: "https://example.org", serviceKey: "fixture", now: new Date("2026-11-28T12:00:00Z"), fetcher })).toBeNull();
    }
  });
  it("calls only fixed Firecrawl search origin, with no scraping and bounded results", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      expect(url).toBe("https://api.firecrawl.dev/v2/search");
      expect(init?.redirect).toBe("error");
      expect(JSON.parse(String(init?.body))).toMatchObject({ limit: 3, safe: true, query: "housing law (site:example.org)" });
      return Response.json({success:true,data:{web:[{url:"https://example.org/law?id=12",title:"Law",description:"Candidate"}]}});
    });
    const result = await searchOfficialDiscovery("housing law (site:example.org)", "fixture", fetcher);
    expect(result.sources[0]?.url).toBe("https://example.org/law?id=12");
  });
});

it("rejects non-JSON provider responses before legal candidate discovery", async () => {
  const response = new Response(JSON.stringify({success:true,data:{web:[]}}),{headers:{"Content-Type":"text/html"}});
  await expect(searchOfficialDiscovery("housing law (site:example.org)","fixture",async()=>response))
    .rejects.toThrow("FIRECRAWL_RESPONSE_UNVERIFIED");
});

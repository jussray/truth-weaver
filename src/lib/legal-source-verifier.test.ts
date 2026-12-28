import { describe, expect, it, vi } from "vitest";
import { retrieveLegalSourceText, hasUsablePrimaryText, composeUnverifiedResearchFields } from "./legal-source-verifier";

const url = "https://uscode.house.gov/example";
const domain = "uscode.house.gov";
const allowed = [domain];
const seen = new Date("2026-12-28T12:00:00Z");
const retrieve = (fetcher: typeof fetch) => retrieveLegalSourceText(url, domain, allowed, fetcher, () => seen);
const fixture = (body: BodyInit | null, type="text/html")=>new Response(body,{status:200,headers:{"content-type":type}});

describe("bounded legal retrieval", () => {
  it("records only a usable completed text response and forbids redirects", async()=>{
    const fetcher=vi.fn(async()=>fixture("<p>1 U.S.C. § 1</p>"));
    const r=await retrieve(fetcher);
    expect(fetcher).toHaveBeenCalledWith(url,expect.objectContaining({method:"GET",redirect:"error"}));
    expect(r).toMatchObject({retrieved:true,retrievedAt:seen.toISOString(),bodyText:"1 u.s.c. § 1"});
  });
  it("keeps oversized, aborted, blank and unsupported body responses unverified",async()=>{
    for(const response of [
      fixture("x".repeat(1_000_001)), fixture("    "),fixture("pdf","application/pdf"),
      new Response(new Uint8Array([49]),{status:200}),
      fixture(new ReadableStream({pull(controller){controller.error(new Error("stream aborted"));}})),
    ]){
      const r=await retrieve(async()=>response);
      expect(r).toMatchObject({retrieved:false,retrievedAt:null,bodyText:""});
    }
  });
  it("does not call fetch for disallowed jurisdiction host or credentials",async()=>{
    const fetcher=vi.fn();
    expect((await retrieveLegalSourceText("https://evil.test",domain,allowed,fetcher,()=>seen)).retrieved).toBe(false);
    expect((await retrieveLegalSourceText(url,domain,["legis.state.pa.us"],fetcher,()=>seen)).retrieved).toBe(false);
    expect((await retrieveLegalSourceText("https://user:pass@uscode.house.gov/example",domain,allowed,fetcher,()=>seen)).retrieved).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("does not promote failed body or discovery-only sources into usable primary text",()=>{
    expect(hasUsablePrimaryText([{retrieved:false,bodyText:"raw",sourceRole:"primary",sourceType:"statute_code",isOfficial:true}])).toBe(false);
    expect(hasUsablePrimaryText([{retrieved:true,bodyText:"",sourceRole:"primary",sourceType:"statute_code",isOfficial:true}])).toBe(false);
    expect(hasUsablePrimaryText([{retrieved:true,bodyText:"valid",sourceRole:"discovery",sourceType:"statute_code",isOfficial:true}])).toBe(false);
    expect(hasUsablePrimaryText([{retrieved:true,bodyText:"valid",sourceRole:"primary",sourceType:"statute_code",isOfficial:true}])).toBe(true);
  });
});
describe("response composition",()=>{
  const source={url,title:"model generated title",sourceType:"statute_code",sourceRole:"primary",issuingBody:"Official registry",jurisdiction:"United States (Federal)",isOfficial:true,retrieved:true,currentText:true,bodyText:"1 U.S.C. § 1",retrievedAt:seen.toISOString(),retrievalStatus:"retrieved",authorityClass:"PRIMARY LAW" as const};
  const model={proposition:"You automatically win",explanation:"Guaranteed relief",citation:"1 U.S.C. § 1",authorityType:"invented",issuingBody:"invented",sourceUrls:[url],effectiveDate:"2099-01-01",currentnessNote:"verified always",contraryAuthority:null};
  const jurisdiction={status:"RESOLVED" as const,layers:["United States (Federal)"],missing:[]};
  const parsed={jurisdictionSummary:"guaranteed result",issues:["deadline tomorrow"],findings:[model],missingFacts:["false facts"],procedureAndDeadlines:["file tomorrow"],options:["guaranteed damages"],nextResearch:["invented legal authority"]};
  it("fails closed when no primary text was retrieved",()=>{
    expect(composeUnverifiedResearchFields({parsed,checked:[{...source,retrieved:false,bodyText:""}],jurisdiction,historical:false})).toBeNull();
  });
  it("never echoes model propositions, invented dates, procedure or legal guarantees even when a citation matched",()=>{
    const r=composeUnverifiedResearchFields({parsed,checked:[source],jurisdiction,historical:false});
    expect(r).not.toBeNull();
    const f=r?.findings[0];
    if (!f) throw new Error("Expected one supported finding");
    expect(f.citationVerified).toBe(true);expect(f.truthState).toBe("SUPPORTED");
    expect(f.citation).toBe(model.citation);expect(f.issuingBody).toBe(source.issuingBody);
    expect(f.effectiveDate).toBeNull();expect(f.currentnessNote).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/guaranteed|automatically win|2099|deadline tomorrow|file tomorrow|false facts|invented legal authority/i);
  });
  it("withholds unsupported citation identifiers and retains date/contrary hold",()=>{
    const r=composeUnverifiedResearchFields({parsed:{...parsed,findings:[{...model,citation:"99 U.S.C. § 99",contraryAuthority:"not yet checked"}]},checked:[source],jurisdiction,historical:true});
    expect(r!.findings[0]).toMatchObject({citation:null,citationVerified:false,truthState:"UNVERIFIED LAW",effectiveDate:null});
  });
});

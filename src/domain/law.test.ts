import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { assessNavigatorSourceEvidence, hasConflictingJurisdictionHints, citationInRetrievedText, datedLawVersionRequired, registeredLegalSourceUrl, classifyAuthority, evaluateVerifiedLaw, isPrimaryLaw, resolveTruthState } from "./law";

const statute = {
  id: "s1",
  source_type: "statute_code",
  source_role: "primary",
  is_official: true,
  is_authentic: true,
  jurisdiction_id: "j1",
};

const treatise = {
  id: "b1",
  source_type: "treatise",
  source_role: "secondary",
  is_official: false,
};

const guide = {
  id: "g1",
  source_type: "research_guide",
  source_role: "discovery",
  is_official: true,
};

const independentPrimaryEvidence = [{ sourceId: "s1", jurisdictionId: "j1", citation: "1 U.S.C. § 1", currentnessCheckedAt: "2026-09-01T00:00:00Z", asOfDate: "2026-09-01" }];

const complete = {
  jurisdictionId: "j1",
  sources: [statute],
  citation: "1 U.S.C. § 1",
  officialStatusKnown: true,
  currentnessCheckedAt: "2026-09-01T00:00:00Z",
  asOfDate: "2026-09-01",
};

describe("authority classification", () => {
  it("treats a primary-role primary-class source as primary law", () => {
    expect(isPrimaryLaw(statute)).toBe(true);
    expect(classifyAuthority(statute)).toBe("PRIMARY LAW");
  });

  it("never treats a book or treatise as primary law", () => {
    expect(isPrimaryLaw(treatise)).toBe(false);
    expect(classifyAuthority(treatise)).toBe("SECONDARY");
  });

  it("classifies research guides as discovery only", () => {
    expect(classifyAuthority(guide)).toBe("DISCOVERY");
  });

  it("rejects a secondary class even when the role claims primary", () => {
    expect(isPrimaryLaw({ source_type: "law_review", source_role: "primary" })).toBe(false);
  });
});

describe("VERIFIED LAW guard", () => {

  it("does not promote a mismatched or unknown source jurisdiction", () => {
    for (const jurisdiction_id of ["foreign", null]) {
      expect(evaluateVerifiedLaw({ ...complete, independentPrimaryEvidence, sources: [{ ...statute, jurisdiction_id }] }).allowed).toBe(false);
    }
  });

  it("records unresolved contrary authority instead of blessing the original law claim", () => {
    expect(evaluateVerifiedLaw({ ...complete, independentPrimaryEvidence, contrarySources: [statute] }).allowed).toBe(false);
  });

  it("does not promote manual checkbox assertions without independent source evidence", () => {
    expect(evaluateVerifiedLaw({ ...complete }).allowed).toBe(false);
  });

  it("rejects invalid and future currentness timestamps", () => {
    for (const currentnessCheckedAt of ["not-a-date", "2099-01-01T00:00:00Z"]) {
      expect(evaluateVerifiedLaw({ ...complete, independentPrimaryEvidence, currentnessCheckedAt, now: new Date("2026-12-28T12:00:00Z") }).allowed).toBe(false);
    }
  });
  it("allows VERIFIED LAW when every condition is met", () => {
    const result = evaluateVerifiedLaw({ ...complete, independentPrimaryEvidence });
    expect(result.allowed).toBe(true);
    expect(result.resolvedState).toBe("VERIFIED LAW");
    expect(result.blockers).toEqual([]);
  });

  it("fails closed to JURISDICTION UNKNOWN when jurisdiction is unresolved", () => {
    const result = evaluateVerifiedLaw({ ...complete, jurisdictionId: null });
    expect(result.allowed).toBe(false);
    expect(result.resolvedState).toBe("JURISDICTION UNKNOWN");
  });

  it("never promotes a secondary source alone to VERIFIED LAW", () => {
    const result = evaluateVerifiedLaw({ ...complete, sources: [treatise] });
    expect(result.allowed).toBe(false);
    expect(result.resolvedState).toBe("SUPPORTED");
    expect(result.blockers).toContain("No qualifying primary-law source is attached.");
  });

  it("blocks when no source at all is attached", () => {
    const result = evaluateVerifiedLaw({ ...complete, sources: [] });
    expect(result.resolvedState).toBe("UNVERIFIED LAW");
  });

  it("blocks when the citation is missing", () => {
    const result = evaluateVerifiedLaw({ ...complete, citation: "  " });
    expect(result.allowed).toBe(false);
    expect(result.blockers).toContain("No citation or official identifier recorded.");
  });

  it("blocks when official / authentic status is unknown", () => {
    const result = evaluateVerifiedLaw({ ...complete, officialStatusKnown: false });
    expect(result.allowed).toBe(false);
    expect(result.resolvedState).toBe("UNVERIFIED LAW");
  });

  it("blocks when the attached primary-law source is known to be unofficial and unauthentic", () => {
    const result = evaluateVerifiedLaw({
      ...complete,
      sources: [
        {
          ...statute,
          is_official: false,
          is_authentic: false,
        },
      ],
      officialStatusKnown: true,
    });
    expect(result.allowed).toBe(false);
    expect(result.resolvedState).toBe("UNVERIFIED LAW");
    expect(result.blockers).toContain(
      "No attached primary-law source is confirmed official or authentic.",
    );
  });

  it("blocks when currentness has not been checked", () => {
    const result = evaluateVerifiedLaw({ ...complete, currentnessCheckedAt: null });
    expect(result.allowed).toBe(false);
    expect(result.blockers).toContain("Currentness / as-of status has not been checked.");
  });
});

describe("resolveTruthState", () => {
  it("passes non-VERIFIED states through untouched", () => {
    const result = resolveTruthState("ALLEGED FACT", { jurisdictionId: null, sources: [] });
    expect(result.allowed).toBe(true);
    expect(result.resolvedState).toBe("ALLEGED FACT");
  });

  it("downgrades an unearned VERIFIED LAW request", () => {
    const result = resolveTruthState("VERIFIED LAW", { jurisdictionId: "j1", sources: [treatise] });
    expect(result.allowed).toBe(false);
    expect(result.resolvedState).not.toBe("VERIFIED LAW");
  });
});

describe("legal navigator independent evidence boundary", () => {
  const source = {
    sourceType: "statute_code", sourceRole: "primary", isOfficial: true,
    jurisdiction: "Pennsylvania", retrieved: true, currentText: true,
    bodyText: "Current source page 1 U.S.C. § 1 — example fixture text",
  };
  const input = { sources: [source], jurisdictionLayers: ["Pennsylvania"], citation: "1 U.S.C. § 1", datedVersionRequired: false, contraryAuthority: null };
  it("wires the jurisdiction and evidence guard into the real navigator rather than a parallel mock", () => {
    const server = readFileSync(new URL("../lib/legal-navigator.server.ts", import.meta.url), "utf8");
    const client = readFileSync(new URL("../lib/legal-navigator.ts", import.meta.url), "utf8");
    const verifier = readFileSync(new URL("../lib/legal-source-verifier.ts", import.meta.url), "utf8");
    expect(verifier).toContain('redirect: "error"');
    expect(server).toContain("checkSource(source.url, source.title, jurisdiction.allowedDomains)");
    expect(verifier).toContain("readBoundedLegalSourceText(response)");
    expect(server).toContain("await retrieveLegalSourceText(url, registry.domain, allowedDomains)");
    expect(verifier).toContain("assessNavigatorSourceEvidence({");
    expect(server).toContain("composeUnverifiedResearchFields({ parsed, checked, jurisdiction, historical })");
    expect(server).toContain('return failClosed(input, "LIVE_RETRIEVAL_UNAVAILABLE"');
    expect(server).toContain('researchStatus: "PARTIAL"');
    expect(server).not.toContain('("VERIFIED_SOURCES" as const)');
    expect(client).toContain("datedLawVersionRequired(input.eventDate, input.asOfDate, now)");
    expect(client).toContain("hasConflictingJurisdictionHints(place)");
  });
  it("fails closed for conflicting named governing systems", () => {
    expect(hasConflictingJurisdictionHints("Philadelphia, Canada")).toBe(true);
    expect(hasConflictingJurisdictionHints("United Kingdom and European Union")).toBe(true);
    expect(hasConflictingJurisdictionHints("Philadelphia, Pennsylvania, United States")).toBe(false);
  });
  it("allows exact HTTPS registered hosts only", () => {
    expect(registeredLegalSourceUrl("https://www.legis.state.pa.us/text", "legis.state.pa.us")).toBe(true);
    for (const url of ["http://legis.state.pa.us/text", "https://user:pass@legis.state.pa.us/text", "https://legis.state.pa.us:8443/text", "https://evil.legis.state.pa.us/text", "https://legis.state.pa.us.evil.test/text"]) {
      expect(registeredLegalSourceUrl(url, "legis.state.pa.us")).toBe(false);
    }
  });
  it("requires a separate dated version even for yesterday, an as-of-only request, invalid or future date", () => {
    const now = new Date("2026-12-28T12:00:00Z");
    expect(datedLawVersionRequired("", "", now)).toBe(false);
    expect(datedLawVersionRequired("2026-12-28", "2026-12-28", now)).toBe(false);
    for (const [event, asOf] of [["2026-12-27",""],["","2020-01-01"],["","2026-12-29"],["","2026-02-30"],["bad",""],["2026-12-28","2026-12-01"]] as const) {
      expect(datedLawVersionRequired(event, asOf, now)).toBe(true);
    }
  });
  it("requires a contiguous complete citation and whole-token match", () => {
    expect(citationInRetrievedText("1 U.S.C. § 1", source.bodyText)).toBe(true);
    expect(citationInRetrievedText("12 U.S.C. § 5", "12 examples of U.S.C. text, page 5")).toBe(false);
    expect(citationInRetrievedText("1 U.S.C. § 1", "11 U.S.C. § 10")).toBe(false);
  });
  it("rejects citations from foreign, failed, or discovery-only sources", () => {
    for (const variant of [{ jurisdiction: "Canada" }, { retrieved: false }, { isOfficial: false }, { sourceRole: "discovery" }]) {
      expect(assessNavigatorSourceEvidence({ ...input, sources: [{ ...source, ...variant }] }).citationVerified).toBe(false);
    }
  });
  it("does not combine a different source's citation and current-text status", () => {
    const result = assessNavigatorSourceEvidence({ ...input, sources: [{ ...source, currentText: false }, { ...source, bodyText: "Different document" }] });
    expect(result.truthState).toBe("SUPPORTED");
    expect(result.blockers.join(" ")).toContain("not a registered current-text source");
  });
  it("supports retrieved citation without certifying the model's legal conclusion", () => {
    const result = assessNavigatorSourceEvidence(input);
    expect(result.citationVerified).toBe(true);
    expect(result.truthState).toBe("SUPPORTED");
    expect(result.blockers.join(" ")).toContain("does not independently establish");
  });
  it("keeps dated and contrary-authority findings unresolved", () => {
    expect(assessNavigatorSourceEvidence({ ...input, datedVersionRequired: true }).truthState).toBe("STALE");
    expect(assessNavigatorSourceEvidence({ ...input, contraryAuthority: "Potential superseding rule; unverified" }).truthState).toBe("UNVERIFIED LAW");
  });
});

import { describe, expect, it } from "vitest";
import type { NoticeAnalyzerResult } from "../notice-analyzer";
import type { DeepDiveAnalysisResult } from "./deep-dive-report";
import {
  buildConsolidatedPremiumReport,
  buildNoticePremiumRoundReport,
  buildPremiumProvenanceTrail,
  PREMIUM_CONSOLIDATED_HEADER,
  PREMIUM_REPORT_HEADER,
  type PremiumProvenanceEntry,
} from "./premium-report";

const result: NoticeAnalyzerResult = {
  criticalDeadlines: [{
    date: "2026-12-20",
    label: "Response deadline",
    urgency: "soon",
    evidence: "You must respond within 20 days.",
    needsVerification: true,
  }],
  obligations: [{
    action: "Pay the amount claimed in the notice",
    claimedBy: "Example issuer",
    evidence: "The notice claims a balance is due.",
    needsVerification: true,
  }],
  questionsForCounsel: ["Is the claimed deadline enforceable?"],
  uncertainties: ["The notice does not state a case number."],
  plainWordsExplanation: "A company says you owe money and must answer by a date.",
  nextSteps: [
    { action: "Check the date on the official court site.", timing: "Before the stated response date", needsVerification: true },
    { action: "Ask counsel about the claim.", timing: null, needsVerification: true },
  ],
  authority: {
    status: "NON-AUTHORIZING",
    statement: "GOVERNING LAW IS THE AUTHORITY",
    disclaimer: "This AI output is a research aid, not legal advice.",
  },
  generatedAt: "2026-12-02T14:00:00.000Z",
  model: "fixture-model",
};

const input = {
  documentTitle: "Fixture notice",
  documentType: "Notice",
  issuer: "Example issuer",
  receivedDate: "2026-12-01",
  jurisdictionType: "state" as const,
  jurisdictionDetail: "Pennsylvania",
};

const provenance: PremiumProvenanceEntry[] = [
  {
    seq: 2, round: 1, kind: "round_output",
    documentTitle: null, documentType: null, issuer: null, contextNote: null,
    textChars: null, generatedAt: "2026-12-02T14:00:00.000Z", reportVersion: 1,
    createdAt: "2026-12-02T14:00:05.000Z",
  },
  {
    seq: 1, round: 1, kind: "round_input",
    documentTitle: "Fixture notice", documentType: "Notice", issuer: "Example issuer",
    contextNote: null, textChars: 240,
    generatedAt: null, reportVersion: null,
    createdAt: "2026-12-02T14:00:00.000Z",
  },
  {
    seq: 3, round: 2, kind: "round_input",
    documentTitle: "Response letter", documentType: "Letter", issuer: "Example issuer",
    contextNote: "The issuer replied with a new date.", textChars: 180,
    generatedAt: null, reportVersion: null,
    createdAt: "2026-12-02T15:00:00.000Z",
  },
];

describe("Premium round report", () => {
  it("carries the header, round marker, input provenance and multi-round bound", () => {
    const report = buildNoticePremiumRoundReport(result, input, { round: 1, contextNote: null, textChars: 240 });
    expect(report.filename).toBe("truth-weaver-notice-premium-round-1.txt");
    expect(report.mimeType).toBe("text/plain;charset=utf-8");
    expect(report.content.startsWith(PREMIUM_REPORT_HEADER + "\n")).toBe(true);
    expect(report.content).toContain("NON-AUTHORIZING");
    expect(report.content).toContain("ROUND 1 OF UP TO 3");
    expect(report.content).toContain("ROUND INPUTS (WHAT THIS ROUND WAS RUN OVER)");
    expect(report.content).toContain("Document: Fixture notice");
    expect(report.content).toContain("Text supplied: 240 characters");
    expect(report.content).toContain("Context note: Initial round — the original paper for this purchase.");
    expect(report.content).toContain("Legally controlling deadline: NOT VERIFIED.");
    expect(report.content).toContain("up to 3 analysis rounds on this matter");
    expect(report.content).toContain("This AI output is a research aid, not legal advice.");
  });

  it("records the buyer's context note on later rounds", () => {
    const report = buildNoticePremiumRoundReport(result, input, {
      round: 2, contextNote: "The issuer replied with a new date.", textChars: 180,
    });
    expect(report.content).toContain("ROUND 2 OF UP TO 3");
    expect(report.content).toContain("Context note: The issuer replied with a new date.");
  });

  it("renders the plain-words and next-steps sections from the stored analysis", () => {
    const report = buildNoticePremiumRoundReport(result, input, { round: 1, contextNote: null, textChars: 240 });
    expect(report.content).toContain("IN PLAIN WORDS");
    expect(report.content).toContain("A company says you owe money and must answer by a date.");
    expect(report.content).toContain("YOUR NEXT STEPS (FROM THE ANALYSIS — VERIFY BEFORE ACTING)");
    expect(report.content).toContain("1. Check the date on the official court site. (timing stated in the analysis: Before the stated response date — not verified)");
    expect(report.content).toContain("2. Ask counsel about the claim.");
  });

  it("omits those sections tolerantly when a stored analysis predates them", () => {
    const legacy: DeepDiveAnalysisResult = { ...result, plainWordsExplanation: null, nextSteps: null };
    const report = buildNoticePremiumRoundReport(legacy, input, { round: 1, contextNote: null, textChars: 240 });
    expect(report.content).not.toContain("IN PLAIN WORDS");
    expect(report.content).not.toContain("YOUR NEXT STEPS");
  });
});

describe("Premium provenance trail", () => {
  it("renders entries in append order regardless of read order", () => {
    const trail = buildPremiumProvenanceTrail(provenance);
    const inputAt = trail.indexOf("1. ROUND 1 INPUT");
    const outputAt = trail.indexOf("2. ROUND 1 OUTPUT");
    const secondInputAt = trail.indexOf("3. ROUND 2 INPUT");
    expect(inputAt).toBeGreaterThan(-1);
    expect(outputAt).toBeGreaterThan(inputAt);
    expect(secondInputAt).toBeGreaterThan(outputAt);
    expect(trail).toContain("Text supplied: 240 characters");
    expect(trail).toContain("Analysis generated: 2026-12-02T14:00:00.000Z");
    expect(trail).toContain("Stored as report version: 1");
    expect(trail).toContain("Context note: The issuer replied with a new date.");
  });

  it("marks a round whose generation never completed instead of dropping it", () => {
    const trail = buildPremiumProvenanceTrail(provenance);
    expect(trail).toContain("Output: NO COMPLETED OUTPUT RECORDED for this round.");
    // Round 1 completed, so its input carries no such mark: exactly one mark overall.
    expect(trail.match(/NO COMPLETED OUTPUT RECORDED/g)).toHaveLength(1);
  });

  it("renders an explicit empty state", () => {
    expect(buildPremiumProvenanceTrail([])).toBe("No provenance entries recorded.");
  });
});

describe("Premium consolidated export", () => {
  const roundOne = buildNoticePremiumRoundReport(result, input, { round: 1, contextNote: null, textChars: 240 }).content;
  const roundTwo = buildNoticePremiumRoundReport(result, input, {
    round: 2, contextNote: "The issuer replied with a new date.", textChars: 180,
  }).content;
  const at = new Date("2026-12-02T16:00:00.000Z");

  it("embeds every round in order and appends the provenance trail", () => {
    const built = buildConsolidatedPremiumReport(
      [{ round: 2, content: roundTwo }, { round: 1, content: roundOne }],
      provenance,
      at,
    );
    expect(built).not.toBeNull();
    expect(built!.startsWith(PREMIUM_CONSOLIDATED_HEADER + "\n")).toBe(true);
    expect(built).toContain("Consolidated: 2026-12-02T16:00:00.000Z");
    expect(built).toContain("Rounds included: 1, 2 of up to 3");
    const first = built!.indexOf("ROUND 1 REPORT");
    const second = built!.indexOf("ROUND 2 REPORT");
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(built).toContain("PROVENANCE TRAIL (APPEND-ONLY, IN THE ORDER EVENTS WERE RECORDED)");
    expect(built).toContain("3. ROUND 2 INPUT");
    expect(built!.match(/ROUND 1 OF UP TO 3/g)).toHaveLength(1);
  });

  it("is deterministic: the same rounds and trail rebuild identical bytes", () => {
    const rounds = [{ round: 1, content: roundOne }, { round: 2, content: roundTwo }];
    expect(buildConsolidatedPremiumReport(rounds, provenance, at))
      .toBe(buildConsolidatedPremiumReport(rounds, provenance, at));
  });

  it("rejects empty, duplicated, out-of-bound and foreign round content", () => {
    expect(buildConsolidatedPremiumReport([], provenance, at)).toBeNull();
    expect(buildConsolidatedPremiumReport(
      [{ round: 1, content: roundOne }, { round: 1, content: roundOne }], provenance, at,
    )).toBeNull();
    expect(buildConsolidatedPremiumReport([{ round: 4, content: roundOne }], provenance, at)).toBeNull();
    expect(buildConsolidatedPremiumReport(
      [{ round: 1, content: "TRUTH WEAVER | NOTICE DEEP DIVE\nNON-AUTHORIZING body" }], provenance, at,
    )).toBeNull();
  });
});

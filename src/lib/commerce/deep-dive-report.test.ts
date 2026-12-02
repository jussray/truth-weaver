import { describe, expect, it } from "vitest";
import type { NoticeAnalyzerResult } from "../notice-analyzer";
import {
  buildNoticeDeepDiveReport,
  buildUpdatedDeepDiveReport,
  DEEP_DIVE_REPORT_HEADER,
  type DeepDiveAnalysisResult,
  type DeepDiveFollowUp,
} from "./deep-dive-report";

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

const followUps: DeepDiveFollowUp[] = [
  {
    sequence: 2,
    question: "What should I verify first?",
    answer: "Verify the response date against the issuing authority's official rules.",
    uncertainties: ["The official rule was not retrieved."],
    createdAt: "2026-12-02T15:00:00.000Z",
  },
  {
    sequence: 1,
    question: "What is the deadline in my own words?",
    answer: "The notice states a response date of 2026-12-20; it is not verified.",
    uncertainties: [],
    createdAt: "2026-12-02T14:30:00.000Z",
  },
];

describe("Deep Dive base report", () => {
  it("carries the header, non-authorizing banner, verification lines and session bound", () => {
    const report = buildNoticeDeepDiveReport(result, input);
    expect(report.filename).toBe("truth-weaver-notice-deep-dive.txt");
    expect(report.mimeType).toBe("text/plain;charset=utf-8");
    expect(report.content.startsWith(DEEP_DIVE_REPORT_HEADER + "\n")).toBe(true);
    expect(report.content).toContain("NON-AUTHORIZING");
    expect(report.content).toContain("Legally controlling deadline: NOT VERIFIED.");
    expect(report.content).toContain("To verify: confirm this date against the issuing authority's official rules");
    expect(report.content).toContain("SOURCE TRAIL (FROM YOUR SUPPLIED NOTICE ONLY)");
    expect(report.content).toContain("up to 5 follow-up questions about this report");
    expect(report.content).toContain("This AI output is a research aid, not legal advice.");
  });

  it("renders the plain-words and next-steps sections from the stored analysis", () => {
    const report = buildNoticeDeepDiveReport(result, input);
    expect(report.content).toContain("IN PLAIN WORDS");
    expect(report.content).toContain("A company says you owe money and must answer by a date.");
    expect(report.content).toContain("YOUR NEXT STEPS (FROM THE ANALYSIS — VERIFY BEFORE ACTING)");
    expect(report.content).toContain("1. Check the date on the official court site. (timing stated in the analysis: Before the stated response date — not verified)");
    expect(report.content).toContain("2. Ask counsel about the claim.");
  });

  it("omits those sections tolerantly when a stored analysis predates them", () => {
    const legacy: DeepDiveAnalysisResult = { ...result, plainWordsExplanation: null, nextSteps: null };
    const report = buildNoticeDeepDiveReport(legacy, input);
    expect(report.content).not.toContain("IN PLAIN WORDS");
    expect(report.content).not.toContain("YOUR NEXT STEPS");
  });
});

describe("Deep Dive updated export", () => {
  const base = buildNoticeDeepDiveReport(result, input).content;
  const at = new Date("2026-12-02T16:00:00.000Z");

  it("appends every follow-up once, in sequence order, with its uncertainties", () => {
    const updated = buildUpdatedDeepDiveReport(base, followUps, at);
    expect(updated).not.toBeNull();
    expect(updated!.startsWith(DEEP_DIVE_REPORT_HEADER + "\n")).toBe(true);
    expect(updated).toContain("FOLLOW-UP CLARIFICATIONS (APPENDED 2026-12-02T16:00:00.000Z)");
    expect(updated).toContain("NON-AUTHORIZING | EDUCATIONAL RESEARCH AID | NOT LEGAL ADVICE");
    const q1 = updated!.indexOf("Q1. What is the deadline in my own words?");
    const q2 = updated!.indexOf("Q2. What should I verify first?");
    expect(q1).toBeGreaterThan(-1);
    expect(q2).toBeGreaterThan(q1);
    expect(updated).toContain("Still unverified after this answer:");
    expect(updated).toContain("- The official rule was not retrieved.");
    expect(updated!.match(/Q1\./g)).toHaveLength(1);
  });

  it("is idempotent: rebuilding from the same base never stacks appendices", () => {
    const first = buildUpdatedDeepDiveReport(base, followUps, at);
    const second = buildUpdatedDeepDiveReport(base, followUps, at);
    expect(second).toBe(first);
    expect(first!.match(/FOLLOW-UP CLARIFICATIONS/g)).toHaveLength(1);
  });

  it("returns the base unchanged when nothing has been answered", () => {
    expect(buildUpdatedDeepDiveReport(base, [], at)).toBe(base);
  });

  it("rejects a foreign base and duplicate sequences", () => {
    expect(buildUpdatedDeepDiveReport("TRUTH WEAVER | NOTICE SNAPSHOT\nbody", followUps, at)).toBeNull();
    expect(buildUpdatedDeepDiveReport(base, [followUps[0]!, followUps[0]!], at)).toBeNull();
    expect(buildUpdatedDeepDiveReport(base, [{ ...followUps[0]!, sequence: 0 }], at)).toBeNull();
  });
});

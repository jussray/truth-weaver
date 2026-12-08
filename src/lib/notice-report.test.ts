import { describe, expect, it } from "vitest";
import { NOTICE_AUTHORITY, type NoticeAnalyzerResult } from "./notice-analyzer";
import { buildNoticeSnapshotReport } from "./notice-report";

const result: NoticeAnalyzerResult = {
  plainWordsExplanation: "An agency sent you a letter that asks for a written response by November 12. The letter does not say what rule makes that date final.",
  criticalDeadlines: [
    {
      date: "2026-11-12",
      label: "Response date printed on notice",
      urgency: "soon",
      evidence: "Respond by November 12",
      needsVerification: true,
    },
  ],
  obligations: [
    {
      action: "Sender requests a written response",
      claimedBy: "Example agency",
      evidence: "Send a written response",
      needsVerification: true,
    },
  ],
  nextSteps: [
    {
      action: "Check the printed response date against the official rules of the issuing body.",
      timing: "November 12",
      needsVerification: true,
    },
  ],
  questionsForCounsel: ["Which official rule, if any, controls the response date?"],
  uncertainties: ["The issuing body's authority has not been verified."],
  authority: NOTICE_AUTHORITY,
  generatedAt: "2026-10-13T03:00:00.000Z",
  model: "test-fixture",
};

const input = {
  documentTitle: "Example notice",
  documentType: "Letter",
  issuer: "Example agency",
  receivedDate: "2026-10-12",
  jurisdictionType: "state" as const,
  jurisdictionDetail: "Pennsylvania",
};

describe("Notice Snapshot report formatter", () => {
  it("produces stable, source-labeled output with complete caution language", () => {
    const report = buildNoticeSnapshotReport(result, input);
    expect(report.filename).toBe("truth-weaver-notice-snapshot.txt");
    expect(report.mimeType).toBe("text/plain;charset=utf-8");
    expect(report).toEqual(buildNoticeSnapshotReport(result, input));
    expect(report.content).toContain("NOT LEGAL ADVICE");
    expect(report.content).toContain("NOT VERIFIED");
    expect(report.content).toContain("Pennsylvania");
    expect(report.content).toContain("Respond by November 12");
    expect(report.content).toContain("questionsForCounsel".replace("questionsForCounsel", "QUESTIONS TO RAISE WITH QUALIFIED COUNSEL"));
    expect(report.content).toContain(NOTICE_AUTHORITY.disclaimer);
  });

  it("renders the plain-words explanation first and the next steps after the sender's demands", () => {
    const report = buildNoticeSnapshotReport(result, input);
    expect(report.content).toContain("IN PLAIN WORDS");
    expect(report.content).toContain("An agency sent you a letter that asks for a written response by November 12.");
    expect(report.content).toContain("Explained from your notice only — not verified law");
    expect(report.content).toContain("YOUR NEXT STEPS");
    expect(report.content).toContain("Check the printed response date against the official rules of the issuing body.");
    expect(report.content).toContain("When: November 12 (as stated in your notice)");
    expect(report.content).toContain("Needs official verification");
    const plainWordsAt = report.content.indexOf("IN PLAIN WORDS");
    const deadlinesAt = report.content.indexOf("STATED DATES / DEADLINES (UNVERIFIED)");
    const demandsAt = report.content.indexOf("SENDER'S CLAIMED DEMANDS (NOT LEGAL FINDINGS)");
    const nextStepsAt = report.content.indexOf("YOUR NEXT STEPS");
    const questionsAt = report.content.indexOf("QUESTIONS TO RAISE WITH QUALIFIED COUNSEL");
    expect(plainWordsAt).toBeGreaterThanOrEqual(0);
    expect(plainWordsAt).toBeLessThan(deadlinesAt);
    expect(nextStepsAt).toBeGreaterThan(demandsAt);
    expect(nextStepsAt).toBeLessThan(questionsAt);
  });

  it("does not copy the original notice body or unrelated account data into the report", () => {
    const inputWithUnexportedData = {
      ...input,
      noticeText: "PRIVATE ORIGINAL NOTICE BODY THAT MUST NOT BE COPIED",
      buyerEmail: "example-private@example.org",
    };
    const report = buildNoticeSnapshotReport(result, inputWithUnexportedData);
    expect(report.content).not.toContain("PRIVATE ORIGINAL NOTICE BODY");
    expect(report.content).not.toContain("example-private@example.org");
  });

  it("does not pretend that missing dates or demands were verified", () => {
    const report = buildNoticeSnapshotReport({
      ...result,
      criticalDeadlines: [],
      obligations: [],
      questionsForCounsel: [],
      uncertainties: [],
    }, input);
    expect(report.content).toContain("None extracted.");
    expect(report.content).toContain("not legal advice".toUpperCase());
    expect(report.content).toContain("governing law");
  });
});

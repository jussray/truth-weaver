import type { NoticeAnalyzerInput, NoticeAnalyzerResult } from "../notice-analyzer";
import { DEEP_DIVE_MAX_FOLLOWUPS } from "./deep-dive-entitlement";

/**
 * Deterministic Deep Dive export payloads. NOT a purchase entitlement.
 * A server-owned, verified paid entitlement is required before any of this
 * content is generated for, or released to, a customer. Client order IDs
 * and URL flags are not authority.
 *
 * The updated export is always rebuilt from the version-1 base report plus
 * the full answered follow-up list, so re-running an export can never stack
 * duplicate appendices.
 */
export type NoticeDeepDiveReport = {
  filename: string;
  mimeType: "text/plain;charset=utf-8";
  content: string;
};

export type DeepDiveFollowUp = {
  sequence: number;
  question: string;
  answer: string;
  uncertainties: readonly string[];
  createdAt: string;
};

export const DEEP_DIVE_REPORT_HEADER = "TRUTH WEAVER | NOTICE DEEP DIVE";

/**
 * Tolerant view of the analyzer result. PR #65 (merged into main as
 * ca77bf1) made plainWordsExplanation + nextSteps required in the
 * analyzer's stored output; the Deep Dive report renders both sections.
 * The fields stay optional here so a legacy or malformed stored analysis
 * object can never crash the export — absent sections are simply omitted.
 */
export type DeepDiveAnalysisResult = Omit<NoticeAnalyzerResult, "plainWordsExplanation" | "nextSteps"> & {
  plainWordsExplanation?: string | null;
  nextSteps?: readonly { action: string; timing?: string | null }[] | null;
};

function singleLine(text: string | null | undefined): string {
  return (text ?? "").replace(/\p{Cc}+/gu, " ").trim() || "Not supplied";
}

function block(text: string | null | undefined): string {
  return (text ?? "").replace(/\r\n?/g, "\n").replace(/\p{Cc}/gu, (character) => character === "\n" ? "\n" : "").trim() || "Not supplied";
}

function numbered(lines: readonly string[]): string {
  return lines.length ? lines.map((line, i) => String(i + 1) + ". " + block(line)).join("\n") : "None extracted.";
}

export function buildNoticeDeepDiveReport(
  result: DeepDiveAnalysisResult,
  input: Pick<
    NoticeAnalyzerInput,
    "documentTitle" | "documentType" | "issuer" | "receivedDate" | "jurisdictionType" | "jurisdictionDetail"
  >,
): NoticeDeepDiveReport {
  const deadlineLines = result.criticalDeadlines.map((item, i) => [
    String(i + 1) + ". " + singleLine(item.label),
    "   Date stated in notice: " + singleLine(item.date),
    "   AI urgency label (not legal advice): " + singleLine(item.urgency),
    "   Evidence from supplied text: " + block(item.evidence),
    "   Legally controlling deadline: NOT VERIFIED. Check official rules.",
    "   To verify: confirm this date against the issuing authority's official rules before acting on it.",
  ].join("\n"));
  const actionLines = result.obligations.map((item, i) => [
    String(i + 1) + ". " + block(item.action),
    "   Claimed by: " + singleLine(item.claimedBy),
    "   Evidence from supplied text: " + block(item.evidence),
    "   Validity of demand: NOT VERIFIED. Check governing law.",
    "   To verify: ask qualified counsel whether this demand is enforceable as stated.",
  ].join("\n"));
  const sourceTrail = [
    ...result.criticalDeadlines.map((item) => "Deadline — " + singleLine(item.label) + ": " + block(item.evidence)),
    ...result.obligations.map((item) => "Demand — " + block(item.action) + ": " + block(item.evidence)),
  ];
  // Rendering for the PR #65 analyzer sections: present only when the
  // stored analysis actually carries them (see DeepDiveAnalysisResult).
  const plainWords = typeof result.plainWordsExplanation === "string" ? block(result.plainWordsExplanation) : "";
  const plainWordsSection = plainWords && plainWords !== "Not supplied"
    ? ["", "IN PLAIN WORDS", plainWords]
    : [];
  const nextSteps = Array.isArray(result.nextSteps)
    ? result.nextSteps
        .filter((step) => step && typeof step.action === "string" && step.action.trim().length > 0)
        .map((step) => step.timing
          ? step.action + " (timing stated in the analysis: " + step.timing + " — not verified)"
          : step.action)
    : [];
  const nextStepsSection = nextSteps.length
    ? ["", "YOUR NEXT STEPS (FROM THE ANALYSIS — VERIFY BEFORE ACTING)", numbered(nextSteps)]
    : [];

  // Do not automatically copy raw notice text or buyer identity details.
  const content = [
    DEEP_DIVE_REPORT_HEADER,
    "EDUCATIONAL RESEARCH AID | NOT LEGAL ADVICE | NON-AUTHORIZING",
    "",
    "Generated: " + singleLine(result.generatedAt),
    "Document: " + singleLine(input.documentTitle),
    "Document type: " + singleLine(input.documentType),
    "Issuer stated: " + singleLine(input.issuer),
    "Date received (supplied): " + singleLine(input.receivedDate),
    "Jurisdiction supplied: " + singleLine(input.jurisdictionType) + " / " + singleLine(input.jurisdictionDetail),
    "",
    "STATED DATES / DEADLINES (UNVERIFIED)",
    deadlineLines.join("\n\n") || "None extracted.",
    "",
    "SENDER'S CLAIMED DEMANDS (NOT LEGAL FINDINGS)",
    actionLines.join("\n\n") || "None extracted.",
    ...plainWordsSection,
    ...nextStepsSection,
    "",
    "QUESTIONS TO RAISE WITH QUALIFIED COUNSEL",
    numbered(result.questionsForCounsel),
    "",
    "UNRESOLVED FACTS / VERIFICATION GAPS",
    numbered(result.uncertainties),
    "",
    "SOURCE TRAIL (FROM YOUR SUPPLIED NOTICE ONLY)",
    "Every entry below is an excerpt or faithful paraphrase of the paper you supplied.",
    "No external source has been retrieved or verified for this report.",
    numbered(sourceTrail),
    "",
    "FOLLOW-UP SESSION",
    "This purchase includes up to " + String(DEEP_DIVE_MAX_FOLLOWUPS) + " follow-up questions about this report.",
    "Answers are source-bound to this report and your supplied notice, are appended to an updated",
    "export of this report, and carry the same limits: they are a research aid, not legal advice.",
    "",
    "SOURCE AND AUTHORITY LIMITS",
    "Generated from supplied notice text and metadata. This report does not verify governing law,",
    "the effectiveness of the notice, a statutory deadline, liability, or a legal remedy.",
    "AI extraction can omit or misread information. Consult current official sources and",
    "qualified counsel in the relevant jurisdiction. Do not rely on AI urgency labels alone.",
    singleLine(result.authority.disclaimer),
    "",
  ].join("\n");

  return {
    filename: "truth-weaver-notice-deep-dive.txt",
    mimeType: "text/plain;charset=utf-8",
    content,
  };
}

/**
 * Rebuilds the updated export from the base report and the complete answered
 * follow-up list. Pure and idempotent: the same base plus the same follow-ups
 * always produces the same bytes, and a follow-up can never appear twice.
 */
export function buildUpdatedDeepDiveReport(
  baseContent: string,
  followUps: readonly DeepDiveFollowUp[],
  updatedAt: Date,
): string | null {
  if (!baseContent.startsWith(DEEP_DIVE_REPORT_HEADER + "\n")) return null;
  const ordered = [...followUps].sort((a, b) => a.sequence - b.sequence);
  if (ordered.length === 0) return baseContent;
  const seen = new Set<number>();
  for (const item of ordered) {
    if (!Number.isSafeInteger(item.sequence) || item.sequence < 1 || seen.has(item.sequence)) return null;
    seen.add(item.sequence);
  }
  const appendix = ordered.map((item) => {
    const lines = [
      "Q" + String(item.sequence) + ". " + block(item.question),
      "A" + String(item.sequence) + ". " + block(item.answer),
    ];
    if (item.uncertainties.length > 0) {
      lines.push("   Still unverified after this answer:");
      for (const gap of item.uncertainties) lines.push("   - " + block(gap));
    }
    return lines.join("\n");
  });
  return [
    baseContent.replace(/\s+$/, ""),
    "",
    "FOLLOW-UP CLARIFICATIONS (APPENDED " + updatedAt.toISOString() + ")",
    "NON-AUTHORIZING | EDUCATIONAL RESEARCH AID | NOT LEGAL ADVICE",
    "Each answer is bound to the report above and the supplied notice. Nothing here",
    "verifies governing law, a deadline, liability, or a legal remedy.",
    "",
    appendix.join("\n\n"),
    "",
  ].join("\n");
}

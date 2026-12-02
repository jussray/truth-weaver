import type { NoticeAnalyzerInput } from "../notice-analyzer";
import type { DeepDiveAnalysisResult } from "./deep-dive-report";
import { PREMIUM_MAX_ROUNDS } from "./premium-entitlement";

/**
 * Deterministic Premium export payloads. NOT a purchase entitlement.
 * A server-owned, verified paid entitlement is required before any of this
 * content is generated for, or released to, a customer. Client order IDs
 * and URL flags are not authority.
 *
 * Premium is multi-round: each round is a full analyzer pass whose report
 * stands alone, and the consolidated export is rebuilt from the per-round
 * reports plus the append-only provenance trail, so re-running an export
 * can never stack duplicates or rewrite the chain.
 */
export type NoticePremiumReport = {
  filename: string;
  mimeType: "text/plain;charset=utf-8";
  content: string;
};

/** The buyer's own record of what a round was run over. */
export type PremiumRoundInputDescriptor = {
  documentTitle: string;
  documentType: string;
  issuer: string;
  receivedDate: string;
  jurisdictionType: string;
  jurisdictionDetail: string;
  contextNote: string | null;
  textChars: number;
};

/**
 * One append-only provenance entry. `round_input` entries are written when
 * a round is claimed (before the paid AI call); `round_output` entries when
 * it completes. An input with no matching output is a round whose
 * generation never completed — the trail shows it instead of hiding it.
 */
export type PremiumProvenanceEntry = {
  seq: number;
  round: number;
  kind: "round_input" | "round_output";
  documentTitle: string | null;
  documentType: string | null;
  issuer: string | null;
  contextNote: string | null;
  textChars: number | null;
  generatedAt: string | null;
  reportVersion: number | null;
  createdAt: string;
};

export const PREMIUM_REPORT_HEADER = "TRUTH WEAVER | NOTICE PREMIUM";
export const PREMIUM_CONSOLIDATED_HEADER = "TRUTH WEAVER | NOTICE PREMIUM — CONSOLIDATED REPORT";

function singleLine(text: string | null | undefined): string {
  return (text ?? "").replace(/\p{Cc}+/gu, " ").trim() || "Not supplied";
}

function block(text: string | null | undefined): string {
  return (text ?? "").replace(/\r\n?/g, "\n").replace(/\p{Cc}/gu, (character) => character === "\n" ? "\n" : "").trim() || "Not supplied";
}

function numbered(lines: readonly string[]): string {
  return lines.length ? lines.map((line, i) => String(i + 1) + ". " + block(line)).join("\n") : "None extracted.";
}

/**
 * One round's standalone report. Renders the analyzer's plain-words and
 * next-steps sections when the stored analysis carries them (PR #65 made
 * them required; the tolerant view keeps legacy analyses exportable).
 */
export function buildNoticePremiumRoundReport(
  result: DeepDiveAnalysisResult,
  input: Pick<
    NoticeAnalyzerInput,
    "documentTitle" | "documentType" | "issuer" | "receivedDate" | "jurisdictionType" | "jurisdictionDetail"
  >,
  meta: { round: number; contextNote: string | null; textChars: number },
): NoticePremiumReport {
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
    PREMIUM_REPORT_HEADER,
    "EDUCATIONAL RESEARCH AID | NOT LEGAL ADVICE | NON-AUTHORIZING",
    "",
    "ROUND " + String(meta.round) + " OF UP TO " + String(PREMIUM_MAX_ROUNDS),
    "Generated: " + singleLine(result.generatedAt),
    "",
    "ROUND INPUTS (WHAT THIS ROUND WAS RUN OVER)",
    "Document: " + singleLine(input.documentTitle),
    "Document type: " + singleLine(input.documentType),
    "Issuer stated: " + singleLine(input.issuer),
    "Date received (supplied): " + singleLine(input.receivedDate),
    "Jurisdiction supplied: " + singleLine(input.jurisdictionType) + " / " + singleLine(input.jurisdictionDetail),
    "Text supplied: " + String(meta.textChars) + " characters",
    meta.contextNote !== null
      ? "Context note: " + singleLine(meta.contextNote)
      : meta.round === 1
        ? "Context note: Initial round — the original paper for this purchase."
        : "Context note: Not supplied",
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
    "Every entry below is an excerpt or faithful paraphrase of the paper you supplied for this round.",
    "No external source has been retrieved or verified for this report.",
    numbered(sourceTrail),
    "",
    "MULTI-ROUND SESSION",
    "This purchase includes up to " + String(PREMIUM_MAX_ROUNDS) + " analysis rounds on this matter.",
    "Each round's inputs and outputs are recorded in the provenance trail of the consolidated",
    "Premium export, in the order they happened. A later round never rewrites an earlier one.",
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
    filename: "truth-weaver-notice-premium-round-" + String(meta.round) + ".txt",
    mimeType: "text/plain;charset=utf-8",
    content,
  };
}

/**
 * Renders the append-only provenance trail in strict append order. Pure:
 * the same entries always produce the same lines, and an input whose round
 * never completed is marked, never dropped.
 */
export function buildPremiumProvenanceTrail(entries: readonly PremiumProvenanceEntry[]): string {
  const ordered = [...entries].sort((a, b) => a.seq - b.seq);
  const completedRounds = new Set(
    ordered.filter((entry) => entry.kind === "round_output").map((entry) => entry.round),
  );
  const lines = ordered.map((entry, i) => {
    const prefix = String(i + 1) + ". ROUND " + String(entry.round) + " ";
    if (entry.kind === "round_input") {
      return [
        prefix + "INPUT — recorded " + singleLine(entry.createdAt),
        "   Document: " + singleLine(entry.documentTitle) + " (" + singleLine(entry.documentType) + ")",
        "   Issuer stated: " + singleLine(entry.issuer),
        "   Text supplied: " + (entry.textChars === null ? "Not supplied" : String(entry.textChars) + " characters"),
        "   Context note: " + singleLine(entry.contextNote),
        ...(completedRounds.has(entry.round) ? [] : ["   Output: NO COMPLETED OUTPUT RECORDED for this round."]),
      ].join("\n");
    }
    return [
      prefix + "OUTPUT — recorded " + singleLine(entry.createdAt),
      "   Analysis generated: " + singleLine(entry.generatedAt),
      "   Stored as report version: " + (entry.reportVersion === null ? "Not supplied" : String(entry.reportVersion)),
    ].join("\n");
  });
  return lines.join("\n") || "No provenance entries recorded.";
}

/**
 * Rebuilds the consolidated Premium export from the completed round
 * reports (in round order) plus the full provenance trail. Pure and
 * fail-closed: malformed or duplicated round content returns null rather
 * than a partial consolidation.
 */
export function buildConsolidatedPremiumReport(
  roundReports: readonly { round: number; content: string }[],
  provenance: readonly PremiumProvenanceEntry[],
  builtAt: Date,
): string | null {
  if (roundReports.length === 0) return null;
  const ordered = [...roundReports].sort((a, b) => a.round - b.round);
  const seen = new Set<number>();
  for (const item of ordered) {
    if (!Number.isSafeInteger(item.round) || item.round < 1 || item.round > PREMIUM_MAX_ROUNDS ||
        seen.has(item.round) ||
        !item.content.startsWith(PREMIUM_REPORT_HEADER + "\n") ||
        !item.content.includes("NON-AUTHORIZING")) return null;
    seen.add(item.round);
  }
  const roundsSection = ordered.map((item) => [
    "================================================================",
    "ROUND " + String(item.round) + " REPORT",
    "================================================================",
    item.content.replace(/\s+$/, ""),
  ].join("\n"));
  return [
    PREMIUM_CONSOLIDATED_HEADER,
    "EDUCATIONAL RESEARCH AID | NOT LEGAL ADVICE | NON-AUTHORIZING",
    "",
    "Consolidated: " + builtAt.toISOString(),
    "Rounds included: " + ordered.map((item) => String(item.round)).join(", ") +
      " of up to " + String(PREMIUM_MAX_ROUNDS),
    "Each round below is the standalone report exactly as generated for that round.",
    "Later rounds add new analysis; they never rewrite earlier rounds.",
    "",
    ...roundsSection.flatMap((section) => [section, ""]),
    "================================================================",
    "PROVENANCE TRAIL (APPEND-ONLY, IN THE ORDER EVENTS WERE RECORDED)",
    "================================================================",
    "Every round's inputs and outputs, recorded by the server when they happened.",
    "Entries are never edited or removed after the fact.",
    "",
    buildPremiumProvenanceTrail(provenance),
    "",
    "SOURCE AND AUTHORITY LIMITS",
    "Generated from supplied notice text and metadata across the rounds above. This report does",
    "not verify governing law, the effectiveness of any notice, a statutory deadline, liability,",
    "or a legal remedy. Consult current official sources and qualified counsel.",
    "",
  ].join("\n");
}

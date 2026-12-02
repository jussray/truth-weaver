import { z } from "zod";

import { DEEP_DIVE_ANSWER_MAX_CHARS, DEEP_DIVE_QUESTION_MAX_CHARS } from "./deep-dive-entitlement";
import type { DeepDiveFollowUp } from "./deep-dive-report";

/**
 * Follow-up answer contract for the Deep Dive session. The model may only
 * work from the buyer's own Deep Dive report and the session's prior Q&A —
 * the same source-bound discipline as the Notice Analyzer: no legal advice,
 * no invented deadline, statute, remedy, or governing-law claim. Anything
 * the report cannot support goes in `uncertainties`, never in the answer
 * stated as fact.
 */
export const DEEP_DIVE_REPORT_CONTEXT_MAX_CHARS = 20_000;

const followUpModelOutputSchema = z
  .object({
    answer: z.string().trim().min(1).max(DEEP_DIVE_ANSWER_MAX_CHARS),
    uncertainties: z.array(z.string().trim().min(1).max(300)).max(6),
  })
  .strict();

export type DeepDiveFollowUpModelOutput = z.infer<typeof followUpModelOutputSchema>;

export type DeepDiveFollowUpAnswer = {
  answer: string;
  uncertainties: string[];
};

export function parseDeepDiveFollowUpModelText(text: string): DeepDiveFollowUpModelOutput {
  const trimmed = text.trim();
  const withoutFence = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = withoutFence.indexOf("{");
  const end = withoutFence.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("AI response did not contain a JSON object.");
  }
  const parsed: unknown = JSON.parse(withoutFence.slice(start, end + 1));
  return followUpModelOutputSchema.parse(parsed);
}

/** Returns the cleaned question, or null when it cannot be asked as-is. */
export function cleanDeepDiveQuestion(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/\p{Cc}+/gu, " ").trim();
  if (cleaned.length < 3 || cleaned.length > DEEP_DIVE_QUESTION_MAX_CHARS) return null;
  return cleaned;
}

export function buildDeepDiveFollowUpPrompt(input: {
  reportContent: string;
  priorFollowUps: readonly DeepDiveFollowUp[];
  question: string;
}): string {
  const report = input.reportContent.slice(0, DEEP_DIVE_REPORT_CONTEXT_MAX_CHARS);
  const prior = input.priorFollowUps.length
    ? input.priorFollowUps
        .map((item) => "Q" + String(item.sequence) + ". " + item.question + "\nA" + String(item.sequence) + ". " + item.answer)
        .join("\n\n")
    : "None yet.";
  return [
    "Answer the buyer's follow-up question about their own Truth Weaver Notice Deep Dive report.",
    "Work ONLY from the report and prior follow-ups below. Do not invent a deadline, obligation,",
    "statute, remedy, court rule, jurisdiction, or consequence. If the report cannot support an",
    "answer, say what is missing and list it under uncertainties. Never state governing law.",
    "",
    "REPORT:",
    report,
    "",
    "PRIOR FOLLOW-UPS:",
    prior,
    "",
    "QUESTION:",
    input.question,
    "",
    "Return ONLY one JSON object with exactly these top-level keys:",
    '{ "answer": "a concise, source-bound clarification in plain language", "uncertainties": ["fact, rule, or deadline that still needs official verification"] }',
  ].join("\n");
}

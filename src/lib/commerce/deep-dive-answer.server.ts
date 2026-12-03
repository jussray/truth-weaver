import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";

import { createLovableAiGatewayRunIdFetch } from "../ai-run-id.server";
import {
  buildDeepDiveFollowUpPrompt,
  parseDeepDiveFollowUpModelText,
  type DeepDiveFollowUpAnswer,
} from "./deep-dive-followup";
import type { DeepDiveFollowUp } from "./deep-dive-report";

/**
 * Server-only follow-up answering through the same provider and validation
 * discipline as the Notice Analyzer: the Lovable AI gateway, streamed text,
 * then strict Zod validation of the model's JSON. The context is the
 * buyer's own Deep Dive report plus prior answered follow-ups — no live
 * source retrieval, no invented law. Throws on any failure; the session
 * layer converts failures to a fail-closed unavailable result.
 */
export async function answerDeepDiveFollowUpOnServer(input: {
  reportContent: string;
  priorFollowUps: readonly DeepDiveFollowUp[];
  question: string;
}): Promise<DeepDiveFollowUpAnswer> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new Error("Deep Dive follow-up provider is not configured.");

  const runIdFetch = createLovableAiGatewayRunIdFetch();
  const provider = createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
    headers: {
      "Lovable-API-Key": apiKey,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
    fetch: runIdFetch.fetch,
  });

  const result = streamText({
    model: provider.responses("openai/gpt-6-astra"),
    system: [
      "You are Truth Weaver's source-bound Deep Dive follow-up assistant.",
      "You are not a lawyer and do not provide legal advice, legal conclusions, filing instructions, deadlines, or strategy.",
      "Answer only from the buyer's own Deep Dive report and prior follow-ups supplied in the prompt.",
      "Never invent law, dates, amounts, parties, or facts; anything the supplied material does not support goes into uncertainties.",
      "Return only one JSON object matching the requested schema. No Markdown fences or commentary.",
    ].join(" "),
    prompt: buildDeepDiveFollowUpPrompt(input),
    maxOutputTokens: 1400,
  });

  const text = await result.text;
  if (!text.trim()) throw new Error("Deep Dive follow-up returned an empty response.");
  const parsed = parseDeepDiveFollowUpModelText(text);
  if (!parsed) throw new Error("Deep Dive follow-up output failed validation.");
  return parsed;
}

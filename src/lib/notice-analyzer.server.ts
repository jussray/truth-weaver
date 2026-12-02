import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";

import { createLovableAiGatewayRunIdFetch } from "./ai-run-id.server";
import {
  NOTICE_AUTHORITY,
  enforceNoticeSourceState,
  parseNoticeAnalyzerModelText,
  type NoticeAnalyzerInput,
  type NoticeAnalyzerResult,
} from "./notice-analyzer";

const MODEL = "openai/gpt-6-astra";
const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1";

function jurisdictionLabel(input: NoticeAnalyzerInput) {
  if (input.jurisdictionType === "federal") return "United States federal";
  return `${input.jurisdictionType}: ${input.jurisdictionDetail}`;
}

function metadataBlock(input: NoticeAnalyzerInput) {
  return [
    input.documentTitle ? `Title: ${input.documentTitle}` : "",
    input.documentType ? `Document type: ${input.documentType}` : "",
    input.issuer ? `Issuer/sender: ${input.issuer}` : "",
    input.receivedDate ? `Received date: ${input.receivedDate}` : "",
    `Target jurisdiction: ${jurisdictionLabel(input)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function analyzeLegalNoticeOnServer(input: NoticeAnalyzerInput): Promise<NoticeAnalyzerResult> {
  const lovableApiKey = process.env["LOVABLE_API_KEY"];
  if (!lovableApiKey) {
    throw new Error("Notice analysis is unavailable because Lovable AI is not configured.");
  }

  const runIdFetch = createLovableAiGatewayRunIdFetch();
  const provider = createOpenAI({
    baseURL: GATEWAY_URL,
    apiKey: lovableApiKey,
    headers: {
      "Lovable-API-Key": lovableApiKey,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
    fetch: runIdFetch.fetch,
  });

  const result = streamText({
    model: provider.responses(MODEL),
    system:
      "You are a source-bound legal notice extraction assistant. You do not provide legal advice and you do not determine governing law. Extract only what is supported by the supplied notice text and metadata. Never invent a deadline, obligation, statute, remedy, court rule, jurisdiction, or consequence. If interpretation or governing-law verification is required, mark it as needing verification or list it as an uncertainty. Governing law and official sources are the authority, not this model output.",
    prompt: `Analyze the notice below as a research aid for a reader preparing to speak with qualified counsel.\n\n${metadataBlock(input)}\n\nNOTICE TEXT:\n${input.noticeText}\n\nReturn ONLY one JSON object with exactly these top-level keys:\n{\n  "plainWordsExplanation": "the whole paper explained in plain everyday words (see the plain-words rules below)",\n  "criticalDeadlines": [\n    {\n      "date": "explicit date or relative period from the notice, or null",\n      "label": "short neutral description",\n      "urgency": "critical | soon | routine | unknown",\n      "evidence": "short source-bound excerpt or faithful paraphrase from the notice",\n      "needsVerification": true\n    }\n  ],\n  "obligations": [\n    {\n      "action": "what the sender claims the recipient must do",\n      "claimedBy": "sender/issuer if stated, otherwise null",\n      "evidence": "short source-bound excerpt or faithful paraphrase from the notice",\n      "needsVerification": true\n    }\n  ],\n  "nextSteps": [\n    {\n      "action": "one concrete thing the reader can do next, in plain words",\n      "timing": "when to do it, only if a date or period is expressly stated in the notice, otherwise null",\n      "needsVerification": true\n    }\n  ],\n  "questionsForCounsel": ["specific question grounded in this notice"],\n  "uncertainties": ["fact, rule, deadline, jurisdiction, or consequence that cannot be verified from the notice alone"]\n}\n\nRules:\n- Do not add an authority or disclaimer key; the application adds its own immutable authority banner.\n- A printed date can be transcribed, but do not claim it is legally controlling without official-source verification.\n- Do not calculate a statutory deadline that is not expressly stated in the notice.\n- Do not infer guilt, liability, eligibility, or legal strategy.\n- Keep evidence concise and tied to the supplied text.\n\nPlain-words rules for "plainWordsExplanation":\n- Write it the way you would explain the paper out loud to a smart sixteen-year-old. Short sentences. Everyday words. If a legal or formal word from the paper is needed, translate it into plain words in the same sentence.\n- Cover, in this order: what this paper is, who sent it, what it says, what the sender wants, and why it matters to the reader.\n- Use only what the notice and metadata say. Do not add law, deadlines, or consequences that are not in the paper. If the paper does not say something, say plainly that the paper does not say it.\n\nNext-steps rules for "nextSteps":\n- Build the list ONLY from the deadlines, obligations, and uncertainties already extracted above. Do not invent a deadline, a law, an office, or a consequence.\n- Order the steps the way a reader would actually do them: first check the dates and claims in the paper against official sources, then gather the papers named in the notice, then prepare for a qualified professional.\n- Each "timing" may only repeat a date or period expressly stated in the notice; otherwise use null.\n- Where a fact is uncertain, the step itself must tell the reader to verify it at an official source or with qualified counsel instead of assuming it.\n- Include, when the notice names documents, payments, or a hearing or meeting, a step listing what to bring or keep together for a qualified professional.`,
    providerOptions: {
      openai: {
        forceReasoning: true,
        reasoningEffort: "medium",
        reasoningSummary: "auto",
        store: false,
        include: ["reasoning.encrypted_content"],
      },
    },
  });

  const text = await result.text;
  if (!text.trim()) {
    throw new Error("Notice analysis is unavailable because the AI returned an empty response.");
  }

  let parsed;
  try {
    parsed = parseNoticeAnalyzerModelText(text);
  } catch {
    throw new Error("Notice analysis is unavailable because the AI response could not be validated.");
  }

  return {
    ...enforceNoticeSourceState(parsed),
    authority: NOTICE_AUTHORITY,
    generatedAt: new Date().toISOString(),
    model: MODEL,
  };
}

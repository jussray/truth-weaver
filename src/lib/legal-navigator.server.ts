import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";

import { retrieveLegalSourceText, composeUnverifiedResearchFields, visibleSource, type CheckedSource } from "./legal-source-verifier";
import { createLovableAiGatewayRunIdFetch } from "./ai-run-id.server";
import {
  historicalVersionRequired,
  legalNavigatorModelOutputSchema,
  parseLegalNavigatorModelText,
  resolveJurisdictionHint,
  sourceRegistryForUrl,
  type LegalNavigatorInput,
} from "./legal-navigator";
import { relevantLegalBooks } from "./legal-books";
import {
  createContinuityMarker,
  hashSensitiveText,
  type ResearchFingerprintEvidence,
} from "./continuity";

const MODEL = "openai/gpt-6-astra";
const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1";
const RESEARCH_VERSION = "legal-navigator.v2";


function runtimeVersion() {
  return (
    process.env["VERCEL_GIT_COMMIT_SHA"] ||
    process.env["GITHUB_SHA"] ||
    process.env["LOVABLE_GIT_COMMIT_SHA"] ||
    "runtime-unbound"
  );
}

function normalizeUrl(value: string) {
  try {
    const url = new URL(value);
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.trim().replace(/\/$/, "");
  }
}

async function checkSource(url: string, _title: string | null, allowedDomains: readonly string[]): Promise<CheckedSource | null> {
  const registry = sourceRegistryForUrl(url);
  if (!registry || !allowedDomains.includes(registry.domain)) return null;
  const retrieval = await retrieveLegalSourceText(url, registry.domain, allowedDomains);
  return {
    url: normalizeUrl(url),
    title: null,
    sourceType: registry.sourceType,
    sourceRole: registry.sourceRole,
    authorityClass: registry.sourceRole === "primary" ? "PRIMARY LAW" : "DISCOVERY",
    jurisdiction: registry.jurisdiction,
    issuingBody: registry.issuingBody,
    isOfficial: true,
    currentText: registry.currentText,
    ...retrieval,
  };
}

async function failClosed(
  input: LegalNavigatorInput,
  status: "JURISDICTION UNKNOWN" | "LIVE_RETRIEVAL_UNAVAILABLE",
  message: string,
) {
  const jurisdiction = resolveJurisdictionHint(input.place);
  const questionHash = await hashSensitiveText(input.question + "\n" + input.facts);
  const evidence: ResearchFingerprintEvidence = {
    repo: "jussray/truth-weaver",
    branch: "main",
    codeVersion: runtimeVersion(),
    researchVersion: RESEARCH_VERSION,
    normalizedQuestionHash: questionHash,
    jurisdiction: jurisdiction.layers,
    eventDate: input.eventDate || null,
    asOfDate: input.asOfDate || null,
    sourceEvidence: [],
    findingStates: [status],
  };
  const continuity = await createContinuityMarker(evidence, {
    predecessor: input.predecessorFingerprint || null,
  });

  return {
    researchStatus: status,
    generatedAt: new Date().toISOString(),
    model: null,
    jurisdiction,
    jurisdictionSummary: message,
    issues: [],
    findings: [],
    sources: [],
    books: relevantLegalBooks(input.question),
    missingFacts: jurisdiction.missing,
    procedureAndDeadlines: [],
    options: [],
    nextResearch: [message],
    continuity,
    authority: {
      status: "NON-AUTHORIZING" as const,
      statement: "GOVERNING LAW IS THE AUTHORITY" as const,
    },
  };
}

export async function researchLegalSituationOnServer(input: LegalNavigatorInput) {
  const jurisdiction = resolveJurisdictionHint(input.place);

  if (jurisdiction.status === "JURISDICTION UNKNOWN" || jurisdiction.allowedDomains.length === 0) {
    return failClosed(
      input,
      "JURISDICTION UNKNOWN",
      jurisdiction.missing[0] || "The governing jurisdiction is not resolved.",
    );
  }

  const lovableApiKey = process.env["LOVABLE_API_KEY"];
  if (!lovableApiKey) {
    return failClosed(
      input,
      "LIVE_RETRIEVAL_UNAVAILABLE",
      "Live legal retrieval is unavailable because the AI gateway is not configured. Truth Weaver will not answer from model memory.",
    );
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

  let result;
  try {
    result = await generateText({
      model: provider.responses(MODEL),
      tools: {
        web_search: provider.tools.webSearch({
          externalWebAccess: true,
          searchContextSize: "high",
          filters: { allowedDomains: jurisdiction.allowedDomains },
        }),
      },
      system:
        "You are Truth Weaver's source-bound legal research assistant. Governing law is the authority. You MUST use live web search before making any legal proposition. Search official sources first and only use URLs actually returned or opened by the web-search tool. Never invent a statute, case, citation, URL, deadline, remedy, legal conclusion, effective date, or jurisdiction. Distinguish law from guidance and from inference. Books and commentary are secondary unless the governing legal system gives the specific publication legal force. If the source record is incomplete, say so. Return neutral legal-navigation research, not representation or a filing.",
      prompt:
        "Research this legal situation.\n\n" +
        "QUESTION / GOAL: " +
        input.question +
        "\nPLACE / JURISDICTION HINT: " +
        input.place +
        "\nRESOLVED CANDIDATE LAYERS: " +
        jurisdiction.layers.join(" > ") +
        "\nEVENT DATE: " +
        (input.eventDate || "not supplied") +
        "\nAS-OF DATE: " +
        (input.asOfDate || "current unless the issue requires historical law") +
        "\nFACTS: " +
        (input.facts || "not supplied") +
        "\n\nSearch only the registered official domains made available by the tool. If a state/province/local fact is missing, surface it instead of guessing. For historical events, identify the need for the law/version in force at that time.\n\nReturn ONLY one JSON object matching this shape:\n" +
        JSON.stringify({
          jurisdictionSummary: "what jurisdiction layers appear relevant and any limit",
          issues: ["legal issue detected"],
          findings: [
            {
              proposition: "one legal proposition",
              explanation: "plain-English explanation limited to retrieved authority",
              citation: "exact citation/official identifier or null",
              authorityType: "statute/regulation/case/ordinance/etc",
              issuingBody: "issuer/court or null",
              sourceUrls: ["exact URL returned by web search"],
              effectiveDate: "date/version if the source establishes it, otherwise null",
              currentnessNote: "what was checked about currency/as-of status, or null",
              contraryAuthority: "contrary/superseding authority found, not yet checked, or null",
            },
          ],
          missingFacts: ["facts that could change the legal result"],
          procedureAndDeadlines: ["only source-backed procedure/deadline, otherwise say it needs verification"],
          options: ["neutral navigation option, not a command or legal representation"],
          nextResearch: ["specific unresolved research step"],
        }),
      providerOptions: {
        openai: {
          forceReasoning: true,
          reasoningEffort: "high",
          reasoningSummary: "auto",
          store: false,
          include: ["reasoning.encrypted_content"],
        },
      },
    });
  } catch {
    return failClosed(
      input,
      "LIVE_RETRIEVAL_UNAVAILABLE",
      "Live legal retrieval failed. Truth Weaver did not substitute model memory for current law.",
    );
  }

  let parsed;
  try {
    parsed = parseLegalNavigatorModelText(result.text);
  } catch {
    return failClosed(
      input,
      "LIVE_RETRIEVAL_UNAVAILABLE",
      "Live legal retrieval returned an invalid research record, so no legal conclusion was promoted.",
    );
  }

  const rawSources = (result.sources || []) as Array<{
    sourceType?: string;
    url?: string;
    title?: string;
  }>;
  const discovered = rawSources
    .filter((source) => source.sourceType === "url" && source.url)
    .map((source) => ({ url: normalizeUrl(source.url || ""), title: source.title || null }))
    .filter(source => {
      const registry = sourceRegistryForUrl(source.url);
      return registry && jurisdiction.allowedDomains.includes(registry.domain);
    });
  const boundedSources = Array.from(new Map(discovered.map(source => [source.url, source])).values()).slice(0, 24);

  if (boundedSources.length === 0) {
    return failClosed(
      input,
      "LIVE_RETRIEVAL_UNAVAILABLE",
      "The model returned no eligible live URL sources for the requested jurisdiction, so Truth Weaver refused to treat the answer as legal research.",
    );
  }

  const checked = (
    await Promise.all(boundedSources.map((source) => checkSource(source.url, source.title, jurisdiction.allowedDomains)))
  ).filter((source): source is CheckedSource => Boolean(source));

  const historical = historicalVersionRequired(input);
  const research = composeUnverifiedResearchFields({ parsed, checked, jurisdiction, historical });
  if (!research) {
    return failClosed(input, "LIVE_RETRIEVAL_UNAVAILABLE", "No usable primary-source text was retrieved. Truth Weaver will not output model-generated legal propositions, dates or procedures.");
  }
  const { findings } = research;

  const findingStates = findings.map((finding) => finding.truthState);
  const questionHash = await hashSensitiveText(input.question + "\n" + input.facts);
  const sourceEvidence = checked
    .map((source) => ({
      url: source.url,
      citation: null,
      sourceType: source.sourceType,
      authorityClass: source.authorityClass,
      retrievedAt: source.retrievedAt,
      currentnessEvidence:
        source.retrieved && source.currentText && !historical
          ? "Registered current-text source retrieved; legal currentness and applicability remain unverified."
          : null,
    }))
    .sort((a, b) => a.url.localeCompare(b.url));

  const continuity = await createContinuityMarker(
    {
      repo: "jussray/truth-weaver",
      branch: "main",
      codeVersion: runtimeVersion(),
      researchVersion: RESEARCH_VERSION,
      normalizedQuestionHash: questionHash,
      jurisdiction: jurisdiction.layers,
      eventDate: input.eventDate || null,
      asOfDate: input.asOfDate || null,
      sourceEvidence,
      findingStates,
    },
    { predecessor: input.predecessorFingerprint || null },
  );

  return {
    researchStatus: "PARTIAL" as const,
    generatedAt: new Date().toISOString(),
    model: MODEL,
    jurisdiction,
    ...research,
    sources: checked.map(visibleSource),
    books: relevantLegalBooks(input.question),
    continuity,
    authority: {
      status: "NON-AUTHORIZING" as const,
      statement: "GOVERNING LAW IS THE AUTHORITY" as const,
    },
  };
}

export const legalNavigatorServerSchema = legalNavigatorModelOutputSchema;

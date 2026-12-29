// Pure retrieval / composition boundary. No provider credentials, model call or
// payment authority. A registered host and citation match support navigation,
// not a legal conclusion or actual version/currentness determination.
import { assessNavigatorSourceEvidence, citationInRetrievedText, isPrimaryLaw, registeredLegalSourceUrl } from "../domain/law";
import type { JurisdictionResolution, LegalNavigatorModelOutput } from "./legal-navigator";

export type CheckedSource = {
  url: string; title: string | null; sourceType: string; sourceRole: string;
  authorityClass: "PRIMARY LAW" | "DISCOVERY"; jurisdiction: string; issuingBody: string;
  isOfficial: boolean; retrieved: boolean; retrievalStatus: string; retrievedAt: string | null;
  currentText: boolean; bodyText: string;
};
type Retrieval = Pick<CheckedSource, "retrieved" | "retrievalStatus" | "retrievedAt" | "bodyText">;
const failed = (retrievalStatus: string): Retrieval => ({ retrieved: false, retrievedAt: null, retrievalStatus, bodyText: "" });
const MAX_BYTES = 1_000_000;

function htmlToSearchText(value: string) {
  return value
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&sect;|&#167;|&#xA7;/gi, "§")
    .replace(/\s+/g, " ")
    .slice(0, 500_000)
    .trim().toLowerCase();
}

async function readBoundedLegalSourceText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) throw new Error("source body exceeded verification limit");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function retrieveLegalSourceText(
  url: string, domain: string, allowedDomains: readonly string[],
  fetchImpl: typeof fetch = fetch, now = () => new Date(),
): Promise<Retrieval> {
  if (!allowedDomains.includes(domain) || !registeredLegalSourceUrl(url, domain)) return failed("source outside registered jurisdiction");
  try {
    const response = await fetchImpl(url, {
      method: "GET", redirect: "error",
      headers: { Accept: "text/html,application/xhtml+xml,text/plain,application/json", "User-Agent": "TruthWeaver/1.0 legal-source-verifier" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok || response.redirected) {
      await response.body?.cancel().catch(() => {});
      return failed("source fetch failed or redirected: " + response.status);
    }
    const contentType = ((response.headers.get("content-type") || "").split(";")[0] ?? "").trim().toLowerCase();
    if (!["text/html","application/xhtml+xml","text/plain","application/json"].includes(contentType)) {
      await response.body?.cancel().catch(() => {});
      return failed("unsupported content type; no text evidence");
    }
    const bodyText = htmlToSearchText(await readBoundedLegalSourceText(response));
    if (!bodyText) return failed("source returned no usable text");
    return { retrieved: true, retrievalStatus: "usable text retrieved", retrievedAt: now().toISOString(), bodyText };
  } catch {
    // Do not echo network/provider error strings to the user; they may contain
    // URLs or inputs. No successful receipt until the entire body is checked.
    return failed("source fetch or bounded text verification failed");
  }
}

export function hasUsablePrimaryText(sources: readonly Pick<CheckedSource,"retrieved"|"bodyText"|"sourceRole"|"sourceType"|"isOfficial">[]) {
  return sources.some(source => source.retrieved && source.isOfficial && source.bodyText.trim().length > 0 &&
    isPrimaryLaw({source_type: source.sourceType, source_role: source.sourceRole}));
}
export function visibleSource(source: CheckedSource) {
  const { bodyText: _bodyText, ...visible } = source;
  // A model-produced title is not independently established by a fetched URL.
  return { ...visible, title: null };
}
function canonical(url: string) {
  try { const u = new URL(url); u.hash = ""; return u.toString().replace(/\/$/, ""); } catch { return ""; }
}

export function composeUnverifiedResearchFields(input: {
  parsed: LegalNavigatorModelOutput; checked: CheckedSource[];
  jurisdiction: Pick<JurisdictionResolution,"status"|"layers"|"missing">; historical: boolean;
}) {
  const { parsed, jurisdiction, historical } = input;
  const checked = input.checked.filter(s => jurisdiction.layers.includes(s.jurisdiction));
  if (!hasUsablePrimaryText(checked)) return null;
  const byUrl = new Map(checked.map(s => [canonical(s.url), s]));
  const findings = parsed.findings.map(model => {
    const referenced = Array.from(new Set(model.sourceUrls.map(url => byUrl.get(canonical(url))).filter((s): s is CheckedSource => Boolean(s))));
    const { citationVerified, truthState, blockers } = assessNavigatorSourceEvidence({
      sources: referenced, jurisdictionLayers: jurisdiction.layers, citation: model.citation,
      datedVersionRequired: historical, contraryAuthority: model.contraryAuthority,
    });
    if (jurisdiction.status !== "RESOLVED") blockers.push("Governing jurisdiction layers remain incomplete; applicability is unresolved.");
    if (!referenced.length) blockers.push("No model-cited URL matched the live registered source set.");
    const matched = citationVerified ? referenced.find(s => s.retrieved && s.isOfficial &&
      isPrimaryLaw({source_type:s.sourceType,source_role:s.sourceRole}) && citationInRetrievedText(model.citation,s.bodyText)) : undefined;
    // A matching citation is an evidence location, not independent semantic
    // validation of model prose. Never echo an unverified proposition, date,
    // deadline, remedies, or claim of applicability in another response field.
    return {
      proposition: matched ? "Citation located for review; the governing legal proposition is not independently established." : "Legal proposition withheld pending independently retrieved primary-source evidence.",
      explanation: "Use the attached primary source to review the governing text and relevant version. No conclusion about the facts, outcome or deadline has been established.",
      citation: matched ? model.citation : null,
      authorityType: matched?.sourceType ?? "unverified",
      issuingBody: matched?.issuingBody ?? null,
      sourceUrls: referenced.filter(s=>s.retrieved).map(s=>s.url),
      effectiveDate: null, currentnessNote: null,
      contraryAuthority: model.contraryAuthority?.trim() ? "Possible contrary authority remains unresolved." : null,
      truthState, blockers: Array.from(new Set(blockers)), citationVerified: Boolean(matched),
      sources: referenced.map(visibleSource),
    };
  });
  return {
    jurisdictionSummary: "Candidate jurisdiction layers: " + jurisdiction.layers.join(" > ") + ". Scope and applicability remain subject to independent review.",
    issues: [],
    findings,
    missingFacts: jurisdiction.missing,
    procedureAndDeadlines: ["Procedural requirements and deadlines require independently verified governing authority and the relevant date."],
    options: ["Review the official sources before drawing conclusions or acting."],
    nextResearch: ["Obtain the authoritative text and version; confirm governing jurisdiction, contrary authority, applicability, and relevant facts."],
  };
}

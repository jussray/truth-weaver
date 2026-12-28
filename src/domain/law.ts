/**
 * COUNSEL domain rules.
 *
 * Foundational invariant: governing law is the authority. Model output,
 * summaries, books, blogs, vendor pages, user preference and confidence never
 * outrank governing law. These rules are pure functions so the guard can be
 * tested without the UI or the database.
 */

export const TRUTH_STATES = [
  "VERIFIED LAW",
  "SUPPORTED",
  "ALLEGED FACT",
  "INFERRED",
  "CONTRADICTED",
  "STALE",
  "JURISDICTION UNKNOWN",
  "UNVERIFIED LAW",
  "NOT APPLICABLE",
] as const;

export type TruthState = (typeof TRUTH_STATES)[number];

export const TRUTH_STATE_MEANING: Record<TruthState, string> = {
  "VERIFIED LAW": "Primary law located, jurisdiction resolved, citation recorded, official or authentic source confirmed, currentness checked.",
  SUPPORTED: "Backed by sources, but not established as governing law.",
  "ALLEGED FACT": "Asserted by a party. Not law, not yet evidenced.",
  INFERRED: "Reasoning-derived. Carries no legal authority on its own.",
  CONTRADICTED: "Contrary authority or evidence is on the record.",
  STALE: "Was supported once; currentness has lapsed or as-of date has passed.",
  "JURISDICTION UNKNOWN": "Governing jurisdiction is unresolved. Fails closed.",
  "UNVERIFIED LAW": "Stated as law without qualifying primary-law evidence.",
  "NOT APPLICABLE": "Out of scope for this issue as framed.",
};

/** Source roles. Authority weight itself is stored per jurisdiction and source. */
export const SOURCE_ROLES = ["primary", "secondary", "discovery"] as const;
export type SourceRole = (typeof SOURCE_ROLES)[number];

/**
 * Source classes a governing system may treat as primary law. This is a list of
 * candidate classes, NOT a universal hierarchy. Precedential weight is stored
 * per jurisdiction and per source in `legal_sources.authority_weight`.
 */
export const PRIMARY_LAW_SOURCE_TYPES = [
  "constitution",
  "statute_code",
  "enacted_act",
  "regulation",
  "gazette",
  "judicial_decision",
  "treaty",
  "ordinance",
  "court_rule",
  "administrative_order",
  "jurisdiction_defined_authority",
] as const;

export const SECONDARY_SOURCE_TYPES = [
  "treatise",
  "hornbook",
  "practice_guide",
  "restatement",
  "encyclopedia",
  "law_review",
  "commentary",
  "historical",
  "book",
] as const;

export const SOURCE_TYPES = [
  ...PRIMARY_LAW_SOURCE_TYPES,
  ...SECONDARY_SOURCE_TYPES,
  "research_guide",
  "digital_collection",
  "source_family",
  "other",
] as const;

export const JURISDICTION_LAYERS = [
  "international",
  "supranational",
  "country",
  "state",
  "territory",
  "tribal",
  "county",
  "municipal",
  "court",
  "custom",
] as const;
export type JurisdictionLayer = (typeof JURISDICTION_LAYERS)[number];

export const INTEGRATION_STATUSES = [
  "implemented_adapter",
  "linked_source_family",
  "not_yet_integrated",
] as const;
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number];

export const INTEGRATION_STATUS_LABEL: Record<IntegrationStatus, string> = {
  implemented_adapter: "IMPLEMENTED SOURCE ADAPTER",
  linked_source_family: "LINKED SOURCE FAMILY",
  not_yet_integrated: "NOT YET INTEGRATED",
};

export const LEGAL_AREAS = [
  "constitutional", "criminal", "civil procedure", "contracts", "torts",
  "property / land", "housing / landlord-tenant", "family", "juvenile",
  "probate / estates", "tax", "employment / labor", "business / corporate",
  "securities", "antitrust", "consumer", "credit / debt", "bankruptcy",
  "administrative", "immigration", "intellectual property", "privacy / data",
  "cyber", "education", "health", "environmental", "energy", "transportation",
  "insurance", "benefits", "municipal / local government", "tribal / Indigenous",
  "international", "human rights", "military", "maritime / admiralty",
  "election", "evidence", "appellate", "remedies", "other / custom",
] as const;

export type AuthorityClass = "PRIMARY LAW" | "SECONDARY" | "DISCOVERY";

export type SourceLike = {
  id?: string;
  source_type: string;
  source_role: string;
  is_official?: boolean | null;
  is_authentic?: boolean | null;
  jurisdiction_id?: string | null;
};

/** A source counts as primary law only if its role AND its class both say so. */
export function isPrimaryLaw(source: SourceLike): boolean {
  return (
    source.source_role === "primary" &&
    (PRIMARY_LAW_SOURCE_TYPES as readonly string[]).includes(source.source_type)
  );
}

export function classifyAuthority(source: SourceLike): AuthorityClass {
  if (isPrimaryLaw(source)) return "PRIMARY LAW";
  if (source.source_role === "discovery") return "DISCOVERY";
  return "SECONDARY";
}

export type FindingContext = {
  jurisdictionId: string | null | undefined;
  sources: SourceLike[];
  contrarySources?: SourceLike[];
  citation?: string | null;
  /** Whether the official / authentic status of the primary source has actually been checked. */
  officialStatusKnown?: boolean;
  currentnessCheckedAt?: string | null;
  asOfDate?: string | null;
  now?: Date;
  /** Trusted verifier-only evidence, never a manual checkbox or model assertion. */
  independentPrimaryEvidence?: { sourceId: string; jurisdictionId: string; citation: string; currentnessCheckedAt: string; asOfDate: string }[];
};

export type GuardResult = {
  allowed: boolean;
  /** State the finding is forced to when VERIFIED LAW is not earned. */
  resolvedState: TruthState;
  blockers: string[];
};

/**
 * The VERIFIED LAW guard. A finding reaches VERIFIED LAW only when a qualifying
 * primary source is present, the jurisdiction is resolved, a citation exists,
 * official/authentic status has been checked, at least one attached primary-law
 * source is confirmed official or authentic, and currentness has been checked.
 * A secondary, discovery, or known-inauthentic source can never produce VERIFIED LAW.
 */
export function evaluateVerifiedLaw(ctx: FindingContext): GuardResult {
  const blockers: string[] = [];
  const primary = ctx.sources.filter(isPrimaryLaw);
  const confirmedPrimary = primary.filter(
    (source) => (source.is_official === true || source.is_authentic === true) && source.jurisdiction_id === ctx.jurisdictionId,
  );
  const checkedAt = Date.parse(ctx.currentnessCheckedAt ?? "");
  const now = ctx.now ?? new Date();
  const validCurrentness = Number.isFinite(checkedAt) && checkedAt <= now.getTime();
  const proofDate = ctx.asOfDate || (validCurrentness ? new Date(checkedAt).toISOString().slice(0, 10) : "");
  const proofDay = new Date(proofDate + "T00:00:00.000Z");
  const validProofDate = /^\d{4}-\d{2}-\d{2}$/.test(proofDate) && Number.isFinite(proofDay.getTime()) &&
    proofDay.toISOString().slice(0, 10) === proofDate &&
    proofDate <= now.toISOString().slice(0, 10) &&
    (ctx.asOfDate || proofDate === now.toISOString().slice(0, 10));
  const proofBound = validProofDate && confirmedPrimary.some(source => source.id && ctx.independentPrimaryEvidence?.some(proof =>
    proof.sourceId === source.id && proof.jurisdictionId === ctx.jurisdictionId &&
    proof.citation.trim() === ctx.citation?.trim() && proof.currentnessCheckedAt === ctx.currentnessCheckedAt &&
    proof.asOfDate === proofDate
  ));

  if (!ctx.jurisdictionId) blockers.push("Jurisdiction is unresolved.");
  if (primary.length === 0) blockers.push("No qualifying primary-law source is attached.");
  if (!ctx.citation || ctx.citation.trim() === "") blockers.push("No citation or official identifier recorded.");
  if (ctx.officialStatusKnown !== true) {
    blockers.push("Official / authentic status of the primary source is not known.");
  } else if (primary.length > 0 && confirmedPrimary.length === 0) {
    blockers.push("No attached primary-law source is confirmed official or authentic.");
  }
  if (!validCurrentness) blockers.push("Currentness / as-of status has not been checked.");
  if (ctx.contrarySources?.length) blockers.push("Contrary authority is unresolved.");
  if (!proofBound) blockers.push("No independently verified primary-source evidence is bound to this jurisdiction, citation and date.");

  if (blockers.length === 0) {
    return { allowed: true, resolvedState: "VERIFIED LAW", blockers: [] };
  }

  let resolvedState: TruthState;
  if (!ctx.jurisdictionId) {
    resolvedState = "JURISDICTION UNKNOWN";
  } else if (primary.length === 0) {
    resolvedState = ctx.sources.length > 0 ? "SUPPORTED" : "UNVERIFIED LAW";
  } else {
    resolvedState = "UNVERIFIED LAW";
  }

  return { allowed: false, resolvedState, blockers };
}

/**
 * Applies the guard to a requested truth state. Any state other than
 * VERIFIED LAW passes through unchanged; VERIFIED LAW must be earned.
 */
export function resolveTruthState(requested: TruthState, ctx: FindingContext): GuardResult {
  if (requested !== "VERIFIED LAW") {
    return { allowed: true, resolvedState: requested, blockers: [] };
  }
  return evaluateVerifiedLaw(ctx);
}

/** Mixed named governing systems need separate scoped research, not first-match precedence. */
export function hasConflictingJurisdictionHints(place: string): boolean {
  const groups = [
    /philadelphia|pennsylvania|\bpa\b|united states|\bu\.?s\.?\b/i,
    /nigeria/i, /thailand/i, /canada/i,
    /united kingdom|\buk\b|england|wales|scotland|northern ireland/i,
    /european union|\beu\b/i,
  ];
  return groups.filter(pattern => pattern.test(place)).length > 1;
}

/** A source link is eligible only on the explicitly registered HTTPS host.
 * Do not trust arbitrary subdomains, credentials, custom ports or redirects. */
export function registeredLegalSourceUrl(url: string, domain: string): boolean {
  try {
    const candidate = new URL(url);
    return candidate.protocol === "https:" && !candidate.username && !candidate.password &&
      !candidate.port && (candidate.hostname === domain || candidate.hostname === "www." + domain);
  } catch { return false; }
}

/** Any dated question other than today's requires version-specific evidence.
 * Invalid/future dates are unresolved, not an excuse to use today's text. */
export function datedLawVersionRequired(eventDate: string, asOfDate: string, now = new Date()): boolean {
  const today = now.toISOString().slice(0, 10);
  return [eventDate, asOfDate].filter(Boolean).some(date => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return true;
    const parsed = new Date(date + "T00:00:00.000Z");
    return !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || date !== today;
  });
}

function citationTokens(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
export function citationInRetrievedText(citation: string | null, bodyText: string): boolean {
  if (!citation || !bodyText) return false;
  const normalized = citationTokens(citation);
  if (normalized.split(" ").length < 2) return false;
  return (" " + citationTokens(bodyText) + " ").includes(" " + normalized + " ");
}

export type NavigatorEvidenceSource = {
  sourceType: string; sourceRole: string; jurisdiction: string; isOfficial: boolean;
  retrieved: boolean; currentText: boolean; bodyText: string;
};

/** Citation/current-text evidence belongs to the same independently retrieved
 * in-jurisdiction primary source. It supports research, not a model's legal
 * interpretation or applicability determination. */
export function assessNavigatorSourceEvidence(input: {
  sources: readonly NavigatorEvidenceSource[];
  jurisdictionLayers: readonly string[];
  citation: string | null;
  datedVersionRequired: boolean;
  contraryAuthority: string | null;
}) {
  const matches = input.sources.filter(source => source.retrieved && source.isOfficial &&
    input.jurisdictionLayers.includes(source.jurisdiction) &&
    isPrimaryLaw({ source_type: source.sourceType, source_role: source.sourceRole }) &&
    citationInRetrievedText(input.citation, source.bodyText));
  const citationVerified = matches.length > 0;
  const blockers: string[] = [];
  let truthState: TruthState = "UNVERIFIED LAW";
  if (!citationVerified) blockers.push("No independently retrieved primary source in the requested jurisdiction contains the complete citation.");
  else {
    truthState = "SUPPORTED";
    if (!matches.some(source => source.currentText)) blockers.push("The matching primary source is not a registered current-text source.");
    blockers.push("A matched citation does not independently establish the governing proposition, applicability, amendments, exceptions, or current legal effect.");
  }
  if (input.datedVersionRequired) {
    truthState = citationVerified ? "STALE" : "UNVERIFIED LAW";
    blockers.push("The requested date or legal version is unresolved; today's text cannot verify law on that date.");
  }
  if (input.contraryAuthority?.trim()) {
    truthState = "UNVERIFIED LAW";
    blockers.push("Contrary or superseding authority is reported or unresolved; independently reconcile it before promoting the proposition.");
  }
  return { truthState, citationVerified, blockers };
}

export const RED_TEAM_CATEGORIES = [
  { category: "contrary_authority", prompt: "What contrary or conflicting authority exists in this jurisdiction?" },
  { category: "jurisdiction_problem", prompt: "Is the jurisdiction wrong, unresolved, or is another layer controlling?" },
  { category: "superseding_law", prompt: "Has the cited law been amended, repealed, preempted or superseded?" },
  { category: "exception", prompt: "What statutory or judicial exception removes this position from the rule?" },
  { category: "procedural_bar", prompt: "What procedural bar applies: limitations, exhaustion, standing, immunity, notice, forum?" },
  { category: "missing_element", prompt: "Which required element currently has no evidence behind it?" },
  { category: "currentness", prompt: "Is the as-of date correct, and was the source checked for currentness?" },
  { category: "authenticity", prompt: "Is the text official / authentic, or a secondary reproduction?" },
] as const;

export const WORKFLOW_STEPS = [
  "ISSUE", "FACTS", "JURISDICTION", "GOVERNING LAW", "ELEMENTS / RULES",
  "EVIDENCE", "REMEDIES & DEFENSES", "PROCEDURE & DEADLINES",
  "CONTRARY AUTHORITY", "OPTIONS",
] as const;

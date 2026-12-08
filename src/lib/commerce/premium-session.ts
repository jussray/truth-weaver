import type { NoticeAnalyzerInput } from "../notice-analyzer";
import {
  cleanPremiumContextNote,
  decidePremiumAccess,
  premiumRoundsRemaining,
  PREMIUM_MAX_ROUNDS,
  type PremiumEntitlement,
} from "./premium-entitlement";
import {
  buildConsolidatedPremiumReport,
  PREMIUM_CONSOLIDATED_HEADER,
  PREMIUM_REPORT_HEADER,
  type PremiumProvenanceEntry,
  type PremiumRoundInputDescriptor,
} from "./premium-report";
import { NOTICE_VARIANTS, type PaymentProofDecision } from "./shopify-order-proof";
import { SNAPSHOT_MAX_BYTES, SNAPSHOT_REPORT_BUCKET } from "./snapshot-report-access";
import type { CustomerBinding } from "./snapshot-entitlement";

/** Binding as read from the server-owned bindings table (mirrors DeepDiveBinding). */
export type PremiumBinding = CustomerBinding & { verificationMethod: string };

/**
 * Premium report keys are server-owned opaque .txt paths, never client
 * input. Same discipline as safeDeepDiveKey: reject traversal, URLs,
 * encoded separators, control characters and non-text objects.
 */
export function safePremiumKey(key: string): boolean {
  return key.length >= 12 && key.length <= 512 &&
    /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.txt$/.test(key);
}

export type PremiumReportScope = "round" | "consolidated";

export type PremiumReportLocation = {
  authUserId: string;
  orderId: string;
  version: number;
  scope: PremiumReportScope;
  /** For scope "round": the round exported. For "consolidated": rounds covered through. */
  round: number;
  key: string;
  mediaType: string;
};

export type PremiumReportSelector =
  | { scope: "round"; round: number }
  | { scope: "consolidated" };

/**
 * Premium delivery orchestration. Pure, port-driven, fail-closed — the
 * same discipline as the Deep Dive session:
 * - every input comes from server-owned state, never the request body
 * - payment is re-verified fresh before a round is claimed, and again
 *   before its output is recorded or any bytes are released
 * - a claimed round slot is durable: a provider failure after the claim
 *   consumes the round (mirrors the Deep Dive follow-up reservation rule)
 * - the round's provenance INPUT is recorded before the paid AI call, so
 *   the trail shows the attempt even when generation never completes
 * - report bytes move in memory only, never as signed or reusable URLs
 */
type GatePorts = {
  authenticate(token: string): Promise<string | null>;
  binding(userId: string): Promise<PremiumBinding | null>;
  entitlement(userId: string, orderId: string): Promise<PremiumEntitlement | null>;
  verifyPayment(orderId: string, customerId: string): Promise<PaymentProofDecision>;
};

const VALID_ORDER = /^gid:\/\/shopify\/Order\/[1-9][0-9]*$/;
const VALID_USER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_CUSTOMER = /^gid:\/\/shopify\/Customer\/[1-9][0-9]*$/;

export async function verifyPremiumSessionAccess(
  token: string,
  orderId: string,
  ports: GatePorts,
  now: Date,
): Promise<{ userId: string; binding: PremiumBinding } | null> {
  if (!token || token.length > 8192 || !VALID_ORDER.test(orderId)) return null;
  const userId = await ports.authenticate(token);
  if (!userId || !VALID_USER.test(userId)) return null;
  const binding = await ports.binding(userId);
  if (!binding || binding.authUserId !== userId || !VALID_CUSTOMER.test(binding.shopifyCustomerId)) return null;
  const entitlement = await ports.entitlement(userId, orderId);
  if (!entitlement || entitlement.authUserId !== userId || entitlement.orderId !== orderId) return null;
  const proof = await ports.verifyPayment(orderId, binding.shopifyCustomerId);
  if (!decidePremiumAccess({ authUserId: userId, binding, entitlement, proof, now }).access) return null;
  return { userId, binding };
}

function descriptorFor(notice: NoticeAnalyzerInput, contextNote: string | null): PremiumRoundInputDescriptor {
  return {
    documentTitle: notice.documentTitle ?? "",
    documentType: notice.documentType ?? "",
    issuer: notice.issuer ?? "",
    receivedDate: notice.receivedDate ?? "",
    jurisdictionType: notice.jurisdictionType ?? "",
    jurisdictionDetail: notice.jurisdictionDetail ?? "",
    contextNote,
    textChars: notice.noticeText.length,
  };
}

/* ---------- Multi-round flow ---------- */

export type PremiumRoundDependencies = GatePorts & {
  storageReady(): Promise<boolean>;
  /** Atomic durable claim: > 0 claimed round, 0 bound exhausted, -1 no live entitlement. */
  claimRound(userId: string, orderId: string): Promise<number>;
  /** Append-only provenance input entry for the claimed round. */
  recordProvenanceInput(
    userId: string, orderId: string, round: number, descriptor: PremiumRoundInputDescriptor,
  ): Promise<boolean>;
  generateRoundReport(
    notice: NoticeAnalyzerInput, round: number, contextNote: string | null,
  ): Promise<{ content: string; generatedAt: string } | null>;
  /** Persists the round row, its provenance output entry and its report location. Returns the assigned report version. */
  saveRound(
    userId: string,
    orderId: string,
    record: {
      round: number;
      descriptor: PremiumRoundInputDescriptor;
      generatedAt: string;
      reportContent: string;
    },
  ): Promise<number | null>;
  now(): Date;
};

export type PremiumRoundResult =
  | { state: "completed"; round: number; remaining: number; reportVersion: number }
  | { state: "exhausted" }
  | { state: "unavailable" };

const ROUND_DENIED: PremiumRoundResult = { state: "unavailable" };

/**
 * One Premium analysis round. The slot is claimed atomically BEFORE the
 * paid AI call and the provenance input is recorded immediately after the
 * claim; if the provider fails later, the round stays consumed and the
 * trail shows an input with no output — the same durable-reservation rule
 * as Deep Dive follow-ups.
 */
export async function runPremiumRound(
  token: string,
  orderId: string,
  input: { notice: NoticeAnalyzerInput; contextNote?: string | null },
  deps: PremiumRoundDependencies,
): Promise<PremiumRoundResult> {
  const rawNote = input?.contextNote;
  const contextNote = cleanPremiumContextNote(rawNote);
  if (typeof rawNote === "string" && rawNote.replace(/\p{Cc}+/gu, " ").trim().length > 0 && contextNote === null) {
    return ROUND_DENIED;
  }
  if (!token || token.length > 8192 || !VALID_ORDER.test(orderId)) return ROUND_DENIED;
  try {
    const gate = await verifyPremiumSessionAccess(token, orderId, deps, deps.now());
    if (!gate) return ROUND_DENIED;
    const { userId, binding } = gate;
    if (!await deps.storageReady()) return ROUND_DENIED;

    const round = await deps.claimRound(userId, orderId);
    if (round === 0) return { state: "exhausted" };
    if (!Number.isSafeInteger(round) || round < 1 || round > PREMIUM_MAX_ROUNDS) return ROUND_DENIED;

    const descriptor = descriptorFor(input.notice, contextNote);
    if (!await deps.recordProvenanceInput(userId, orderId, round, descriptor)) return ROUND_DENIED;

    const generated = await deps.generateRoundReport(input.notice, round, contextNote);
    if (!generated || !generated.content.startsWith(PREMIUM_REPORT_HEADER + "\n") ||
      !generated.content.includes("NON-AUTHORIZING") ||
      new TextEncoder().encode(generated.content).byteLength > SNAPSHOT_MAX_BYTES) return ROUND_DENIED;

    // Revocation/expiry may change while AI is generating; re-read the grant.
    const freshEntitlement = await deps.entitlement(userId, orderId);
    const refreshed = await deps.verifyPayment(orderId, binding.shopifyCustomerId);
    if (!decidePremiumAccess({ authUserId: userId, binding, entitlement: freshEntitlement, proof: refreshed, now: deps.now() }).access) return ROUND_DENIED;

    const reportVersion = await deps.saveRound(userId, orderId, {
      round,
      descriptor,
      generatedAt: generated.generatedAt,
      reportContent: generated.content,
    });
    if (reportVersion === null) return ROUND_DENIED;
    return {
      state: "completed",
      round,
      remaining: premiumRoundsRemaining(round),
      reportVersion,
    };
  } catch {
    // Neither legal notice text nor provider exceptions are disclosed to browser.
    return ROUND_DENIED;
  }
}

/* ---------- Consolidated export ---------- */

export type PremiumConsolidatedDependencies = GatePorts & {
  completedRounds(userId: string, orderId: string): Promise<number[]>;
  roundLocation(userId: string, orderId: string, round: number): Promise<PremiumReportLocation | null>;
  latestConsolidated(userId: string, orderId: string): Promise<PremiumReportLocation | null>;
  latestLocation(userId: string, orderId: string): Promise<PremiumReportLocation | null>;
  readReportContent(location: PremiumReportLocation): Promise<string | null>;
  provenance(userId: string, orderId: string): Promise<PremiumProvenanceEntry[]>;
  saveConsolidated(
    userId: string, orderId: string, content: string, roundsThrough: number, version: number,
  ): Promise<boolean>;
  now(): Date;
};

export type PremiumConsolidatedResult =
  | { state: "updated"; version: number }
  | { state: "already_current"; version: number }
  | { state: "unavailable" };

const CONSOLIDATED_DENIED: PremiumConsolidatedResult = { state: "unavailable" };

/**
 * Rebuilds the consolidated export from the completed per-round reports
 * plus the full provenance trail, stored as the next location version.
 * Older versions are kept; access always serves the highest version. An
 * exhausted round bound never blocks the export — the bound limits
 * rounds, not delivery of what was already produced.
 */
export async function refreshPremiumConsolidatedReport(
  token: string,
  orderId: string,
  deps: PremiumConsolidatedDependencies,
): Promise<PremiumConsolidatedResult> {
  if (!token || token.length > 8192 || !VALID_ORDER.test(orderId)) return CONSOLIDATED_DENIED;
  try {
    const gate = await verifyPremiumSessionAccess(token, orderId, deps, deps.now());
    if (!gate) return CONSOLIDATED_DENIED;
    const { userId } = gate;

    const rounds = await deps.completedRounds(userId, orderId);
    const through = rounds.reduce((max, round) => Math.max(max, round), 0);
    if (through < 1) return CONSOLIDATED_DENIED;

    const current = await deps.latestConsolidated(userId, orderId);
    if (current && current.round >= through) return { state: "already_current", version: current.version };

    const roundReports: { round: number; content: string }[] = [];
    for (const round of [...rounds].sort((a, b) => a - b)) {
      const location = await deps.roundLocation(userId, orderId, round);
      if (!location || location.authUserId !== userId || location.orderId !== orderId ||
          location.scope !== "round" || location.round !== round) return CONSOLIDATED_DENIED;
      const content = await deps.readReportContent(location);
      if (!content) return CONSOLIDATED_DENIED;
      roundReports.push({ round, content });
    }
    const provenance = await deps.provenance(userId, orderId);
    const built = buildConsolidatedPremiumReport(roundReports, provenance, deps.now());
    if (!built || new TextEncoder().encode(built).byteLength > SNAPSHOT_MAX_BYTES) return CONSOLIDATED_DENIED;

    const latest = await deps.latestLocation(userId, orderId);
    const version = (latest?.version ?? 0) + 1;
    if (!await deps.saveConsolidated(userId, orderId, built, through, version)) return CONSOLIDATED_DENIED;
    return { state: "updated", version };
  } catch {
    return CONSOLIDATED_DENIED;
  }
}

/* ---------- Gated access to a stored export (mirrors accessDeepDiveReport) ---------- */

export interface PremiumReportPorts {
  authenticate(token: string): Promise<string | null>;
  binding(userId: string): Promise<PremiumBinding | null>;
  entitlement(userId: string, orderId: string): Promise<(PremiumEntitlement & { variantId: string }) | null>;
  reportLocation(userId: string, orderId: string, selector: PremiumReportSelector): Promise<PremiumReportLocation | null>;
  verify(orderId: string, customerId: string): Promise<PaymentProofDecision>;
  privateBucket(): Promise<boolean>;
  object(key: string): Promise<{ bucketId: string; contentType: string; size: number } | null>;
  download(key: string): Promise<Blob | null>;
}

export type PremiumAccessResult =
  | {
      state: "ready";
      base64: string;
      mediaType: "text/plain;charset=utf-8";
      version: number;
      scope: PremiumReportScope;
      round: number;
    }
  | { state: "not_authenticated" | "not_available" };

/** All ports are server-owned. Isolated tests never create purchases or URLs. */
export async function accessPremiumReport(
  token: string,
  orderId: string,
  selector: PremiumReportSelector,
  ports: PremiumReportPorts,
  clock: Date | (() => Date) = () => new Date(),
): Promise<PremiumAccessResult> {
  const denied = { state: "not_available" } as const;
  const readTime = () => clock instanceof Date ? clock : clock();
  const now = readTime();
  if (!token || token.length > 8192) return { state: "not_authenticated" };
  if (selector.scope === "round" &&
      (!Number.isSafeInteger(selector.round) || selector.round < 1 || selector.round > PREMIUM_MAX_ROUNDS)) return denied;
  try {
    const userId = await ports.authenticate(token);
    if (!userId) return { state: "not_authenticated" };
    if (!VALID_ORDER.test(orderId)) return denied;
    const binding = await ports.binding(userId);
    if (!binding || binding.authUserId !== userId ||
        binding.verificationMethod !== "verified_customer_account" ||
        !VALID_CUSTOMER.test(binding.shopifyCustomerId) ||
        !Number.isFinite(Date.parse(binding.verifiedAt)) || Date.parse(binding.verifiedAt) > now.getTime()) return denied;
    const entitlement = await ports.entitlement(userId, orderId);
    if (!entitlement || entitlement.orderId !== orderId || entitlement.authUserId !== userId ||
        entitlement.variantId !== NOTICE_VARIANTS.premium) return denied;
    const proof = await ports.verify(orderId, binding.shopifyCustomerId);
    const gate = decidePremiumAccess({ authUserId: userId, binding, entitlement, proof, now });
    if (!gate.access || gate.orderId !== orderId || !proof.granted || proof.variantId !== entitlement.variantId) return denied;
    const report = await ports.reportLocation(userId, orderId, selector);
    if (!report || report.authUserId !== userId || report.orderId !== orderId ||
        report.scope !== selector.scope ||
        (selector.scope === "round" && report.round !== selector.round) ||
        report.mediaType !== "text/plain;charset=utf-8" || !safePremiumKey(report.key)) return denied;
    if (!await ports.privateBucket()) return denied;
    const object = await ports.object(report.key);
    if (!object || object.bucketId !== SNAPSHOT_REPORT_BUCKET || object.contentType !== "text/plain;charset=utf-8" ||
        !Number.isSafeInteger(object.size) || object.size <= 0 || object.size > SNAPSHOT_MAX_BYTES) return denied;
    // Re-read mutable access immediately before the private read.
    const current = await ports.entitlement(userId, orderId);
    if (!current || current.variantId !== entitlement.variantId ||
        !decidePremiumAccess({ authUserId: userId, binding, entitlement: current, proof, now: readTime() }).access) return denied;
    const blob = await ports.download(report.key);
    if (!blob || blob.size <= 0 || blob.size > SNAPSHOT_MAX_BYTES) return denied;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length > SNAPSHOT_MAX_BYTES) return denied;
    const text = new TextDecoder().decode(bytes);
    const expectedHeader = selector.scope === "round" ? PREMIUM_REPORT_HEADER : PREMIUM_CONSOLIDATED_HEADER;
    if (!text.startsWith(expectedHeader + "\n") || !text.includes("NON-AUTHORIZING")) return denied;
    // Recheck access after IO; return bounded in-memory data, never a reusable URL.
    const final = await ports.entitlement(userId, orderId);
    if (!final || final.variantId !== entitlement.variantId ||
        !decidePremiumAccess({ authUserId: userId, binding, entitlement: final, proof, now: readTime() }).access) return denied;
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return {
      state: "ready",
      base64: btoa(binary),
      mediaType: "text/plain;charset=utf-8",
      version: report.version,
      scope: report.scope,
      round: report.round,
    };
  } catch {
    // No tokens, keys, signed URLs or provider error bodies enter logs/responses.
    return denied;
  }
}

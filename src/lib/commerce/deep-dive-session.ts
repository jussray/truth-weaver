import type { NoticeAnalyzerInput } from "../notice-analyzer";
import {
  decideDeepDiveAccess,
  DEEP_DIVE_MAX_FOLLOWUPS,
  type DeepDiveEntitlement,
} from "./deep-dive-entitlement";
import { buildUpdatedDeepDiveReport, DEEP_DIVE_REPORT_HEADER, type DeepDiveFollowUp } from "./deep-dive-report";
import { cleanDeepDiveQuestion, type DeepDiveFollowUpAnswer } from "./deep-dive-followup";
import { NOTICE_VARIANTS, type PaymentProofDecision } from "./shopify-order-proof";
import { SNAPSHOT_MAX_BYTES, SNAPSHOT_REPORT_BUCKET } from "./snapshot-report-access";
import type { CustomerBinding } from "./snapshot-entitlement";

/** Binding as read from the server-owned bindings table (mirrors ReportBinding). */
export type DeepDiveBinding = CustomerBinding & { verificationMethod: string };

/**
 * Deep Dive report keys are server-owned opaque .txt paths, never client
 * input. Same discipline as safeSnapshotKey, for the text report objects:
 * reject traversal, URLs, encoded separators, control characters and
 * non-text objects.
 */
export function safeDeepDiveKey(key: string): boolean {
  return key.length >= 12 && key.length <= 512 &&
    /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.txt$/.test(key);
}

/**
 * Deep Dive delivery orchestration. Pure, port-driven, fail-closed — the
 * same discipline as the Snapshot write/access paths:
 * - every input comes from server-owned state, never the request body
 * - payment is re-verified fresh before generation, before a follow-up
 *   answer is produced, and again before bytes are released
 * - a claimed follow-up slot is durable: a provider failure after the claim
 *   consumes the slot (mirrors the Snapshot generation reservation rule)
 * - report bytes move in memory only, never as signed or reusable URLs
 */
export type DeepDiveReportLocation = {
  authUserId: string;
  orderId: string;
  version: number;
  followupsThrough: number;
  key: string;
  mediaType: string;
};

const VALID_ORDER = /^gid:\/\/shopify\/Order\/[1-9][0-9]*$/;
const VALID_USER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_CUSTOMER = /^gid:\/\/shopify\/Customer\/[1-9][0-9]*$/;

type GatePorts = {
  authenticate(token: string): Promise<string | null>;
  binding(userId: string): Promise<DeepDiveBinding | null>;
  entitlement(userId: string, orderId: string): Promise<DeepDiveEntitlement | null>;
  verifyPayment(orderId: string, customerId: string): Promise<PaymentProofDecision>;
};

export async function verifyDeepDiveSessionAccess(
  token: string,
  orderId: string,
  ports: GatePorts,
  now: Date,
): Promise<{ userId: string; binding: DeepDiveBinding } | null> {
  if (!token || token.length > 8192 || !VALID_ORDER.test(orderId)) return null;
  const userId = await ports.authenticate(token);
  if (!userId || !VALID_USER.test(userId)) return null;
  const binding = await ports.binding(userId);
  if (!binding || binding.authUserId !== userId || !VALID_CUSTOMER.test(binding.shopifyCustomerId)) return null;
  const entitlement = await ports.entitlement(userId, orderId);
  if (!entitlement || entitlement.authUserId !== userId || entitlement.orderId !== orderId) return null;
  const proof = await ports.verifyPayment(orderId, binding.shopifyCustomerId);
  if (!decideDeepDiveAccess({ authUserId: userId, binding, entitlement, proof, now }).access) return null;
  return { userId, binding };
}

/* ---------- Base report preparation (mirrors prepareOwnedSnapshotReport) ---------- */

export type DeepDiveReportWriteDependencies = GatePorts & {
  hasReport(userId: string, orderId: string): Promise<boolean>;
  /** Atomically claims the order before any paid AI call. Only one caller may win. */
  reserveReport(userId: string, orderId: string): Promise<boolean>;
  /** Records a failed attempt without reopening the durable reservation. */
  recordFailedAttempt(userId: string, orderId: string): Promise<void>;
  storageReady(): Promise<boolean>;
  generateReport(notice: NoticeAnalyzerInput): Promise<string | null>;
  saveReport(userId: string, orderId: string, reportContent: string): Promise<boolean>;
  now(): Date;
};

export type DeepDiveReportWriteResult =
  | { state: "created" | "already_ready" }
  | { state: "unavailable" };

const WRITE_DENIED: DeepDiveReportWriteResult = { state: "unavailable" };

/**
 * Verifies payment *before* using paid AI and *again* immediately before
 * upload. No checkout redirect, customer ID, authority verdict, report body
 * or storage path from the browser can satisfy a grant. Provider failures
 * fail closed.
 */
export async function prepareOwnedDeepDiveReport(
  token: string,
  orderId: string,
  notice: NoticeAnalyzerInput,
  deps: DeepDiveReportWriteDependencies,
): Promise<DeepDiveReportWriteResult> {
  if (!token || token.length > 8192 || !VALID_ORDER.test(orderId)) return WRITE_DENIED;
  try {
    const gate = await verifyDeepDiveSessionAccess(token, orderId, deps, deps.now());
    if (!gate) return WRITE_DENIED;
    const { userId, binding } = gate;
    if (!await deps.storageReady()) return WRITE_DENIED;
    if (await deps.hasReport(userId, orderId)) return { state: "already_ready" };
    if (!await deps.reserveReport(userId, orderId)) return WRITE_DENIED;

    let saved = false;
    try {
      const report = await deps.generateReport(notice);
      if (!report || !report.startsWith(DEEP_DIVE_REPORT_HEADER + "\n") ||
        !report.includes("NON-AUTHORIZING") ||
        new TextEncoder().encode(report).byteLength > SNAPSHOT_MAX_BYTES) return WRITE_DENIED;

      // Revocation/expiry may change while AI is generating; re-read the grant.
      const freshEntitlement = await deps.entitlement(userId, orderId);
      const refreshed = await deps.verifyPayment(orderId, binding.shopifyCustomerId);
      if (!decideDeepDiveAccess({ authUserId: userId, binding, entitlement: freshEntitlement, proof: refreshed, now: deps.now() }).access) return WRITE_DENIED;
      if (await deps.saveReport(userId, orderId, report)) { saved = true; return { state: "created" }; }
      return WRITE_DENIED;
    } finally {
      if (!saved) await deps.recordFailedAttempt(userId, orderId);
    }
  } catch {
    // Neither legal notice text nor provider exceptions are disclosed to browser.
    return WRITE_DENIED;
  }
}

/* ---------- Bounded follow-up session ---------- */

export type DeepDiveSessionDependencies = GatePorts & {
  latestReport(userId: string, orderId: string): Promise<DeepDiveReportLocation | null>;
  readReportContent(location: DeepDiveReportLocation): Promise<string | null>;
  /** Atomic durable claim: > 0 claimed sequence, 0 bound exhausted, -1 no live entitlement. */
  claimFollowUp(userId: string, orderId: string): Promise<number>;
  followUps(userId: string, orderId: string): Promise<DeepDiveFollowUp[]>;
  answerFollowUp(context: {
    reportContent: string;
    priorFollowUps: DeepDiveFollowUp[];
    question: string;
  }): Promise<DeepDiveFollowUpAnswer | null>;
  saveFollowUp(userId: string, orderId: string, followUp: DeepDiveFollowUp): Promise<boolean>;
  now(): Date;
};

export type DeepDiveFollowUpResult =
  | { state: "answered"; sequence: number; remaining: number; answer: DeepDiveFollowUpAnswer }
  | { state: "exhausted" }
  | { state: "unavailable" };

const FOLLOWUP_DENIED: DeepDiveFollowUpResult = { state: "unavailable" };

/**
 * One follow-up question against the buyer's own Deep Dive report. The slot
 * is claimed atomically BEFORE the paid AI call; if the provider fails after
 * the claim, the slot stays consumed and no answer is recorded — the same
 * durable-reservation rule as Snapshot report generation.
 */
export async function askDeepDiveFollowUp(
  token: string,
  orderId: string,
  rawQuestion: string,
  deps: DeepDiveSessionDependencies,
): Promise<DeepDiveFollowUpResult> {
  const question = cleanDeepDiveQuestion(rawQuestion);
  if (!question) return FOLLOWUP_DENIED;
  if (!token || token.length > 8192 || !VALID_ORDER.test(orderId)) return FOLLOWUP_DENIED;
  try {
    const gate = await verifyDeepDiveSessionAccess(token, orderId, deps, deps.now());
    if (!gate) return FOLLOWUP_DENIED;
    const { userId, binding } = gate;

    const location = await deps.latestReport(userId, orderId);
    if (!location || location.authUserId !== userId || location.orderId !== orderId) return FOLLOWUP_DENIED;
    const reportContent = await deps.readReportContent(location);
    if (!reportContent || !reportContent.startsWith(DEEP_DIVE_REPORT_HEADER + "\n")) return FOLLOWUP_DENIED;

    const sequence = await deps.claimFollowUp(userId, orderId);
    if (sequence === 0) return { state: "exhausted" };
    if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > DEEP_DIVE_MAX_FOLLOWUPS) return FOLLOWUP_DENIED;

    const priorFollowUps = await deps.followUps(userId, orderId);
    const answer = await deps.answerFollowUp({ reportContent, priorFollowUps, question });
    if (!answer || !answer.answer.trim() || answer.answer.length > 4000) return FOLLOWUP_DENIED;

    // Revocation/expiry may change while AI is answering; re-read the grant
    // before recording anything against the entitlement.
    const freshEntitlement = await deps.entitlement(userId, orderId);
    const refreshed = await deps.verifyPayment(orderId, binding.shopifyCustomerId);
    if (!decideDeepDiveAccess({ authUserId: userId, binding, entitlement: freshEntitlement, proof: refreshed, now: deps.now() }).access) return FOLLOWUP_DENIED;

    const followUp: DeepDiveFollowUp = {
      sequence,
      question,
      answer: answer.answer,
      uncertainties: answer.uncertainties,
      createdAt: deps.now().toISOString(),
    };
    if (!await deps.saveFollowUp(userId, orderId, followUp)) return FOLLOWUP_DENIED;
    return {
      state: "answered",
      sequence,
      remaining: DEEP_DIVE_MAX_FOLLOWUPS - sequence,
      answer: { answer: followUp.answer, uncertainties: [...followUp.uncertainties] },
    };
  } catch {
    return FOLLOWUP_DENIED;
  }
}

/* ---------- Updated report export ---------- */

export type DeepDiveRefreshDependencies = GatePorts & {
  baseReport(userId: string, orderId: string): Promise<DeepDiveReportLocation | null>;
  latestReport(userId: string, orderId: string): Promise<DeepDiveReportLocation | null>;
  readReportContent(location: DeepDiveReportLocation): Promise<string | null>;
  followUps(userId: string, orderId: string): Promise<DeepDiveFollowUp[]>;
  saveUpdatedReport(userId: string, orderId: string, content: string, followupsThrough: number, version: number): Promise<boolean>;
  now(): Date;
};

export type DeepDiveRefreshResult =
  | { state: "updated"; version: number }
  | { state: "already_current"; version: number }
  | { state: "unavailable" };

const REFRESH_DENIED: DeepDiveRefreshResult = { state: "unavailable" };

/**
 * Rebuilds the export from the version-1 base report plus every answered
 * follow-up, stored as the next location version. Older versions are kept;
 * access always serves the highest version. An exhausted session can still
 * refresh — the bound limits questions, never the export.
 */
export async function refreshOwnedDeepDiveReport(
  token: string,
  orderId: string,
  deps: DeepDiveRefreshDependencies,
): Promise<DeepDiveRefreshResult> {
  if (!token || token.length > 8192 || !VALID_ORDER.test(orderId)) return REFRESH_DENIED;
  try {
    const gate = await verifyDeepDiveSessionAccess(token, orderId, deps, deps.now());
    if (!gate) return REFRESH_DENIED;
    const { userId } = gate;

    const latest = await deps.latestReport(userId, orderId);
    if (!latest || latest.authUserId !== userId || latest.orderId !== orderId) return REFRESH_DENIED;
    const followUps = await deps.followUps(userId, orderId);
    const through = followUps.reduce((max, item) => Math.max(max, item.sequence), 0);
    if (through <= latest.followupsThrough) return { state: "already_current", version: latest.version };

    const base = await deps.baseReport(userId, orderId);
    if (!base || base.version !== 1) return REFRESH_DENIED;
    const baseContent = await deps.readReportContent(base);
    if (!baseContent) return REFRESH_DENIED;
    const updated = buildUpdatedDeepDiveReport(baseContent, followUps, deps.now());
    if (!updated || updated === baseContent ||
      new TextEncoder().encode(updated).byteLength > SNAPSHOT_MAX_BYTES) return REFRESH_DENIED;
    const version = latest.version + 1;
    if (!await deps.saveUpdatedReport(userId, orderId, updated, through, version)) return REFRESH_DENIED;
    return { state: "updated", version };
  } catch {
    return REFRESH_DENIED;
  }
}

/* ---------- Gated access to the latest export (mirrors accessSnapshotReport) ---------- */

export interface DeepDiveReportPorts {
  authenticate(token: string): Promise<string | null>;
  binding(userId: string): Promise<DeepDiveBinding | null>;
  entitlement(userId: string, orderId: string): Promise<(DeepDiveEntitlement & { variantId: string }) | null>;
  latestReport(userId: string, orderId: string): Promise<DeepDiveReportLocation | null>;
  verify(orderId: string, customerId: string): Promise<PaymentProofDecision>;
  privateBucket(): Promise<boolean>;
  object(key: string): Promise<{ bucketId: string; contentType: string; size: number } | null>;
  download(key: string): Promise<Blob | null>;
}

export type DeepDiveAccessResult =
  | { state: "ready"; base64: string; mediaType: "text/plain;charset=utf-8"; version: number }
  | { state: "not_authenticated" | "not_available" };

/** All ports are server-owned. Isolated tests never create purchases or URLs. */
export async function accessDeepDiveReport(
  token: string, orderId: string, ports: DeepDiveReportPorts, clock: Date | (() => Date) = () => new Date(),
): Promise<DeepDiveAccessResult> {
  const denied = { state: "not_available" } as const;
  const readTime = () => clock instanceof Date ? clock : clock();
  const now = readTime();
  if (!token || token.length > 8192) return { state: "not_authenticated" };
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
        entitlement.variantId !== NOTICE_VARIANTS.deepDive) return denied;
    const proof = await ports.verify(orderId, binding.shopifyCustomerId);
    const gate = decideDeepDiveAccess({ authUserId: userId, binding, entitlement, proof, now });
    if (!gate.access || gate.orderId !== orderId || !proof.granted || proof.variantId !== entitlement.variantId) return denied;
    const report = await ports.latestReport(userId, orderId);
    if (!report || report.authUserId !== userId || report.orderId !== orderId ||
        report.mediaType !== "text/plain;charset=utf-8" || !safeDeepDiveKey(report.key)) return denied;
    if (!await ports.privateBucket()) return denied;
    const object = await ports.object(report.key);
    if (!object || object.bucketId !== SNAPSHOT_REPORT_BUCKET || object.contentType !== "text/plain;charset=utf-8" ||
        !Number.isSafeInteger(object.size) || object.size <= 0 || object.size > SNAPSHOT_MAX_BYTES) return denied;
    // Re-read mutable access immediately before the private read.
    const current = await ports.entitlement(userId, orderId);
    if (!current || current.variantId !== entitlement.variantId ||
        !decideDeepDiveAccess({ authUserId: userId, binding, entitlement: current, proof, now: readTime() }).access) return denied;
    const blob = await ports.download(report.key);
    if (!blob || blob.size <= 0 || blob.size > SNAPSHOT_MAX_BYTES) return denied;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length > SNAPSHOT_MAX_BYTES) return denied;
    const text = new TextDecoder().decode(bytes);
    if (!text.startsWith(DEEP_DIVE_REPORT_HEADER + "\n") || !text.includes("NON-AUTHORIZING")) return denied;
    // Recheck access after IO; return bounded in-memory data, never a reusable URL.
    const final = await ports.entitlement(userId, orderId);
    if (!final || final.variantId !== entitlement.variantId ||
        !decideDeepDiveAccess({ authUserId: userId, binding, entitlement: final, proof, now: readTime() }).access) return denied;
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return { state: "ready", base64: btoa(binary), mediaType: "text/plain;charset=utf-8", version: report.version };
  } catch {
    // No tokens, keys, signed URLs or provider error bodies enter logs/responses.
    return denied;
  }
}

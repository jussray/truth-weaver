import { randomUUID } from "node:crypto";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { NoticeAnalyzerInput } from "../notice-analyzer";
import { analyzeLegalNoticeOnServer } from "../notice-analyzer.server";
import { premiumRoundsRemaining, type PremiumEntitlement } from "./premium-entitlement";
import {
  buildNoticePremiumRoundReport,
  type PremiumProvenanceEntry,
  type PremiumRoundInputDescriptor,
} from "./premium-report";
import {
  accessPremiumReport,
  verifyPremiumSessionAccess,
  refreshPremiumConsolidatedReport,
  runPremiumRound,
  safePremiumKey,
  type PremiumBinding,
  type PremiumReportLocation,
  type PremiumReportSelector,
} from "./premium-session";
import type { PaymentProofDecision } from "./shopify-order-proof";
import { verifyFreshTruthWeaverPurchase } from "./shopify-order.server";
import { ungrantedStatus } from "./shopify-webhook-status";
import { SNAPSHOT_REPORT_BUCKET } from "./snapshot-report-access";

type EntitlementRow = {
  auth_user_id: string;
  order_gid: string;
  variant_gid: string;
  offer: string;
  granted_at: string;
  expires_at: string | null;
  revoked_at: string | null;
};

type LocationRow = {
  auth_user_id: string;
  order_gid: string;
  version: number;
  scope: string;
  round: number;
  private_storage_key: string;
  media_type: string;
};

type RoundRow = {
  round: number;
  document_title: string;
  document_type: string;
  issuer: string;
  context_note: string | null;
  generated_at: string;
  report_version: number;
  created_at: string;
};

type ProvenanceRow = {
  seq: number;
  round: number;
  kind: string;
  document_title: string | null;
  document_type: string | null;
  issuer: string | null;
  context_note: string | null;
  text_chars: number | null;
  generated_at: string | null;
  report_version: number | null;
  created_at: string;
};

const ENTITLEMENT_COLUMNS =
  "auth_user_id,order_gid,variant_gid,offer,granted_at,expires_at,revoked_at";
const LOCATION_COLUMNS =
  "auth_user_id,order_gid,version,scope,round,private_storage_key,media_type";

async function authenticate(token: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user?.id) return null;
  return data.user.id;
}

async function binding(userId: string): Promise<PremiumBinding | null> {
  const { data, error } = await supabaseAdmin
    .from("tw_shopify_customer_bindings")
    .select("auth_user_id,shopify_customer_gid,verification_method,verified_at")
    .eq("auth_user_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    authUserId: data.auth_user_id,
    shopifyCustomerId: data.shopify_customer_gid,
    verificationMethod: data.verification_method,
    verifiedAt: data.verified_at,
  };
}

async function entitlementRow(userId: string, orderId: string): Promise<EntitlementRow | null> {
  const { data, error } = await supabaseAdmin
    .from("tw_premium_entitlements")
    .select(ENTITLEMENT_COLUMNS)
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId)
    .maybeSingle();
  if (error || !data) return null;
  return data as EntitlementRow;
}

function toEntitlement(row: EntitlementRow): PremiumEntitlement {
  return {
    authUserId: row.auth_user_id,
    orderId: row.order_gid,
    offer: "premium",
    grantedAt: row.granted_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
  };
}

async function entitlement(userId: string, orderId: string): Promise<PremiumEntitlement | null> {
  const row = await entitlementRow(userId, orderId);
  return row ? toEntitlement(row) : null;
}

async function verifyPayment(orderId: string, customerId: string): Promise<PaymentProofDecision> {
  return verifyFreshTruthWeaverPurchase(orderId, "premium", customerId);
}

function toLocation(row: LocationRow): PremiumReportLocation {
  return {
    authUserId: row.auth_user_id,
    orderId: row.order_gid,
    version: row.version,
    scope: row.scope === "consolidated" ? "consolidated" : "round",
    round: row.round,
    key: row.private_storage_key,
    mediaType: row.media_type,
  };
}

async function latestLocationRow(
  userId: string, orderId: string, scope?: "round" | "consolidated", round?: number,
): Promise<LocationRow | null> {
  let query = supabaseAdmin
    .from("tw_premium_report_locations")
    .select(LOCATION_COLUMNS)
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId);
  if (scope !== undefined) query = query.eq("scope", scope);
  if (round !== undefined) query = query.eq("round", round);
  const { data, error } = await query.order("version", { ascending: false }).limit(1).maybeSingle();
  if (error || !data) return null;
  return data as LocationRow;
}

async function readReportContent(location: PremiumReportLocation): Promise<string | null> {
  if (!safePremiumKey(location.key)) return null;
  const { data, error } = await supabaseAdmin.storage.from(SNAPSHOT_REPORT_BUCKET).download(location.key);
  if (error || !data) return null;
  return data.text();
}

async function completedRounds(userId: string, orderId: string): Promise<number[]> {
  const { data, error } = await supabaseAdmin
    .from("tw_premium_rounds")
    .select("round")
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId)
    .order("round", { ascending: true });
  if (error || !data) return [];
  return (data as { round: number }[]).map((row) => row.round);
}

async function provenanceRows(userId: string, orderId: string): Promise<PremiumProvenanceEntry[]> {
  const { data, error } = await supabaseAdmin
    .from("tw_premium_provenance")
    .select("seq,round,kind,document_title,document_type,issuer,context_note,text_chars,generated_at,report_version,created_at")
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId)
    .order("seq", { ascending: true });
  if (error || !data) return [];
  return (data as ProvenanceRow[]).map((row) => ({
    seq: row.seq,
    round: row.round,
    kind: row.kind === "round_output" ? "round_output" : "round_input",
    documentTitle: row.document_title,
    documentType: row.document_type,
    issuer: row.issuer,
    contextNote: row.context_note,
    textChars: row.text_chars,
    generatedAt: row.generated_at,
    reportVersion: row.report_version,
    createdAt: row.created_at,
  }));
}

async function uploadReport(
  userId: string, orderId: string, content: string,
  scope: "round" | "consolidated", round: number, version: number,
): Promise<boolean> {
  const orderNumber = orderId.split("/").at(-1);
  if (!orderNumber) return false;
  const key = userId + "/" + orderNumber + "/" + randomUUID() + ".txt";
  const bytes = new TextEncoder().encode(content);
  const { error: uploadError } = await supabaseAdmin.storage.from(SNAPSHOT_REPORT_BUCKET).upload(
    key,
    new Blob([bytes], { type: "text/plain;charset=utf-8" }),
    { contentType: "text/plain;charset=utf-8", upsert: false },
  );
  if (uploadError) return false;
  const { error } = await supabaseAdmin.from("tw_premium_report_locations").insert({
    auth_user_id: userId,
    order_gid: orderId,
    version,
    scope,
    round,
    private_storage_key: key,
    media_type: "text/plain;charset=utf-8",
  });
  if (error) {
    await supabaseAdmin.storage.from(SNAPSHOT_REPORT_BUCKET).remove([key]);
    return false;
  }
  return true;
}

async function storageReady(): Promise<boolean> {
  const { data, error } = await supabaseAdmin.storage.getBucket(SNAPSHOT_REPORT_BUCKET);
  return !error && data?.public === false;
}

export function runPremiumRoundOnServer(
  token: string,
  orderId: string,
  input: { notice: NoticeAnalyzerInput; contextNote?: string | null },
) {
  return runPremiumRound(token, orderId, input, {
    authenticate,
    binding,
    entitlement,
    verifyPayment,
    storageReady,
    claimRound: async (userId, id) => {
      const { data, error } = await supabaseAdmin.rpc("tw_claim_premium_round", {
        p_auth_user_id: userId,
        p_order_gid: id,
      });
      // Fail closed: any RPC error reads as "no live entitlement".
      if (error || typeof data !== "number") return -1;
      return data;
    },
    recordProvenanceInput: async (userId, id, round, descriptor) => {
      const { error } = await supabaseAdmin.from("tw_premium_provenance").insert({
        auth_user_id: userId,
        order_gid: id,
        round,
        kind: "round_input",
        document_title: descriptor.documentTitle,
        document_type: descriptor.documentType,
        issuer: descriptor.issuer,
        context_note: descriptor.contextNote,
        text_chars: descriptor.textChars,
      });
      return !error;
    },
    generateRoundReport: async (notice, round, contextNote) => {
      try {
        const result = await analyzeLegalNoticeOnServer(notice);
        const report = buildNoticePremiumRoundReport(result, notice, {
          round,
          contextNote,
          textChars: notice.noticeText.length,
        });
        return { content: report.content, generatedAt: result.generatedAt };
      } catch {
        return null;
      }
    },
    saveRound: async (userId, id, record) => {
      const latest = await latestLocationRow(userId, id);
      const version = (latest?.version ?? 0) + 1;
      // Object first (mirrors Deep Dive upload-then-record); if any record
      // write fails afterwards, the location insert inside uploadReport has
      // already made the object reachable only through the gated access path.
      if (!await uploadReport(userId, id, record.reportContent, "round", record.round, version)) return null;
      const { error: roundError } = await supabaseAdmin.from("tw_premium_rounds").insert({
        auth_user_id: userId,
        order_gid: id,
        round: record.round,
        document_title: record.descriptor.documentTitle,
        document_type: record.descriptor.documentType,
        issuer: record.descriptor.issuer,
        received_date: record.descriptor.receivedDate,
        jurisdiction_type: record.descriptor.jurisdictionType,
        jurisdiction_detail: record.descriptor.jurisdictionDetail,
        context_note: record.descriptor.contextNote,
        text_chars: record.descriptor.textChars,
        generated_at: record.generatedAt,
        report_version: version,
      });
      if (roundError) return null;
      const { error: provenanceError } = await supabaseAdmin.from("tw_premium_provenance").insert({
        auth_user_id: userId,
        order_gid: id,
        round: record.round,
        kind: "round_output",
        generated_at: record.generatedAt,
        report_version: version,
      });
      if (provenanceError) return null;
      return version;
    },
    now: () => new Date(),
  });
}

export function refreshPremiumConsolidatedOnServer(token: string, orderId: string) {
  return refreshPremiumConsolidatedReport(token, orderId, {
    authenticate,
    binding,
    entitlement,
    verifyPayment,
    completedRounds,
    roundLocation: async (userId, id, round) => {
      const row = await latestLocationRow(userId, id, "round", round);
      return row ? toLocation(row) : null;
    },
    latestConsolidated: async (userId, id) => {
      const row = await latestLocationRow(userId, id, "consolidated");
      return row ? toLocation(row) : null;
    },
    latestLocation: async (userId, id) => {
      const row = await latestLocationRow(userId, id);
      return row ? toLocation(row) : null;
    },
    readReportContent,
    provenance: provenanceRows,
    saveConsolidated: (userId, id, content, through, version) =>
      uploadReport(userId, id, content, "consolidated", through, version),
    now: () => new Date(),
  });
}

function downloadOwnPremiumReport(token: string, orderId: string, selector: PremiumReportSelector) {
  return accessPremiumReport(token, orderId, selector, {
    authenticate,
    binding,
    entitlement: async (userId, id) => {
      const row = await entitlementRow(userId, id);
      return row ? { ...toEntitlement(row), variantId: row.variant_gid } : null;
    },
    reportLocation: async (userId, id, wanted) => {
      const row = wanted.scope === "round"
        ? await latestLocationRow(userId, id, "round", wanted.round)
        : await latestLocationRow(userId, id, "consolidated");
      return row ? toLocation(row) : null;
    },
    verify: verifyPayment,
    privateBucket: storageReady,
    object: async (key) => {
      const slash = key.lastIndexOf("/");
      const path = key.slice(0, slash);
      const name = key.slice(slash + 1);
      const { data, error } = await supabaseAdmin.storage.from(SNAPSHOT_REPORT_BUCKET).list(path, {
        limit: 100,
        search: name,
      });
      const item = data?.find((entry) => entry.name === name);
      if (error || !item) return null;
      const contentType = typeof item.metadata?.mimetype === "string"
        ? item.metadata.mimetype
        : "text/plain;charset=utf-8";
      const size = typeof item.metadata?.size === "number" ? item.metadata.size : 0;
      return { bucketId: SNAPSHOT_REPORT_BUCKET, contentType, size };
    },
    download: async (key) => {
      const { data, error } = await supabaseAdmin.storage.from(SNAPSHOT_REPORT_BUCKET).download(key);
      return error ? null : data;
    },
  });
}

export function downloadOwnPremiumRoundReport(token: string, orderId: string, round: number) {
  return downloadOwnPremiumReport(token, orderId, { scope: "round", round });
}

export function downloadOwnPremiumConsolidatedReport(token: string, orderId: string) {
  return downloadOwnPremiumReport(token, orderId, { scope: "consolidated" });
}

export type PremiumSessionState = {
  orderId: string;
  roundsUsed: number;
  roundsRemaining: number;
  rounds: {
    round: number;
    documentTitle: string;
    documentType: string;
    issuer: string;
    contextNote: string | null;
    generatedAt: string;
    reportVersion: number;
  }[];
  provenanceEntries: number;
  consolidatedVersion: number;
  consolidatedThrough: number;
  consolidatedUpdateAvailable: boolean;
};

/** Read-only session view for the buyer; every field comes from owned rows. */
export async function getOwnPremiumSession(
  token: string, orderId: string,
): Promise<PremiumSessionState | null> {
  const access = await verifyPremiumSessionAccess(token, orderId, { authenticate, binding, entitlement, verifyPayment }, new Date()).catch(() => null);
  if (!access) return null;
  const { userId } = access;
  const { data: roundData, error: roundError } = await supabaseAdmin
    .from("tw_premium_rounds")
    .select("round,document_title,document_type,issuer,context_note,generated_at,report_version,created_at")
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId)
    .order("round", { ascending: true });
  if (roundError || !roundData) return null;
  const rounds = (roundData as RoundRow[]).map((item) => ({
    round: item.round,
    documentTitle: item.document_title,
    documentType: item.document_type,
    issuer: item.issuer,
    contextNote: item.context_note,
    generatedAt: item.generated_at,
    reportVersion: item.report_version,
  }));
  const { count: claimedCount, error: claimedError } = await supabaseAdmin
    .from("tw_premium_round_reservations")
    .select("round", { count: "exact", head: true })
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId);
  const { count: provenanceCount, error: provenanceError } = await supabaseAdmin
    .from("tw_premium_provenance")
    .select("seq", { count: "exact", head: true })
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId);
  const consolidated = await latestLocationRow(userId, orderId, "consolidated");
  const through = rounds.reduce((max, item) => Math.max(max, item.round), 0);
  if (claimedError || provenanceError || typeof claimedCount !== "number" || typeof provenanceCount !== "number") return null;
  const used = claimedCount;
  return {
    orderId,
    roundsUsed: used,
    roundsRemaining: premiumRoundsRemaining(used),
    rounds,
    provenanceEntries: typeof provenanceCount === "number" ? provenanceCount : 0,
    consolidatedVersion: consolidated?.version ?? 0,
    consolidatedThrough: consolidated?.round ?? 0,
    consolidatedUpdateAvailable: through > (consolidated?.round ?? 0),
  };
}

export async function listOwnPremiumEntitlements(token: string) {
  const userId = await authenticate(token);
  if (!userId) return null;
  const { data, error } = await supabaseAdmin
    .from("tw_premium_entitlements")
    .select("order_gid,expires_at,revoked_at")
    .eq("auth_user_id", userId)
    .order("granted_at", { ascending: false });
  if (error || !data) return null;
  return data.map((row) => ({
    orderId: row.order_gid as string,
    expiresAt: row.expires_at,
    revoked: row.revoked_at !== null,
  }));
}

/**
 * Webhook-side entitlement recording, mirroring the Deep Dive recorder:
 * resolve the buyer binding from the trusted Shopify customer id, verify
 * the Premium order fresh through the Admin API, and insert only on a
 * granted proof. A webhook without valid proof records nothing.
 */
export async function recordPremiumEntitlementForOrder(
  orderGid: string,
  customerGid: string,
  adminToken: string,
  timeoutMs: number,
): Promise<
  | { recorded: true }
  | { recorded: false; reason: string; status: number }
> {
  const { data: bindingRow, error: bindingError } = await supabaseAdmin
    .from("tw_shopify_customer_bindings")
    .select("auth_user_id")
    .eq("shopify_customer_gid", customerGid)
    .maybeSingle();
  if (bindingError) return { recorded: false, reason: "binding_lookup_failed", status: 503 };
  if (!bindingRow) return { recorded: false, reason: "customer_not_bound", status: 202 };
  const authUserId = bindingRow.auth_user_id as string;

  const proof = await verifyFreshTruthWeaverPurchase(orderGid, "premium", customerGid, {
    adminToken,
    timeoutMs,
  });
  if (!proof.granted) {
    return { recorded: false, reason: proof.reason, status: ungrantedStatus(proof.reason) };
  }
  const { data: existing } = await supabaseAdmin
    .from("tw_premium_entitlements")
    .select("order_gid")
    .eq("order_gid", proof.orderId)
    .maybeSingle();
  if (existing) return { recorded: false, reason: "already_recorded", status: 200 };
  const { error: insertError } = await supabaseAdmin.from("tw_premium_entitlements").insert({
    auth_user_id: authUserId,
    order_gid: proof.orderId,
    variant_gid: proof.variantId,
    offer: "premium",
    shopify_verified_at: new Date().toISOString(),
  });
  if (insertError) return { recorded: false, reason: "entitlement_insert_failed", status: 503 };
  return { recorded: true };
}

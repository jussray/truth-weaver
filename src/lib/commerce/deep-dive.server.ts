import { randomUUID } from "node:crypto";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { NoticeAnalyzerInput } from "../notice-analyzer";
import { analyzeLegalNoticeOnServer } from "../notice-analyzer.server";
import { answerDeepDiveFollowUpOnServer } from "./deep-dive-answer.server";
import { buildNoticeDeepDiveReport, type DeepDiveFollowUp } from "./deep-dive-report";
import {
  accessDeepDiveReport,
  verifyDeepDiveSessionAccess,
  askDeepDiveFollowUp,
  prepareOwnedDeepDiveReport,
  refreshOwnedDeepDiveReport,
  safeDeepDiveKey,
  type DeepDiveBinding,
  type DeepDiveReportLocation,
  type DeepDiveSessionDependencies,
} from "./deep-dive-session";
import { deepDiveFollowUpsRemaining, type DeepDiveEntitlement } from "./deep-dive-entitlement";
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
  followups_through: number;
  private_storage_key: string;
  media_type: string;
};

type FollowUpRow = {
  sequence: number;
  question: string;
  answer: string;
  uncertainties: string[];
  created_at: string;
};

const ENTITLEMENT_COLUMNS =
  "auth_user_id,order_gid,variant_gid,offer,granted_at,expires_at,revoked_at";
const LOCATION_COLUMNS =
  "auth_user_id,order_gid,version,followups_through,private_storage_key,media_type";

async function authenticate(token: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user?.id) return null;
  return data.user.id;
}

async function binding(userId: string): Promise<DeepDiveBinding | null> {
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
    .from("tw_deepdive_entitlements")
    .select(ENTITLEMENT_COLUMNS)
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId)
    .maybeSingle();
  if (error || !data) return null;
  return data as EntitlementRow;
}

function toEntitlement(row: EntitlementRow): DeepDiveEntitlement {
  return {
    authUserId: row.auth_user_id,
    orderId: row.order_gid,
    offer: "deepDive",
    grantedAt: row.granted_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
  };
}

async function entitlement(userId: string, orderId: string): Promise<DeepDiveEntitlement | null> {
  const row = await entitlementRow(userId, orderId);
  return row ? toEntitlement(row) : null;
}

async function verifyPayment(orderId: string, customerId: string): Promise<PaymentProofDecision> {
  return verifyFreshTruthWeaverPurchase(orderId, "deepDive", customerId);
}

async function locationRow(
  userId: string, orderId: string, version?: number,
): Promise<LocationRow | null> {
  let query = supabaseAdmin
    .from("tw_deepdive_report_locations")
    .select(LOCATION_COLUMNS)
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId);
  query = version === undefined
    ? query.order("version", { ascending: false })
    : query.eq("version", version);
  const { data, error } = await query.limit(1).maybeSingle();
  if (error || !data) return null;
  return data as LocationRow;
}

function toLocation(row: LocationRow): DeepDiveReportLocation {
  return {
    authUserId: row.auth_user_id,
    orderId: row.order_gid,
    version: row.version,
    followupsThrough: row.followups_through,
    key: row.private_storage_key,
    mediaType: row.media_type,
  };
}

async function readReportContent(location: DeepDiveReportLocation): Promise<string | null> {
  if (!safeDeepDiveKey(location.key)) return null;
  const { data, error } = await supabaseAdmin.storage.from(SNAPSHOT_REPORT_BUCKET).download(location.key);
  if (error || !data) return null;
  return data.text();
}

async function followUps(userId: string, orderId: string): Promise<DeepDiveFollowUp[]> {
  const { data, error } = await supabaseAdmin
    .from("tw_deepdive_followups")
    .select("sequence,question,answer,uncertainties,created_at")
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId)
    .order("sequence", { ascending: true });
  if (error || !data) return [];
  return (data as FollowUpRow[]).map((row) => ({
    sequence: row.sequence,
    question: row.question,
    answer: row.answer,
    uncertainties: Array.isArray(row.uncertainties) ? row.uncertainties : [],
    createdAt: row.created_at,
  }));
}

async function uploadReport(
  userId: string, orderId: string, content: string, followupsThrough: number, version: number,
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
  const { error } = await supabaseAdmin.from("tw_deepdive_report_locations").insert({
    auth_user_id: userId,
    order_gid: orderId,
    version,
    followups_through: followupsThrough,
    private_storage_key: key,
    media_type: "text/plain;charset=utf-8",
  });
  if (error) {
    await supabaseAdmin.storage.from(SNAPSHOT_REPORT_BUCKET).remove([key]);
    return false;
  }
  return true;
}

const sessionDeps: DeepDiveSessionDependencies = {
  authenticate,
  binding,
  entitlement,
  verifyPayment,
  latestReport: async (userId, orderId) => {
    const row = await locationRow(userId, orderId);
    return row ? toLocation(row) : null;
  },
  readReportContent,
  claimFollowUp: async (userId, orderId) => {
    const { data, error } = await supabaseAdmin.rpc("tw_claim_deepdive_followup", {
      p_auth_user_id: userId,
      p_order_gid: orderId,
    });
    // Fail closed: any RPC error reads as "no live entitlement".
    if (error || typeof data !== "number") return -1;
    return data;
  },
  followUps,
  answerFollowUp: async (context) => {
    try {
      return await answerDeepDiveFollowUpOnServer(context);
    } catch {
      return null;
    }
  },
  saveFollowUp: async (userId, orderId, followUp) => {
    const { error } = await supabaseAdmin.from("tw_deepdive_followups").insert({
      auth_user_id: userId,
      order_gid: orderId,
      sequence: followUp.sequence,
      question: followUp.question,
      answer: followUp.answer,
      uncertainties: [...followUp.uncertainties],
    });
    return !error;
  },
  now: () => new Date(),
};

export function prepareDeepDiveReportOnServer(token: string, orderId: string, notice: NoticeAnalyzerInput) {
  return prepareOwnedDeepDiveReport(token, orderId, notice, {
    authenticate,
    binding,
    entitlement,
    verifyPayment,
    hasReport: async (userId, id) => (await locationRow(userId, id, 1)) !== null,
    reserveReport: async (userId, id) => {
      const { data, error } = await supabaseAdmin.rpc("tw_reserve_deepdive_generation", {
        p_auth_user_id: userId,
        p_order_gid: id,
      });
      return !error && data === true;
    },
    recordFailedAttempt: async () => undefined,
    storageReady: async () => {
      const { data, error } = await supabaseAdmin.storage.getBucket(SNAPSHOT_REPORT_BUCKET);
      return !error && data?.public === false;
    },
    generateReport: async (input) => {
      try {
        const result = await analyzeLegalNoticeOnServer(input);
        return buildNoticeDeepDiveReport(result, input).content;
      } catch {
        return null;
      }
    },
    saveReport: (userId, id, content) => uploadReport(userId, id, content, 0, 1),
    now: () => new Date(),
  });
}

export function askDeepDiveFollowUpOnServer(token: string, orderId: string, question: string) {
  return askDeepDiveFollowUp(token, orderId, question, sessionDeps);
}

export function refreshDeepDiveReportOnServer(token: string, orderId: string) {
  return refreshOwnedDeepDiveReport(token, orderId, {
    authenticate,
    binding,
    entitlement,
    verifyPayment,
    baseReport: async (userId, id) => {
      const row = await locationRow(userId, id, 1);
      return row ? toLocation(row) : null;
    },
    latestReport: sessionDeps.latestReport,
    readReportContent,
    followUps,
    saveUpdatedReport: (userId, id, content, through, version) =>
      uploadReport(userId, id, content, through, version),
    now: () => new Date(),
  });
}

export function downloadOwnDeepDiveReport(token: string, orderId: string) {
  return accessDeepDiveReport(token, orderId, {
    authenticate,
    binding,
    entitlement: async (userId, id) => {
      const row = await entitlementRow(userId, id);
      return row ? { ...toEntitlement(row), variantId: row.variant_gid } : null;
    },
    latestReport: sessionDeps.latestReport,
    verify: verifyPayment,
    privateBucket: async () => {
      const { data, error } = await supabaseAdmin.storage.getBucket(SNAPSHOT_REPORT_BUCKET);
      return !error && data?.public === false;
    },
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

export type DeepDiveSessionState = {
  orderId: string;
  reportReady: boolean;
  latestVersion: number;
  followUpsUsed: number;
  followUpsRemaining: number;
  followUps: DeepDiveFollowUp[];
  updatedExportAvailable: boolean;
};

/** Read-only session view for the buyer; every field comes from owned rows. */
export async function getOwnDeepDiveSession(
  token: string, orderId: string,
): Promise<DeepDiveSessionState | null> {
  const access = await verifyDeepDiveSessionAccess(token, orderId, { authenticate, binding, entitlement, verifyPayment }, new Date()).catch(() => null);
  if (!access) return null;
  const { userId } = access;
  const latest = await locationRow(userId, orderId);
  const items = await followUps(userId, orderId);
  const { count, error: countError } = await supabaseAdmin
    .from("tw_deepdive_followup_reservations")
    .select("sequence", { count: "exact", head: true })
    .eq("auth_user_id", userId)
    .eq("order_gid", orderId);
  if (countError || typeof count !== "number") return null;
  const used = count;
  const through = items.reduce((max, item) => Math.max(max, item.sequence), 0);
  return {
    orderId,
    reportReady: latest !== null,
    latestVersion: latest?.version ?? 0,
    followUpsUsed: used,
    followUpsRemaining: deepDiveFollowUpsRemaining(used),
    followUps: items,
    updatedExportAvailable: latest !== null && through > latest.followups_through,
  };
}

export async function listOwnDeepDiveEntitlements(token: string) {
  const userId = await authenticate(token);
  if (!userId) return null;
  const { data, error } = await supabaseAdmin
    .from("tw_deepdive_entitlements")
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
 * Webhook-side entitlement recording, mirroring the Snapshot branch of the
 * orders-paid route: resolve the buyer binding from the trusted Shopify
 * customer id, verify the Deep Dive order fresh through the Admin API, and
 * insert only on a granted proof. A webhook without valid proof records
 * nothing.
 */
export async function recordDeepDiveEntitlementForOrder(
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

  const proof = await verifyFreshTruthWeaverPurchase(orderGid, "deepDive", customerGid, {
    adminToken,
    timeoutMs,
  });
  if (!proof.granted) {
    return { recorded: false, reason: proof.reason, status: ungrantedStatus(proof.reason) };
  }
  const { data: existing } = await supabaseAdmin
    .from("tw_deepdive_entitlements")
    .select("order_gid")
    .eq("order_gid", proof.orderId)
    .maybeSingle();
  if (existing) return { recorded: false, reason: "already_recorded", status: 200 };
  const { error: insertError } = await supabaseAdmin.from("tw_deepdive_entitlements").insert({
    auth_user_id: authUserId,
    order_gid: proof.orderId,
    variant_gid: proof.variantId,
    offer: "deepDive",
    shopify_verified_at: new Date().toISOString(),
  });
  if (insertError) return { recorded: false, reason: "entitlement_insert_failed", status: 503 };
  return { recorded: true };
}

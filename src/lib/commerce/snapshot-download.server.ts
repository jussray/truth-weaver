import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { authorizeSnapshotDownload } from "./snapshot-download";
import { readBoundedSnapshotStream, SNAPSHOT_REPORT_BUCKET } from "./snapshot-report-access";
import { verifyFreshTruthWeaverPurchase } from "./shopify-order.server";

/**
 * Server-owned, read-only entitlement fulfillment.
 * Does not create entitlements, accept client storage paths, or authorize a sale.
 */
export async function getVerifiedSnapshotDownload(accessToken: string, orderId: string) {
  return authorizeSnapshotDownload(accessToken, orderId, {
    now: () => new Date(),
    authenticate: async token => {
      const { data, error } = await supabaseAdmin.auth.getUser(token);
      return error || !data.user ? null : data.user.id;
    },
    binding: async userId => {
      const { data, error } = await supabaseAdmin.from("tw_shopify_customer_bindings")
        .select("auth_user_id, shopify_customer_gid, verified_at")
        .eq("auth_user_id", userId).maybeSingle();
      if (error || !data) return null;
      return { authUserId: data.auth_user_id, shopifyCustomerId: data.shopify_customer_gid, verifiedAt: data.verified_at };
    },
    entitlement: async (userId, id) => {
      const { data, error } = await supabaseAdmin.from("tw_snapshot_entitlements")
        .select("auth_user_id, order_gid, offer, granted_at, revoked_at, expires_at")
        .eq("auth_user_id", userId).eq("order_gid", id).maybeSingle();
      if (error || !data || data.offer !== "snapshot") return null;
      return { authUserId: data.auth_user_id, orderId: data.order_gid, offer: "snapshot", grantedAt: data.granted_at,
        revokedAt: data.revoked_at, expiresAt: data.expires_at };
    },
    reportLocation: async (userId, id) => {
      const { data, error } = await supabaseAdmin.from("tw_snapshot_report_locations")
        .select("auth_user_id, order_gid, private_storage_key, media_type")
        .eq("auth_user_id", userId).eq("order_gid", id).maybeSingle();
      if (error || !data || (data.media_type !== "application/pdf" && data.media_type !== "text/plain;charset=utf-8")) return null;
      return {
        authUserId: data.auth_user_id,
        orderId: data.order_gid,
        key: data.private_storage_key,
        mediaType: data.media_type,
      };
    },
    verifyPayment: (id, customerId) => verifyFreshTruthWeaverPurchase(id, "snapshot", customerId),
    privateBucket: async () => {
      const { data: bucket, error } = await supabaseAdmin.storage.getBucket(SNAPSHOT_REPORT_BUCKET);
      return !error && bucket?.id === SNAPSHOT_REPORT_BUCKET && bucket.public === false;
    },
    reportMetadata: async key => {
      const { data, error } = await supabaseAdmin.storage.from(SNAPSHOT_REPORT_BUCKET).info(key);
      return error || !data ? null : {
        bucketId: data.bucketId,
        contentType: data.contentType ?? "",
        size: data.size ?? 0,
      };
    },
    readPrivateReport: async key => {
      const { data, error } = await supabaseAdmin.storage.from(SNAPSHOT_REPORT_BUCKET)
        .download(key, {}, { cache: "no-store", signal: AbortSignal.timeout(8000) }).asStream();
      if (error || !data) return null;
      const mediaType = key.toLowerCase().endsWith(".pdf") ? "application/pdf" : "text/plain;charset=utf-8";
      return readBoundedSnapshotStream(data, mediaType);
    },
  });
}

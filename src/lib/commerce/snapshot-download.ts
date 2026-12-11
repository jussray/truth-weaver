import { decideSnapshotDelivery, type CustomerBinding, type SnapshotEntitlement } from "./snapshot-entitlement";
import type { PaymentProofDecision } from "./shopify-order-proof";
import { SNAPSHOT_MAX_BYTES, SNAPSHOT_REPORT_BUCKET } from "./snapshot-report-access";

export type SnapshotDownloadMediaType = "application/pdf" | "text/plain;charset=utf-8";

/** Trusted server adapters. No user-provided customer IDs, payment state or object paths. */
export type SnapshotDownloadDependencies = {
  authenticate: (accessToken: string) => Promise<string | null>;
  binding: (userId: string) => Promise<CustomerBinding | null>;
  entitlement: (userId: string, orderId: string) => Promise<SnapshotEntitlement | null>;
  reportLocation: (userId: string, orderId: string) => Promise<{
    authUserId: string;
    orderId: string;
    key: string;
    mediaType: SnapshotDownloadMediaType;
  } | null>;
  verifyPayment: (orderId: string, customerId: string) => Promise<PaymentProofDecision>;
  privateBucket: () => Promise<boolean>;
  reportMetadata: (key: string) => Promise<{ bucketId: string; contentType: string; size: number } | null>;
  readPrivateReport: (key: string) => Promise<Blob | null>;
  now: () => Date;
};

export type SnapshotDownloadResult =
  | { available: true; base64: string; mediaType: SnapshotDownloadMediaType; filename: string }
  | { available: false; reason: "not_available" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER = /^gid:\/\/shopify\/Order\/[1-9][0-9]*$/;
const REPORT_FILENAME = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:txt|pdf)$/i;
const DENIED: SnapshotDownloadResult = { available: false, reason: "not_available" };

function baseMediaType(value: string): string {
  return value.split(";", 1)[0]?.trim().toLowerCase() ?? "";
}

function mediaMatches(actual: string, expected: SnapshotDownloadMediaType): boolean {
  return baseMediaType(actual) === baseMediaType(expected);
}

function deliveryAllowed(
  userId: string,
  orderId: string,
  binding: CustomerBinding,
  entitlement: SnapshotEntitlement | null,
  proof: PaymentProofDecision,
  now: Date,
): boolean {
  const decision = decideSnapshotDelivery({ authUserId: userId, binding, entitlement, proof, now });
  return decision.deliver && decision.orderId === orderId;
}

/**
 * Fail closed on every missing or stale authority fact. Private bytes cross the
 * RPC boundary only after access is rechecked; no reusable storage URL is issued.
 */
export async function authorizeSnapshotDownload(
  accessToken: string,
  orderId: string,
  deps: SnapshotDownloadDependencies,
): Promise<SnapshotDownloadResult> {
  if (!accessToken || accessToken.length > 8192 || !ORDER.test(orderId)) return DENIED;
  try {
    const userId = await deps.authenticate(accessToken);
    if (!userId || !UUID.test(userId)) return DENIED;
    const binding = await deps.binding(userId);
    if (!binding || binding.authUserId !== userId || !/^gid:\/\/shopify\/Customer\/[1-9][0-9]*$/.test(binding.shopifyCustomerId)) return DENIED;
    const entitlement = await deps.entitlement(userId, orderId);
    if (!entitlement || entitlement.authUserId !== userId || entitlement.orderId !== orderId) return DENIED;
    const location = await deps.reportLocation(userId, orderId);
    if (!location || location.authUserId !== userId || location.orderId !== orderId) return DENIED;

    // A service-role location row must never authorize a different customer/order object.
    // Uploads are immutable and generated as <auth user>/<Shopify order number>/<UUID>.<format>.
    const scope = `${userId}/${orderId.slice("gid://shopify/Order/".length)}/`;
    if (!location.key.startsWith(scope) || !REPORT_FILENAME.test(location.key.slice(scope.length))) return DENIED;
    const extension = location.key.endsWith(".pdf") ? "pdf" : location.key.endsWith(".txt") ? "txt" : null;
    const expectedMedia: SnapshotDownloadMediaType = extension === "pdf" ? "application/pdf" : "text/plain;charset=utf-8";
    if (!extension || location.mediaType !== expectedMedia) return DENIED;

    const proof = await deps.verifyPayment(orderId, binding.shopifyCustomerId);
    if (!deliveryAllowed(userId, orderId, binding, entitlement, proof, deps.now())) return DENIED;
    if (!await deps.privateBucket()) return DENIED;
    const metadata = await deps.reportMetadata(location.key);
    if (!metadata || metadata.bucketId !== SNAPSHOT_REPORT_BUCKET || !mediaMatches(metadata.contentType, expectedMedia) ||
        !Number.isSafeInteger(metadata.size) || metadata.size <= 0 || metadata.size > SNAPSHOT_MAX_BYTES) return DENIED;

    // Revocation or expiry may have changed during payment and storage checks.
    const beforeRead = await deps.entitlement(userId, orderId);
    if (!deliveryAllowed(userId, orderId, binding, beforeRead, proof, deps.now())) return DENIED;
    const blob = await deps.readPrivateReport(location.key);
    if (!blob || !mediaMatches(blob.type, expectedMedia) || blob.size <= 0 || blob.size > SNAPSHOT_MAX_BYTES) return DENIED;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length <= 0 || bytes.length > SNAPSHOT_MAX_BYTES) return DENIED;
    if (expectedMedia === "application/pdf" && new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") return DENIED;

    // A removed grant blocks delivery even when revocation happened during file I/O.
    const afterRead = await deps.entitlement(userId, orderId);
    if (!deliveryAllowed(userId, orderId, binding, afterRead, proof, deps.now())) return DENIED;
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return {
      available: true,
      base64: btoa(binary),
      mediaType: expectedMedia,
      filename: expectedMedia === "application/pdf" ? "truth-weaver-notice-snapshot.pdf" : "truth-weaver-notice-snapshot.txt",
    };
  } catch {
    return DENIED;
  }
}

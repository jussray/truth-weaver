import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { authorizeSnapshotDownload, type SnapshotDownloadDependencies } from "./snapshot-download";
import { SNAPSHOT_MAX_BYTES, SNAPSHOT_REPORT_BUCKET } from "./snapshot-report-access";

const uid = "123e4567-e89b-42d3-a456-426614174000";
const order = "gid://shopify/Order/67890";
const customer = "gid://shopify/Customer/12345";
const key = uid + "/67890/123e4567-e89b-42d3-a456-426614174abc.txt";
const token = "server-verified-jwt";
const entitlement = { authUserId: uid, orderId: order, offer: "snapshot" as const,
  grantedAt: "2026-10-14T13:10:00Z", revokedAt: null, expiresAt: null };

function scenario() {
  const deps: SnapshotDownloadDependencies = {
    authenticate: vi.fn(async () => uid),
    binding: vi.fn(async () => ({ authUserId: uid, shopifyCustomerId: customer, verifiedAt: "2026-10-14T13:00:00Z" })),
    entitlement: vi.fn(async () => entitlement),
    reportLocation: vi.fn(async () => ({ authUserId: uid, orderId: order, key, mediaType: "text/plain;charset=utf-8" as const })),
    verifyPayment: vi.fn(async () => ({ granted: true as const, orderId: order, offer: "snapshot" as const,
      variantId: "gid://shopify/ProductVariant/68176830562525" })),
    privateBucket: vi.fn(async () => true),
    reportMetadata: vi.fn(async () => ({ bucketId: SNAPSHOT_REPORT_BUCKET, contentType: "text/plain", size: 24 })),
    readPrivateReport: vi.fn(async () => new Blob(["TRUTH WEAVER | NOTICE SNAPSHOT"], { type: "text/plain" })),
    now: () => new Date("2026-10-14T14:00:00Z"),
  };
  return deps;
}
const denied = { available: false, reason: "not_available" };

describe("Snapshot download authorization", () => {
  it("returns bounded bytes only after all provider, ownership and storage facts are verified", async () => {
    const d = scenario();
    const result = await authorizeSnapshotDownload(token, order, d);
    expect(result).toEqual({
      available: true,
      base64: btoa("TRUTH WEAVER | NOTICE SNAPSHOT"),
      mediaType: "text/plain;charset=utf-8" as const,
      filename: "truth-weaver-notice-snapshot.txt",
    });
    expect(result).not.toHaveProperty("url");
    expect(d.verifyPayment).toHaveBeenCalledWith(order, customer);
    expect(d.readPrivateReport).toHaveBeenCalledWith(key);
    expect(d.entitlement).toHaveBeenCalledTimes(3);
  });

  it("rejects invalid access tokens and order ids before any provider read", async () => {
    const d = scenario();
    expect(await authorizeSnapshotDownload("", order, d)).toEqual(denied);
    expect(await authorizeSnapshotDownload(token, "gid://shopify/Order/0", d)).toEqual(denied);
    expect(d.authenticate).not.toHaveBeenCalled();
  });

  it("never reads for another user's order, forged binding, revoked grant or mismatched storage", async () => {
    const d = scenario();
    d.entitlement = vi.fn(async () => ({ ...entitlement, authUserId: "123e4567-e89b-42d3-a456-426614174001" }));
    expect(await authorizeSnapshotDownload(token, order, d)).toEqual(denied);
    expect(d.readPrivateReport).not.toHaveBeenCalled();

    const r = scenario();
    r.entitlement = vi.fn(async () => ({ ...entitlement, revokedAt: "2026-10-14T13:30:00Z" }));
    expect(await authorizeSnapshotDownload(token, order, r)).toEqual(denied);
    expect(r.readPrivateReport).not.toHaveBeenCalled();

    const s = scenario();
    s.reportLocation = vi.fn(async () => ({ authUserId: uid, orderId: "gid://shopify/Order/1", key, mediaType: "text/plain;charset=utf-8" as const }));
    expect(await authorizeSnapshotDownload(token, order, s)).toEqual(denied);
    expect(s.readPrivateReport).not.toHaveBeenCalled();
  });

  it("rejects another customer's or another order's private object path even if the row claims ownership", async () => {
    const otherUser = scenario();
    otherUser.reportLocation = vi.fn(async () => ({
      authUserId: uid, orderId: order, mediaType: "text/plain;charset=utf-8" as const,
      key: "123e4567-e89b-42d3-a456-426614174001/67890/123e4567-e89b-42d3-a456-426614174abc.txt",
    }));
    expect(await authorizeSnapshotDownload(token, order, otherUser)).toEqual(denied);
    expect(otherUser.readPrivateReport).not.toHaveBeenCalled();

    const otherOrder = scenario();
    otherOrder.reportLocation = vi.fn(async () => ({
      authUserId: uid, orderId: order, mediaType: "text/plain;charset=utf-8" as const,
      key: uid + "/67891/123e4567-e89b-42d3-a456-426614174abc.txt",
    }));
    expect(await authorizeSnapshotDownload(token, order, otherOrder)).toEqual(denied);
    expect(otherOrder.readPrivateReport).not.toHaveBeenCalled();

    const unexpectedPath = scenario();
    unexpectedPath.reportLocation = vi.fn(async () => ({
      authUserId: uid, orderId: order, mediaType: "text/plain;charset=utf-8" as const,
      key: uid + "/67890/../other-user.pdf",
    }));
    expect(await authorizeSnapshotDownload(token, order, unexpectedPath)).toEqual(denied);
    expect(unexpectedPath.readPrivateReport).not.toHaveBeenCalled();
  });

  it("accepts a PDF only when its bytes and metadata remain scoped to the same customer and order", async () => {
    const d = scenario();
    const pdf = uid + "/67890/123e4567-e89b-42d3-a456-426614174abd.pdf";
    d.reportLocation = vi.fn(async () => ({ authUserId: uid, orderId: order, key: pdf, mediaType: "application/pdf" as const }));
    d.reportMetadata = vi.fn(async () => ({ bucketId: SNAPSHOT_REPORT_BUCKET, contentType: "application/pdf", size: 12 }));
    d.readPrivateReport = vi.fn(async () => new Blob(["%PDF-fixture"], { type: "application/pdf" }));
    expect(await authorizeSnapshotDownload(token, order, d)).toMatchObject({ available: true, mediaType: "application/pdf" });
    expect(d.readPrivateReport).toHaveBeenCalledWith(pdf);
  });

  it("does not read if fresh Shopify proof is unavailable or refunded", async () => {
    const d = scenario();
    d.verifyPayment = vi.fn(async () => ({ granted: false as const, reason: "order_cancelled_or_refunded" as const }));
    expect(await authorizeSnapshotDownload(token, order, d)).toEqual(denied);
    expect(d.readPrivateReport).not.toHaveBeenCalled();
  });

  it("rechecks revocation immediately before reading the private object", async () => {
    const d = scenario();
    d.entitlement = vi.fn()
      .mockResolvedValueOnce(entitlement)
      .mockResolvedValueOnce({ ...entitlement, revokedAt: "2026-10-14T13:59:00Z" });
    expect(await authorizeSnapshotDownload(token, order, d)).toEqual(denied);
    expect(d.readPrivateReport).not.toHaveBeenCalled();
  });

  it("withholds bytes when access is revoked during the private read", async () => {
    const d = scenario();
    d.entitlement = vi.fn()
      .mockResolvedValueOnce(entitlement)
      .mockResolvedValueOnce(entitlement)
      .mockResolvedValueOnce({ ...entitlement, revokedAt: "2026-10-14T14:00:00Z" });
    expect(await authorizeSnapshotDownload(token, order, d)).toEqual(denied);
    expect(d.readPrivateReport).toHaveBeenCalledOnce();
  });

  it("requires a private bucket and matching bounded object metadata", async () => {
    const publicBucket = scenario();
    publicBucket.privateBucket = vi.fn(async () => false);
    expect(await authorizeSnapshotDownload(token, order, publicBucket)).toEqual(denied);
    expect(publicBucket.readPrivateReport).not.toHaveBeenCalled();

    const oversized = scenario();
    oversized.reportMetadata = vi.fn(async () => ({ bucketId: SNAPSHOT_REPORT_BUCKET, contentType: "text/plain", size: SNAPSHOT_MAX_BYTES + 1 }));
    expect(await authorizeSnapshotDownload(token, order, oversized)).toEqual(denied);
    expect(oversized.readPrivateReport).not.toHaveBeenCalled();
  });

  it("rejects oversized, missing or misleading content without exposing storage details", async () => {
    const oversized = scenario();
    oversized.readPrivateReport = vi.fn(async () => new Blob([new Uint8Array(SNAPSHOT_MAX_BYTES + 1)], { type: "text/plain" }));
    expect(await authorizeSnapshotDownload(token, order, oversized)).toEqual(denied);

    const wrongType = scenario();
    wrongType.readPrivateReport = vi.fn(async () => new Blob(["<html>"], { type: "text/html" }));
    expect(await authorizeSnapshotDownload(token, order, wrongType)).toEqual(denied);

    const missing = scenario();
    missing.readPrivateReport = vi.fn(async () => null);
    expect(await authorizeSnapshotDownload(token, order, missing)).toEqual(denied);
  });

  it("hides storage and provider errors without disclosing order existence", async () => {
    const d = scenario();
    d.reportMetadata = vi.fn(async () => { throw new Error("private storage key"); });
    expect(await authorizeSnapshotDownload(token, order, d)).toEqual(denied);
    const e = scenario();
    e.verifyPayment = vi.fn(async () => { throw new Error("Shopify credentials"); });
    expect(await authorizeSnapshotDownload(token, order, e)).toEqual(denied);
    expect(e.readPrivateReport).not.toHaveBeenCalled();
  });

  it("contains no signed-link issuance or browser redirect in the download flow", () => {
    const server = readFileSync("src/lib/commerce/snapshot-download.server.ts", "utf8");
    const panel = readFileSync("src/components/commerce/snapshot-download-panel.tsx", "utf8");
    expect(server).not.toContain("createSignedUrl");
    expect(server).not.toContain("signedUrl");
    expect(panel).not.toContain("window.location.assign");
  });
});

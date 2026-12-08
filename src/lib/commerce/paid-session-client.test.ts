import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { decodePaidNoticeExport, eligibleNoticeOrders, parsePaidNoticeForm } from "./paid-session-client";

describe("paid notice buyer interface contracts", () => {
  it("filters revoked, expired, malformed and invalid order candidates", () => {
    const row = { orderId: "gid://shopify/Order/123", revoked: false, expiresAt: null };
    const now = Date.parse("2026-12-04T00:00:00Z");
    expect(eligibleNoticeOrders([row, { ...row, revoked: true }, { ...row, expiresAt: "bad" }, { ...row, expiresAt: "2026-12-03T00:00:00Z" }, { ...row, orderId: "untrusted" }], now)).toEqual([row]);
  });
  it("requires explicit consent and valid notice fields", () => {
    const form = new FormData();
    form.set("noticeText", "A fictional notice used only to test the consent and validation boundary.");
    form.set("jurisdictionType", "state");
    form.set("jurisdictionDetail", "Pennsylvania");
    form.set("receivedDate", "2026-12-04");
    expect(parsePaidNoticeForm(form)).toBeNull();
    form.set("consent", "on");
    expect(parsePaidNoticeForm(form)?.jurisdictionDetail).toBe("Pennsylvania");
    form.set("receivedDate", "2026-02-31");
    expect(parsePaidNoticeForm(form)).toBeNull();
  });
  it("rejects wrong report kind, malformed base64 and non-text responses", () => {
    const payload = { base64: btoa("TRUTH WEAVER | NOTICE DEEP DIVE\nExample"), mediaType: "text/plain;charset=utf-8" };
    expect(decodePaidNoticeExport(payload, "deepDive")).not.toBeNull();
    expect(decodePaidNoticeExport(payload, "premium")).toBeNull();
    expect(decodePaidNoticeExport({ ...payload, base64: "%" }, "deepDive")).toBeNull();
    expect(decodePaidNoticeExport({ ...payload, mediaType: "text/html" }, "deepDive")).toBeNull();
  });
  it("mounts the buyer interface inside authenticated fulfillment", () => {
    const route = readFileSync(new URL("../../routes/_authenticated/fulfillment.tsx", import.meta.url), "utf8");
    expect(route).toContain("<PaidNoticeSessions />");
  });
});

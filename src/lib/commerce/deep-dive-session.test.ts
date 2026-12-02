import { describe, expect, it, vi } from "vitest";
import type { NoticeAnalyzerInput } from "../notice-analyzer";
import {
  accessDeepDiveReport,
  askDeepDiveFollowUp,
  prepareOwnedDeepDiveReport,
  refreshOwnedDeepDiveReport,
  type DeepDiveRefreshDependencies,
  type DeepDiveReportLocation,
  type DeepDiveReportPorts,
  type DeepDiveReportWriteDependencies,
  type DeepDiveSessionDependencies,
} from "./deep-dive-session";
import type { DeepDiveFollowUp } from "./deep-dive-report";

const owner = "123e4567-e89b-42d3-a456-426614174000";
const another = "123e4567-e89b-42d3-a456-426614174001";
const order = "gid://shopify/Order/123";
const customer = "gid://shopify/Customer/900";
const token = "session-from-supabase";
const now = new Date("2026-12-02T14:00:00Z");
const key = owner + "/123/deepdive-report-v1.txt";

const notice: NoticeAnalyzerInput = {
  noticeText: "This is a fictional notice for testing a privately generated educational summary.",
  jurisdictionType: "state", jurisdictionDetail: "Pennsylvania",
  documentTitle: "Fixture notice", documentType: "Notice",
  issuer: "Example issuer", receivedDate: "2026-12-01",
};
const baseReport = "TRUTH WEAVER | NOTICE DEEP DIVE\nEDUCATIONAL RESEARCH AID | NOT LEGAL ADVICE | NON-AUTHORIZING\nBody.";

const bindingRow = {
  authUserId: owner,
  shopifyCustomerId: customer,
  verifiedAt: "2026-12-02T13:00:00Z",
  verificationMethod: "verified_customer_account",
};
const entitlementRow = {
  authUserId: owner, orderId: order, offer: "deepDive" as const,
  grantedAt: "2026-12-02T13:00:00Z", revokedAt: null, expiresAt: null,
};
const proofRow = {
  granted: true as const, orderId: order, offer: "deepDive" as const,
  variantId: "gid://shopify/ProductVariant/68177215324381",
};
const locationRow: DeepDiveReportLocation = {
  authUserId: owner, orderId: order, version: 1, followupsThrough: 0,
  key, mediaType: "text/plain;charset=utf-8",
};

function sessionDeps(state: { claims: number; followUps: DeepDiveFollowUp[] }): DeepDiveSessionDependencies {
  return {
    authenticate: vi.fn(async () => owner),
    binding: vi.fn(async () => ({ ...bindingRow })),
    entitlement: vi.fn(async () => ({ ...entitlementRow })),
    verifyPayment: vi.fn(async () => ({ ...proofRow })),
    latestReport: vi.fn(async () => ({ ...locationRow })),
    readReportContent: vi.fn(async () => baseReport),
    claimFollowUp: vi.fn(async () => {
      if (state.claims >= 5) return 0;
      state.claims += 1;
      return state.claims;
    }),
    followUps: vi.fn(async () => [...state.followUps]),
    answerFollowUp: vi.fn(async () => ({ answer: "A source-bound clarification.", uncertainties: ["One gap."] })),
    saveFollowUp: vi.fn(async (_userId: string, _orderId: string, followUp: DeepDiveFollowUp) => {
      state.followUps.push(followUp);
      return true;
    }),
    now: () => now,
  };
}

describe("Deep Dive follow-up session guard", () => {
  it("answers within the bound and reports the shrinking remainder", async () => {
    const state = { claims: 0, followUps: [] as DeepDiveFollowUp[] };
    const d = sessionDeps(state);
    const first = await askDeepDiveFollowUp(token, order, "What does the date mean?", d);
    expect(first).toEqual({
      state: "answered", sequence: 1, remaining: 4,
      answer: { answer: "A source-bound clarification.", uncertainties: ["One gap."] },
    });
    expect(d.verifyPayment).toHaveBeenCalledTimes(2);
    expect(state.followUps).toHaveLength(1);
  });

  it("enforces the bound: the sixth question refuses cleanly and never reaches the provider", async () => {
    const state = { claims: 0, followUps: [] as DeepDiveFollowUp[] };
    const d = sessionDeps(state);
    for (let i = 0; i < 5; i += 1) {
      const result = await askDeepDiveFollowUp(token, order, "Question number " + String(i + 1) + "?", d);
      expect(result.state).toBe("answered");
    }
    expect(await askDeepDiveFollowUp(token, order, "One question too many?", d)).toEqual({ state: "exhausted" });
    expect(d.answerFollowUp).toHaveBeenCalledTimes(5);
    expect(state.followUps).toHaveLength(5);
  });

  it("keeps the claimed slot consumed when the provider fails after the claim", async () => {
    const state = { claims: 0, followUps: [] as DeepDiveFollowUp[] };
    const d = sessionDeps(state);
    d.answerFollowUp = vi.fn(async () => null);
    expect(await askDeepDiveFollowUp(token, order, "Will this fail?", d)).toEqual({ state: "unavailable" });
    expect(d.claimFollowUp).toHaveBeenCalledTimes(1);
    expect(d.saveFollowUp).not.toHaveBeenCalled();
    expect(state.claims).toBe(1);
    expect(state.followUps).toHaveLength(0);
  });

  it("requires an entitlement: no grant, no session, no provider call", async () => {
    const state = { claims: 0, followUps: [] as DeepDiveFollowUp[] };
    const d = sessionDeps(state);
    d.entitlement = vi.fn(async () => null);
    expect(await askDeepDiveFollowUp(token, order, "Anybody there?", d)).toEqual({ state: "unavailable" });
    expect(d.claimFollowUp).not.toHaveBeenCalled();
    expect(d.answerFollowUp).not.toHaveBeenCalled();
  });

  it("denies cross-buyer access: another owner's grant never opens the session", async () => {
    const state = { claims: 0, followUps: [] as DeepDiveFollowUp[] };
    const d = sessionDeps(state);
    d.entitlement = vi.fn(async () => ({ ...entitlementRow, authUserId: another }));
    expect(await askDeepDiveFollowUp(token, order, "Not my report?", d)).toEqual({ state: "unavailable" });
    expect(d.answerFollowUp).not.toHaveBeenCalled();
    const e = sessionDeps(state);
    e.binding = vi.fn(async () => ({ ...bindingRow, authUserId: another }));
    expect(await askDeepDiveFollowUp(token, order, "Not my binding?", e)).toEqual({ state: "unavailable" });
    expect(e.verifyPayment).not.toHaveBeenCalled();
  });

  it("denies when the webhook-side proof is absent: unproven payment creates nothing", async () => {
    const state = { claims: 0, followUps: [] as DeepDiveFollowUp[] };
    const d = sessionDeps(state);
    d.verifyPayment = vi.fn(async () => ({ granted: false as const, reason: "order_not_paid" as const }));
    expect(await askDeepDiveFollowUp(token, order, "Paid or not?", d)).toEqual({ state: "unavailable" });
    expect(d.claimFollowUp).not.toHaveBeenCalled();
    expect(d.answerFollowUp).not.toHaveBeenCalled();
    expect(d.saveFollowUp).not.toHaveBeenCalled();
  });

  it("refuses malformed questions before any claim", async () => {
    const state = { claims: 0, followUps: [] as DeepDiveFollowUp[] };
    const d = sessionDeps(state);
    expect(await askDeepDiveFollowUp(token, order, "hi", d)).toEqual({ state: "unavailable" });
    expect(await askDeepDiveFollowUp(token, order, "x".repeat(1001), d)).toEqual({ state: "unavailable" });
    expect(d.claimFollowUp).not.toHaveBeenCalled();
  });

  it("requires the base report before a session can start", async () => {
    const state = { claims: 0, followUps: [] as DeepDiveFollowUp[] };
    const d = sessionDeps(state);
    d.latestReport = vi.fn(async () => null);
    expect(await askDeepDiveFollowUp(token, order, "No report yet?", d)).toEqual({ state: "unavailable" });
    expect(d.claimFollowUp).not.toHaveBeenCalled();
  });
});

describe("Deep Dive base report preparation guard", () => {
  function writeDeps(): DeepDiveReportWriteDependencies {
    return {
      authenticate: vi.fn(async () => owner),
      binding: vi.fn(async () => ({ ...bindingRow })),
      entitlement: vi.fn(async () => ({ ...entitlementRow })),
      verifyPayment: vi.fn(async () => ({ ...proofRow })),
      hasReport: vi.fn(async () => false),
      reserveReport: vi.fn(async () => true),
      recordFailedAttempt: vi.fn(async () => {}),
      storageReady: vi.fn(async () => true),
      generateReport: vi.fn(async () => baseReport),
      saveReport: vi.fn(async () => true),
      now: () => now,
    };
  }

  it("generates only behind a fresh proof, verified again before save", async () => {
    const d = writeDeps();
    expect(await prepareOwnedDeepDiveReport(token, order, notice, d)).toEqual({ state: "created" });
    expect(d.verifyPayment).toHaveBeenCalledTimes(2);
    expect(d.saveReport).toHaveBeenCalledWith(owner, order, baseReport);
  });

  it("creates nothing when payment proof fails", async () => {
    const d = writeDeps();
    d.verifyPayment = vi.fn(async () => ({ granted: false as const, reason: "wrong_product" as const }));
    expect(await prepareOwnedDeepDiveReport(token, order, notice, d)).toEqual({ state: "unavailable" });
    expect(d.reserveReport).not.toHaveBeenCalled();
    expect(d.generateReport).not.toHaveBeenCalled();
    expect(d.saveReport).not.toHaveBeenCalled();
  });

  it("creates nothing without an entitlement", async () => {
    const d = writeDeps();
    d.entitlement = vi.fn(async () => null);
    expect(await prepareOwnedDeepDiveReport(token, order, notice, d)).toEqual({ state: "unavailable" });
    expect(d.generateReport).not.toHaveBeenCalled();
  });
});

describe("Deep Dive updated export and gated access", () => {
  const answered: DeepDiveFollowUp[] = [{
    sequence: 1, question: "What is the date?", answer: "The notice states 2026-12-20, unverified.",
    uncertainties: [], createdAt: "2026-12-02T14:30:00.000Z",
  }];

  type SavedUpdate = [string, string, string, number, number];
  function refreshDeps(latest: DeepDiveReportLocation, saved: SavedUpdate[]): DeepDiveRefreshDependencies {
    return {
      authenticate: vi.fn(async () => owner),
      binding: vi.fn(async () => ({ ...bindingRow })),
      entitlement: vi.fn(async () => ({ ...entitlementRow })),
      verifyPayment: vi.fn(async () => ({ ...proofRow })),
      baseReport: vi.fn(async () => ({ ...locationRow })),
      latestReport: vi.fn(async () => ({ ...latest })),
      readReportContent: vi.fn(async () => baseReport),
      followUps: vi.fn(async () => [...answered]),
      saveUpdatedReport: vi.fn(async (userId: string, orderId: string, content: string, through: number, version: number) => {
        saved.push([userId, orderId, content, through, version]);
        return true;
      }),
      now: () => now,
    };
  }

  it("rebuilds the export with the follow-ups appended and bumps the version", async () => {
    const saved: SavedUpdate[] = [];
    const d = refreshDeps(locationRow, saved);
    expect(await refreshOwnedDeepDiveReport(token, order, d)).toEqual({ state: "updated", version: 2 });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.[0]).toBe(owner);
    expect(saved[0]?.[2]).toContain("FOLLOW-UP CLARIFICATIONS");
    expect(saved[0]?.[2]).toContain("Q1. What is the date?");
    expect(saved[0]?.[3]).toBe(1);
    expect(saved[0]?.[4]).toBe(2);
  });

  it("reports already_current once the latest export covers every answer", async () => {
    const saved: SavedUpdate[] = [];
    const d = refreshDeps({ ...locationRow, version: 2, followupsThrough: 1 }, saved);
    expect(await refreshOwnedDeepDiveReport(token, order, d)).toEqual({ state: "already_current", version: 2 });
    expect(saved).toHaveLength(0);
  });

  function accessPorts(): DeepDiveReportPorts {
    return {
      authenticate: vi.fn(async () => owner),
      binding: vi.fn(async () => ({ ...bindingRow })),
      entitlement: vi.fn(async () => ({ ...entitlementRow, variantId: proofRow.variantId })),
      latestReport: vi.fn(async () => ({ ...locationRow })),
      verify: vi.fn(async () => ({ ...proofRow })),
      privateBucket: vi.fn(async () => true),
      object: vi.fn(async () => ({
        bucketId: "tw-snapshot-reports", contentType: "text/plain;charset=utf-8",
        size: new TextEncoder().encode(baseReport).byteLength,
      })),
      download: vi.fn(async () => new Blob([baseReport], { type: "text/plain;charset=utf-8" })),
    };
  }

  it("serves the latest export in memory to the entitled owner", async () => {
    const ports = accessPorts();
    const result = await accessDeepDiveReport(token, order, ports, now);
    expect(result.state).toBe("ready");
    if (result.state === "ready") {
      expect(result.mediaType).toBe("text/plain;charset=utf-8");
      expect(result.version).toBe(1);
      expect(atob(result.base64)).toBe(baseReport);
    }
  });

  it("still serves the base report when the session is exhausted", async () => {
    const ports = accessPorts();
    ports.latestReport = vi.fn(async () => ({ ...locationRow, version: 3, followupsThrough: 5 }));
    const result = await accessDeepDiveReport(token, order, ports, now);
    expect(result.state).toBe("ready");
    if (result.state === "ready") expect(result.version).toBe(3);
  });

  it("denies access without an entitlement or with another buyer's grant", async () => {
    const ports = accessPorts();
    ports.entitlement = vi.fn(async () => null);
    expect(await accessDeepDiveReport(token, order, ports, now)).toEqual({ state: "not_available" });
    expect(ports.download).not.toHaveBeenCalled();
    const other = accessPorts();
    other.entitlement = vi.fn(async () => ({ ...entitlementRow, authUserId: another, variantId: proofRow.variantId }));
    expect(await accessDeepDiveReport(token, order, other, now)).toEqual({ state: "not_available" });
    expect(other.download).not.toHaveBeenCalled();
  });

  it("denies access when fresh payment proof fails", async () => {
    const ports = accessPorts();
    ports.verify = vi.fn(async () => ({ granted: false as const, reason: "order_cancelled_or_refunded" as const }));
    expect(await accessDeepDiveReport(token, order, ports, now)).toEqual({ state: "not_available" });
    expect(ports.download).not.toHaveBeenCalled();
  });
});

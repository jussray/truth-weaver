import { describe, expect, it, vi } from "vitest";
import type { NoticeAnalyzerInput } from "../notice-analyzer";
import {
  accessPremiumReport,
  refreshPremiumConsolidatedReport,
  runPremiumRound,
  type PremiumConsolidatedDependencies,
  type PremiumReportLocation,
  type PremiumReportPorts,
  type PremiumRoundDependencies,
} from "./premium-session";
import type { PremiumProvenanceEntry } from "./premium-report";

const owner = "123e4567-e89b-42d3-a456-426614174000";
const another = "123e4567-e89b-42d3-a456-426614174001";
const order = "gid://shopify/Order/123";
const customer = "gid://shopify/Customer/900";
const token = "session-from-supabase";
const now = new Date("2026-12-02T14:00:00Z");

const notice: NoticeAnalyzerInput = {
  noticeText: "This is a fictional notice for testing a privately generated educational summary.",
  jurisdictionType: "state", jurisdictionDetail: "Pennsylvania",
  documentTitle: "Fixture notice", documentType: "Notice",
  issuer: "Example issuer", receivedDate: "2026-12-01",
};
const roundReport = "TRUTH WEAVER | NOTICE PREMIUM\nEDUCATIONAL RESEARCH AID | NOT LEGAL ADVICE | NON-AUTHORIZING\nBody.";
const consolidatedReport =
  "TRUTH WEAVER | NOTICE PREMIUM — CONSOLIDATED REPORT\nEDUCATIONAL RESEARCH AID | NOT LEGAL ADVICE | NON-AUTHORIZING\nBody.";

const bindingRow = {
  authUserId: owner,
  shopifyCustomerId: customer,
  verifiedAt: "2026-12-02T13:00:00Z",
  verificationMethod: "verified_customer_account",
};
const entitlementRow = {
  authUserId: owner, orderId: order, offer: "premium" as const,
  grantedAt: "2026-12-02T13:00:00Z", revokedAt: null, expiresAt: null,
};
const proofRow = {
  granted: true as const, orderId: order, offer: "premium" as const,
  variantId: "gid://shopify/ProductVariant/68177215881437",
};

describe("Premium multi-round flow guard", () => {
  type RoundState = { claims: number; inputs: number; saved: number };
  function roundDeps(state: RoundState): PremiumRoundDependencies {
    return {
      authenticate: vi.fn(async () => owner),
      binding: vi.fn(async () => ({ ...bindingRow })),
      entitlement: vi.fn(async () => ({ ...entitlementRow })),
      verifyPayment: vi.fn(async () => ({ ...proofRow })),
      storageReady: vi.fn(async () => true),
      claimRound: vi.fn(async () => {
        if (state.claims >= 3) return 0;
        state.claims += 1;
        return state.claims;
      }),
      recordProvenanceInput: vi.fn(async () => {
        state.inputs += 1;
        return true;
      }),
      generateRoundReport: vi.fn(async () => ({ content: roundReport, generatedAt: "2026-12-02T14:05:00.000Z" })),
      saveRound: vi.fn(async () => {
        state.saved += 1;
        return state.saved;
      }),
      now: () => now,
    };
  }

  it("completes a round behind fresh proof, verified again before save", async () => {
    const state = { claims: 0, inputs: 0, saved: 0 };
    const d = roundDeps(state);
    const result = await runPremiumRound(token, order, { notice, contextNote: "Second paper arrived." }, d);
    expect(result).toEqual({ state: "completed", round: 1, remaining: 2, reportVersion: 1 });
    expect(d.verifyPayment).toHaveBeenCalledTimes(2);
    expect(state.inputs).toBe(1);
    expect(state.saved).toBe(1);
    expect(d.saveRound).toHaveBeenCalledWith(owner, order, expect.objectContaining({
      round: 1,
      generatedAt: "2026-12-02T14:05:00.000Z",
      descriptor: expect.objectContaining({
        documentTitle: "Fixture notice",
        contextNote: "Second paper arrived.",
        textChars: notice.noticeText.length,
      }),
    }));
  });

  it("enforces the round bound in the claim: the fourth round never reaches the provider", async () => {
    const state = { claims: 0, inputs: 0, saved: 0 };
    const d = roundDeps(state);
    for (let i = 0; i < 3; i += 1) {
      const result = await runPremiumRound(token, order, { notice }, d);
      expect(result.state).toBe("completed");
    }
    expect(await runPremiumRound(token, order, { notice }, d)).toEqual({ state: "exhausted" });
    expect(d.generateRoundReport).toHaveBeenCalledTimes(3);
    expect(state.saved).toBe(3);
  });

  it("keeps the claimed round consumed when the provider fails after the claim", async () => {
    const state = { claims: 0, inputs: 0, saved: 0 };
    const d = roundDeps(state);
    d.generateRoundReport = vi.fn(async () => null);
    expect(await runPremiumRound(token, order, { notice }, d)).toEqual({ state: "unavailable" });
    expect(d.claimRound).toHaveBeenCalledTimes(1);
    // The provenance input was recorded before the paid call; no output was saved.
    expect(state.inputs).toBe(1);
    expect(d.saveRound).not.toHaveBeenCalled();
    expect(state.claims).toBe(1);
  });

  it("requires an entitlement: no grant, no claim, no provider call", async () => {
    const state = { claims: 0, inputs: 0, saved: 0 };
    const d = roundDeps(state);
    d.entitlement = vi.fn(async () => null);
    expect(await runPremiumRound(token, order, { notice }, d)).toEqual({ state: "unavailable" });
    expect(d.claimRound).not.toHaveBeenCalled();
    expect(d.generateRoundReport).not.toHaveBeenCalled();
  });

  it("creates nothing when payment is unproven", async () => {
    const state = { claims: 0, inputs: 0, saved: 0 };
    const d = roundDeps(state);
    d.verifyPayment = vi.fn(async () => ({ granted: false as const, reason: "order_not_paid" as const }));
    expect(await runPremiumRound(token, order, { notice }, d)).toEqual({ state: "unavailable" });
    expect(d.claimRound).not.toHaveBeenCalled();
    expect(d.recordProvenanceInput).not.toHaveBeenCalled();
    expect(d.generateRoundReport).not.toHaveBeenCalled();
    expect(d.saveRound).not.toHaveBeenCalled();
  });

  it("denies cross-buyer rounds: another owner's grant never opens the flow", async () => {
    const state = { claims: 0, inputs: 0, saved: 0 };
    const d = roundDeps(state);
    d.entitlement = vi.fn(async () => ({ ...entitlementRow, authUserId: another }));
    expect(await runPremiumRound(token, order, { notice }, d)).toEqual({ state: "unavailable" });
    expect(d.claimRound).not.toHaveBeenCalled();
    const e = roundDeps(state);
    e.binding = vi.fn(async () => ({ ...bindingRow, authUserId: another }));
    expect(await runPremiumRound(token, order, { notice }, e)).toEqual({ state: "unavailable" });
    expect(e.verifyPayment).not.toHaveBeenCalled();
  });

  it("refuses an over-long context note before any claim", async () => {
    const state = { claims: 0, inputs: 0, saved: 0 };
    const d = roundDeps(state);
    expect(await runPremiumRound(token, order, { notice, contextNote: "x".repeat(1001) }, d))
      .toEqual({ state: "unavailable" });
    expect(d.claimRound).not.toHaveBeenCalled();
  });

  it("denies the round when revocation lands while the provider runs", async () => {
    const state = { claims: 0, inputs: 0, saved: 0 };
    const d = roundDeps(state);
    let calls = 0;
    d.entitlement = vi.fn(async () => {
      calls += 1;
      return calls === 1 ? { ...entitlementRow } : { ...entitlementRow, revokedAt: "2026-12-02T14:04:00Z" };
    });
    expect(await runPremiumRound(token, order, { notice }, d)).toEqual({ state: "unavailable" });
    expect(d.saveRound).not.toHaveBeenCalled();
    expect(state.claims).toBe(1);
  });
});

describe("Premium consolidated export guard", () => {
  const trail: PremiumProvenanceEntry[] = [{
    seq: 1, round: 1, kind: "round_input",
    documentTitle: "Fixture notice", documentType: "Notice", issuer: "Example issuer",
    contextNote: null, textChars: notice.noticeText.length,
    generatedAt: null, reportVersion: null, createdAt: "2026-12-02T14:00:00.000Z",
  }, {
    seq: 2, round: 1, kind: "round_output",
    documentTitle: null, documentType: null, issuer: null, contextNote: null,
    textChars: null, generatedAt: "2026-12-02T14:05:00.000Z", reportVersion: 1,
    createdAt: "2026-12-02T14:05:01.000Z",
  }];
  const roundLocation: PremiumReportLocation = {
    authUserId: owner, orderId: order, version: 1, scope: "round", round: 1,
    key: owner + "/123/premium-round-1.txt", mediaType: "text/plain;charset=utf-8",
  };

  type SavedConsolidated = [string, string, string, number, number];
  function consolidatedDeps(
    saved: SavedConsolidated[],
    overrides: Partial<PremiumConsolidatedDependencies> = {},
  ): PremiumConsolidatedDependencies {
    return {
      authenticate: vi.fn(async () => owner),
      binding: vi.fn(async () => ({ ...bindingRow })),
      entitlement: vi.fn(async () => ({ ...entitlementRow })),
      verifyPayment: vi.fn(async () => ({ ...proofRow })),
      completedRounds: vi.fn(async () => [1]),
      roundLocation: vi.fn(async () => ({ ...roundLocation })),
      latestConsolidated: vi.fn(async () => null),
      latestLocation: vi.fn(async () => ({ ...roundLocation })),
      readReportContent: vi.fn(async () => roundReport),
      provenance: vi.fn(async () => [...trail]),
      saveConsolidated: vi.fn(async (
        userId: string, orderId: string, content: string, through: number, version: number,
      ) => {
        saved.push([userId, orderId, content, through, version]);
        return true;
      }),
      now: () => now,
      ...overrides,
    };
  }

  it("rebuilds the consolidated export with rounds and the provenance trail", async () => {
    const saved: SavedConsolidated[] = [];
    const d = consolidatedDeps(saved);
    expect(await refreshPremiumConsolidatedReport(token, order, d)).toEqual({ state: "updated", version: 2 });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.[2]).toContain("CONSOLIDATED REPORT");
    expect(saved[0]?.[2]).toContain("ROUND 1 REPORT");
    expect(saved[0]?.[2]).toContain("PROVENANCE TRAIL");
    expect(saved[0]?.[2]).toContain("1. ROUND 1 INPUT");
    expect(saved[0]?.[3]).toBe(1);
    expect(saved[0]?.[4]).toBe(2);
  });

  it("reports already_current once the consolidated export covers every round", async () => {
    const saved: SavedConsolidated[] = [];
    const d = consolidatedDeps(saved, {
      latestConsolidated: vi.fn(async () => ({
        ...roundLocation, version: 2, scope: "consolidated" as const, round: 1,
      })),
    });
    expect(await refreshPremiumConsolidatedReport(token, order, d)).toEqual({ state: "already_current", version: 2 });
    expect(saved).toHaveLength(0);
  });

  it("is unavailable before any round completes and without an entitlement", async () => {
    const saved: SavedConsolidated[] = [];
    const none = consolidatedDeps(saved, { completedRounds: vi.fn(async () => []) });
    expect(await refreshPremiumConsolidatedReport(token, order, none)).toEqual({ state: "unavailable" });
    const noGrant = consolidatedDeps(saved, { entitlement: vi.fn(async () => null) });
    expect(await refreshPremiumConsolidatedReport(token, order, noGrant)).toEqual({ state: "unavailable" });
    expect(saved).toHaveLength(0);
  });
});

describe("Premium gated export access", () => {
  const roundLocation: PremiumReportLocation = {
    authUserId: owner, orderId: order, version: 1, scope: "round", round: 1,
    key: owner + "/123/premium-round-1.txt", mediaType: "text/plain;charset=utf-8",
  };
  const consolidatedLocation: PremiumReportLocation = {
    authUserId: owner, orderId: order, version: 2, scope: "consolidated", round: 1,
    key: owner + "/123/premium-consolidated.txt", mediaType: "text/plain;charset=utf-8",
  };

  function accessPorts(): PremiumReportPorts {
    return {
      authenticate: vi.fn(async () => owner),
      binding: vi.fn(async () => ({ ...bindingRow })),
      entitlement: vi.fn(async () => ({ ...entitlementRow, variantId: proofRow.variantId })),
      reportLocation: vi.fn(async (_userId: string, _orderId: string, selector) =>
        selector.scope === "round" ? { ...roundLocation } : { ...consolidatedLocation }),
      verify: vi.fn(async () => ({ ...proofRow })),
      privateBucket: vi.fn(async () => true),
      object: vi.fn(async (key: string) => ({
        bucketId: "tw-snapshot-reports", contentType: "text/plain;charset=utf-8",
        size: new TextEncoder().encode(key.includes("consolidated") ? consolidatedReport : roundReport).byteLength,
      })),
      download: vi.fn(async (key: string) => new Blob(
        [key.includes("consolidated") ? consolidatedReport : roundReport],
        { type: "text/plain;charset=utf-8" },
      )),
    };
  }

  it("serves a single round's report to the entitled owner", async () => {
    const ports = accessPorts();
    const result = await accessPremiumReport(token, order, { scope: "round", round: 1 }, ports, now);
    expect(result.state).toBe("ready");
    if (result.state === "ready") {
      expect(result.scope).toBe("round");
      expect(result.round).toBe(1);
      expect(result.version).toBe(1);
      expect(atob(result.base64)).toBe(roundReport);
    }
  });

  it("serves the consolidated export to the entitled owner", async () => {
    const ports = accessPorts();
    const result = await accessPremiumReport(token, order, { scope: "consolidated" }, ports, now);
    expect(result.state).toBe("ready");
    if (result.state === "ready") {
      expect(result.scope).toBe("consolidated");
      expect(result.version).toBe(2);
      // The base64 carries raw bytes; decode as UTF-8 like a real client
      // (the consolidated header contains an em dash).
      const bytes = Uint8Array.from(atob(result.base64), (ch) => ch.charCodeAt(0));
      expect(new TextDecoder().decode(bytes)).toBe(consolidatedReport);
    }
  });

  it("never serves a round export through the consolidated selector or vice versa", async () => {
    const ports = accessPorts();
    ports.reportLocation = vi.fn(async () => ({ ...roundLocation }));
    expect(await accessPremiumReport(token, order, { scope: "consolidated" }, ports, now))
      .toEqual({ state: "not_available" });
    expect(ports.download).not.toHaveBeenCalled();
  });

  it("denies access without an entitlement or with another buyer's grant", async () => {
    const ports = accessPorts();
    ports.entitlement = vi.fn(async () => null);
    expect(await accessPremiumReport(token, order, { scope: "round", round: 1 }, ports, now))
      .toEqual({ state: "not_available" });
    expect(ports.download).not.toHaveBeenCalled();
    const other = accessPorts();
    other.entitlement = vi.fn(async () => ({ ...entitlementRow, authUserId: another, variantId: proofRow.variantId }));
    expect(await accessPremiumReport(token, order, { scope: "consolidated" }, other, now))
      .toEqual({ state: "not_available" });
    expect(other.download).not.toHaveBeenCalled();
  });

  it("denies access when fresh payment proof fails or the variant is a lower tier", async () => {
    const ports = accessPorts();
    ports.verify = vi.fn(async () => ({ granted: false as const, reason: "order_cancelled_or_refunded" as const }));
    expect(await accessPremiumReport(token, order, { scope: "round", round: 1 }, ports, now))
      .toEqual({ state: "not_available" });
    const lower = accessPorts();
    lower.entitlement = vi.fn(async () => ({
      ...entitlementRow, variantId: "gid://shopify/ProductVariant/68177215324381",
    }));
    expect(await accessPremiumReport(token, order, { scope: "round", round: 1 }, lower, now))
      .toEqual({ state: "not_available" });
    expect(lower.download).not.toHaveBeenCalled();
  });

  it("rejects out-of-bound round selectors before any port call", async () => {
    const ports = accessPorts();
    expect(await accessPremiumReport(token, order, { scope: "round", round: 4 }, ports, now))
      .toEqual({ state: "not_available" });
    expect(ports.authenticate).not.toHaveBeenCalled();
  });
});

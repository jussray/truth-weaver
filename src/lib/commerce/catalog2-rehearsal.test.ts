import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { toStoredAnalysis } from "../counsel-document";
import { NOTICE_AUTHORITY } from "../notice-analyzer";
import { accessOrderReport, processPaidOrder, type OrderReportPorts, type OrderReportRow } from "./order-report-processing";
import { buildPaidReport } from "./paid-report";
import { renderPaidReportPdf } from "./paid-report-pdf";
import { REPORT_OFFERS, type ReportOfferKey } from "./report-catalog";
import { evaluateJussPayReportProof, type StoredClaim } from "./report-order-proof";
import { SNAPSHOT_REPORT_BUCKET } from "./snapshot-report-access";

/**
 * Pipeline rehearsals for the catalog-2 Guide and Bundle offers, extending the
 * Snapshot rehearsal pattern (order-report-rehearsal.test.ts) to the products
 * that had no end-to-end proof: order -> claim -> real PDF build -> owner-only
 * download, with revocation and fresh-proof gates exercised per product.
 */
const buyer = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const analysisId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const nonce = "b".repeat(43);
const clock = () => new Date("2026-11-27T19:01:00.000Z");

function fixtureAnalysis() {
  return toStoredAnalysis({
    documentTitle: "Fixture eviction notice",
    documentType: "Eviction notice",
    issuer: "Fixture Housing Authority",
    receivedDate: "2026-11-20",
    jurisdictionType: "state",
    jurisdictionDetail: "Pennsylvania",
  }, {
    plainWordsExplanation: "A housing authority sent you a paper claiming rent is owed. In plain words, it sets dates to answer and says to pay or leave.",
    criticalDeadlines: [
      { date: "2026-12-15", label: "Answer date stated in the notice", urgency: "critical", evidence: "You must answer on or before December 15, 2026.", needsVerification: true },
      { date: "2027-01-05", label: "Hearing date stated in the notice", urgency: "soon", evidence: "A hearing is scheduled for January 5, 2027.", needsVerification: true },
    ],
    obligations: [
      { action: "Pay the claimed rent balance of $850", claimedBy: "Fixture Housing Authority", evidence: "The notice claims $850 is owed.", needsVerification: true },
      { action: "Vacate the unit", claimedBy: "Fixture Housing Authority", evidence: "The notice says to vacate the premises.", needsVerification: true },
    ],
    nextSteps: [{ action: "Check the answer date with the court clerk.", timing: "Before 2026-12-15", needsVerification: true }],
    questionsForCounsel: [
      "Is the answer date counted in calendar days or business days?",
      "Does the claimed balance match the rent ledger?",
    ],
    uncertainties: ["The notice does not say how it was served."],
    authority: NOTICE_AUTHORITY,
    generatedAt: clock().toISOString(),
    model: "synthetic-fixture",
  }, clock());
}

/** Page count of a Snapshot-only report rendered from the same fixture analysis. */
async function snapshotBaselinePages(): Promise<number> {
  const bytes = await renderPaidReportPdf(
    buildPaidReport({ orderId: "gid://stripe/CheckoutSession/cs_live_baselineFixture", orderName: "Stripe BASELINE", offers: ["snapshot"], stored: fixtureAnalysis(), generatedAt: clock() }),
    clock(),
  );
  return (await PDFDocument.load(bytes)).getPageCount();
}

async function rehearse(offerKey: Extract<ReportOfferKey, "guide" | "bundle">, session: string) {
  const order = `gid://stripe/CheckoutSession/${session}`;
  const offer = REPORT_OFFERS[offerKey];
  const paid = {
    schema: "jusspay/truthweaver-paid-proof@v1", paid: true, sessionId: session,
    offerKey, userId: buyer, analysisId, claimNonce: nonce, amountTotalMinor: offer.priceUsd * 100,
    currency: "usd", createdAt: "2026-11-27T19:00:00.000Z",
  };
  let row: OrderReportRow | null = null;
  const claim: StoredClaim = { nonce, userId: buyer, analysisId, createdAt: "2026-11-27T18:55:00.000Z",
    expiresAt: "2026-11-28T18:55:00.000Z", consumedOrderGid: null };
  const key = `fixture-owner/${offerKey}.pdf`;
  const storage = new Map<string, Uint8Array>();
  const analysis = fixtureAnalysis();
  const proof = vi.fn(async () => evaluateJussPayReportProof(paid, order));
  const readOrder = vi.fn(async () => null);
  const ports: OrderReportPorts = {
    readJussPayProof: proof, readOrder, claim: async n => n === nonce ? claim : null,
    consumeClaim: async (n, gid) => {
      if (n !== nonce || (claim.consumedOrderGid && claim.consumedOrderGid !== gid)) return false;
      claim.consumedOrderGid = gid; return true;
    },
    report: async gid => gid === order ? row : null,
    insertReport: async input => { row = { ...input, createdAt: input.orderCreatedAt, status: "pending",
      storageKey: null, byteSize: null, revokedAt: null, readyAt: null }; },
    analysis: async (id, uid) => id === analysisId && uid === buyer ? analysis : null,
    newKey: () => key,
    upload: vi.fn(async (name, data) => { storage.set(name, data); return true; }),
    remove: async name => { storage.delete(name); },
    markReady: async (_gid, name, size, at) => {
      if (!row) return false; row = { ...row, status: "ready", storageKey: name, byteSize: size, readyAt: at.toISOString() }; return true;
    },
    markFailed: async () => { throw new Error("unexpected rehearsal failure"); },
  };

  // Test-mode orders never reach proof or storage.
  const testModeOrder = order.replace("cs_live_", "cs_test_");
  expect(await processPaidOrder(testModeOrder, ports, clock)).toEqual({ state: "denied", reason: "missing_proof" });
  expect(proof).not.toHaveBeenCalled();
  expect(ports.upload).not.toHaveBeenCalled();

  // A proof bound to another buyer mismatches the claim and builds nothing.
  proof.mockResolvedValueOnce(evaluateJussPayReportProof({ ...paid, userId: other }, order));
  expect(await processPaidOrder(order, ports, clock)).toEqual({ state: "denied", reason: "claim_mismatch" });
  expect(ports.upload).not.toHaveBeenCalled();

  // Processing is idempotent: ready state reached once, exactly one upload.
  expect(await processPaidOrder(order, ports, clock)).toEqual({ state: "ready", orderGid: order });
  expect(await processPaidOrder(order, ports, clock)).toEqual({ state: "ready", orderGid: order });
  expect(ports.upload).toHaveBeenCalledTimes(1);
  expect((await ports.report(order))?.offers).toEqual([offerKey]);

  const download = vi.fn(async (name: string) => {
    const bytes = storage.get(name); return bytes ? new Blob([Uint8Array.from(bytes)], { type: "application/pdf" }) : null;
  });
  const read = {
    authenticate: async (token: string) => token === "fixture-owner" ? buyer : token === "fixture-other" ? other : null,
    report: ports.report, readOrder, readJussPayProof: proof, privateBucket: async () => true,
    object: async (name: string) => storage.has(name) ?
      { bucketId: SNAPSHOT_REPORT_BUCKET, contentType: "application/pdf", size: storage.get(name)!.byteLength } : null,
    download,
  };

  // Owner-only gate: a non-owner token gets nothing and no download occurs.
  expect(await accessOrderReport("fixture-other", order, read)).toEqual({ state: "not_available" });
  expect(download).not.toHaveBeenCalled();

  // The owner downloads real PDF bytes, longer than a Snapshot-only report
  // from the same analysis, and the storage key never leaks into the result.
  const accepted = await accessOrderReport("fixture-owner", order, read);
  expect(accepted.state).toBe("ready");
  if (accepted.state !== "ready") throw new Error("missing PDF");
  const bytes = Uint8Array.from(atob(accepted.base64), c => c.charCodeAt(0));
  expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(await snapshotBaselinePages());
  expect(JSON.stringify(accepted)).not.toContain(key);
  expect(download).toHaveBeenCalledTimes(1);

  // Revocation: a revoked row is not downloadable even for the owner.
  const storedRow = await ports.report(order);
  if (!storedRow) throw new Error("missing row");
  storedRow.revokedAt = "2026-11-27T19:05:00.000Z";
  expect(await accessOrderReport("fixture-owner", order, read)).toEqual({ state: "not_available" });
  expect(download).toHaveBeenCalledTimes(1);
  storedRow.revokedAt = null;

  // Fresh-proof requirement: when payment proof no longer confirms, the
  // download flips to payment_not_confirmed and no bytes move.
  proof.mockResolvedValueOnce({ granted: false, reason: "missing_proof" });
  expect(await accessOrderReport("fixture-owner", order, read)).toEqual({ state: "payment_not_confirmed" });
  expect(download).toHaveBeenCalledTimes(1);
  expect(readOrder).not.toHaveBeenCalled();
}

describe("catalog-2 pipeline rehearsals", () => {
  it("rehearses a Guide order through real PDF rendering and owner-only download", async () => {
    await rehearse("guide", "cs_live_guideCatalog2Fixture");
  });

  it("rehearses a Bundle order through real PDF rendering and owner-only download", async () => {
    await rehearse("bundle", "cs_live_bundleCatalog2Fixture");
  });
});

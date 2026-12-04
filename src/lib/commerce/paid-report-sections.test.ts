import { inflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { toStoredAnalysis } from "../counsel-document";
import { NOTICE_AUTHORITY, type NoticeAnalyzerResult } from "../notice-analyzer";
import { buildPaidReport, type PaidReportDocument, type ReportBlock } from "./paid-report";
import { renderPaidReportPdf } from "./paid-report-pdf";

const result: NoticeAnalyzerResult = {
  plainWordsExplanation: "Your landlord sent you a paper that says you must pay $1,200 in rent or leave. The paper gives you 10 days.",
  criticalDeadlines: [{ date: "2026-11-01", label: "Pay or vacate", urgency: "critical", evidence: "within 10 days", needsVerification: true }],
  obligations: [{ action: "Pay $1,200 rent", claimedBy: "Landlord LLC", evidence: "Pay $1,200", needsVerification: true }],
  nextSteps: [{ action: "Check the 10-day period against the official court rules for your area.", timing: "within 10 days", needsVerification: true }],
  questionsForCounsel: ["Is a 10-day notice valid in Philadelphia?"],
  uncertainties: ["Service method unknown"],
  authority: NOTICE_AUTHORITY,
  generatedAt: "2026-10-25T06:00:00.000Z",
  model: "test-fixture",
};

const meta = {
  documentTitle: "Notice to Quit",
  documentType: "Eviction notice",
  issuer: "Landlord LLC",
  receivedDate: "2026-10-20",
  jurisdictionType: "state" as const,
  jurisdictionDetail: "Pennsylvania",
};

const stored = toStoredAnalysis(meta, result, new Date("2026-10-25T06:00:00Z"));

function buildDoc(offers: Array<"snapshot" | "bundle">): PaidReportDocument {
  return buildPaidReport({
    orderId: "fixture-order-1",
    orderName: "#1001",
    offers,
    stored,
    generatedAt: new Date("2026-10-25T07:00:00Z"),
  });
}

function blockText(block: ReportBlock): string {
  switch (block.type) {
    case "subheading":
    case "paragraph":
      return block.text;
    case "bullets":
    case "numbered":
      return block.items.join("\n");
    case "item":
      return [block.title, ...block.lines, block.flag ?? ""].join("\n");
    case "fields":
      return block.rows.map(([label, value]) => `${label}: ${value}`).join("\n");
    case "blanks":
      return block.label;
    case "table":
      return [...block.columns, ...block.rows.flat()].join("\n");
    case "letter":
      return block.lines.join("\n");
  }
}

function snapshotPartText(doc: PaidReportDocument): string {
  const part = doc.parts.find((p) => p.kind === "snapshot");
  if (!part) throw new Error("paid report has no snapshot part");
  return part.blocks.map(blockText).join("\n");
}

/** Extracts the drawn text layer: literal strings from the content streams, flate-decoded where needed. */
function pdfTextLayer(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString("latin1");
  let corpus = raw;
  const streamPattern = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamPattern.exec(raw)) !== null) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) continue;
    try {
      corpus += "\n" + inflateSync(Buffer.from(raw.slice(start, end), "latin1")).toString("latin1");
    } catch {
      // Not a flate stream; the raw corpus already covers uncompressed content.
    }
  }
  const strings: string[] = [];
  // pdf-lib draws text as hex strings (<…> Tj); literal (… ) Tj handled too.
  const textPattern = /(?:\(((?:\\.|[^\\()])*)\)|<([0-9A-Fa-f]+)>)\s*(?:Tj|TJ|')/g;
  let shown: RegExpExecArray | null;
  while ((shown = textPattern.exec(corpus)) !== null) {
    if (shown[2] !== undefined) {
      strings.push(Buffer.from(shown[2], "hex").toString("latin1"));
    } else {
      strings.push(
        shown[1]!
          .replace(/\\([()\\])/g, "$1")
          .replace(/\\[nrtbf]/g, " ")
          .replace(/\\[0-7]{1,3}/g, " "),
      );
    }
  }
  return strings.join(" ").replace(/\s+/g, " ");
}

describe("Paid report plain-words and next-steps integration", () => {
  it("carries both sections in the snapshot part, plain words first and next steps after the demands", () => {
    const text = snapshotPartText(buildDoc(["snapshot"]));
    expect(text).toContain("In plain words");
    expect(text).toContain("Your landlord sent you a paper that says you must pay $1,200 in rent or leave.");
    expect(text).toContain("Explained from your notice only — not verified law");
    expect(text).toContain("Your next steps");
    expect(text).toContain("Check the 10-day period against the official court rules for your area.");
    expect(text).toContain("When: within 10 days (as stated in your notice)");
    expect(text).toContain("Needs official verification");
    const plainWordsAt = text.indexOf("In plain words");
    const deadlinesAt = text.indexOf("Stated dates & deadlines");
    const demandsAt = text.indexOf("Sender's claimed demands");
    const nextStepsAt = text.indexOf("Your next steps");
    const questionsAt = text.indexOf("Questions to raise with qualified counsel");
    expect(plainWordsAt).toBeGreaterThanOrEqual(0);
    expect(plainWordsAt).toBeLessThan(deadlinesAt);
    expect(nextStepsAt).toBeGreaterThan(demandsAt);
    expect(nextStepsAt).toBeLessThan(questionsAt);
  });

  it("carries both sections into composed multi-kind documents (bundle)", () => {
    const text = snapshotPartText(buildDoc(["bundle"]));
    expect(text).toContain("In plain words");
    expect(text).toContain("Your next steps");
    expect(text).toContain("Check the 10-day period against the official court rules for your area.");
  });

  it("renders both sections into the paid PDF text layer", async () => {
    const bytes = await renderPaidReportPdf(buildDoc(["snapshot"]), new Date("2026-10-25T07:00:00Z"));
    expect(Buffer.from(bytes.subarray(0, 4)).toString("latin1")).toBe("%PDF");
    const text = pdfTextLayer(bytes);
    expect(text).toContain("In plain words");
    expect(text).toContain("landlord sent you a paper");
    expect(text).toContain("Your next steps");
    expect(text).toContain("Check the 10-day period");
    expect(text.indexOf("In plain words")).toBeLessThan(text.indexOf("Stated dates & deadlines"));
    expect(text.indexOf("Your next steps")).toBeGreaterThan(text.indexOf("Sender's claimed demands"));
  });
});

import { describe, expect, it } from "vitest";
import { toStoredAnalysis, type StoredCounselAnalysis } from "../counsel-document";
import { NOTICE_AUTHORITY } from "../notice-analyzer";
import { buildPaidReport, type ReportBlock, type ReportPart } from "./paid-report";
import { reportKindsFor } from "./report-catalog";

/**
 * Per-kind render proof for the catalog-2 offers (Guide / Templates / Course /
 * Bundle). The Snapshot rehearsal proves the delivery pipe; these tests prove
 * each part's generator actually produces the content its catalog copy
 * promises, from one fixture saved analysis. A part that silently empties
 * fails here.
 */
const generatedAt = new Date("2026-11-27T19:01:00.000Z");

export function fixtureAnalysis(): StoredCounselAnalysis {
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
    generatedAt: generatedAt.toISOString(),
    model: "synthetic-fixture",
  }, generatedAt);
}

function build(offers: Parameters<typeof buildPaidReport>[0]["offers"]) {
  return buildPaidReport({
    orderId: "gid://stripe/CheckoutSession/cs_live_renderFixture",
    orderName: "Stripe FIXTURE",
    offers,
    stored: fixtureAnalysis(),
    generatedAt,
  });
}

function subheadings(part: ReportPart): string[] {
  return part.blocks.filter((b): b is Extract<ReportBlock, { type: "subheading" }> => b.type === "subheading").map((b) => b.text);
}

function partText(part: ReportPart): string {
  const chunks: string[] = [part.title, part.intro];
  for (const block of part.blocks) {
    if (block.type === "subheading" || block.type === "paragraph") chunks.push(block.text);
    else if (block.type === "bullets" || block.type === "numbered") chunks.push(...block.items);
    else if (block.type === "fields") for (const [key, value] of block.rows) chunks.push(key, value);
    else if (block.type === "item") chunks.push(block.title, ...block.lines, block.flag ?? "");
    else if (block.type === "blanks") chunks.push(block.label);
    else if (block.type === "table") chunks.push(...block.columns, ...block.rows.flat());
    else if (block.type === "letter") chunks.push(...block.lines);
  }
  return chunks.join("\n");
}

describe("Guide render proof", () => {
  const doc = build(["guide"]);
  const [part] = doc.parts;
  const text = partText(part!);

  it("renders exactly the guide part", () => {
    expect(doc.parts).toHaveLength(1);
    expect(part!.kind).toBe("guide");
    expect(part!.title).toBe("Notice Response Guide");
  });

  it("contains the timeline with the fixture's stated dates, each flagged not yet verified", () => {
    expect(subheadings(part!)).toContain("Your timeline");
    expect(text).toContain("2026-12-15: Answer date stated in the notice");
    expect(text).toContain("2027-01-05: Hearing date stated in the notice");
    const items = part!.blocks.filter((b): b is Extract<ReportBlock, { type: "item" }> => b.type === "item");
    const timeline = items.filter((i) => i.title.includes("stated in the notice"));
    expect(timeline).toHaveLength(2);
    for (const item of timeline) expect(item.flag).toBe("Stated date only. Not yet verified.");
  });

  it("contains the step-by-step plan and a per-demand breakdown for each fixture obligation", () => {
    expect(subheadings(part!)).toContain("Step-by-step plan");
    expect(subheadings(part!)).toContain("Each demand, one at a time");
    const plan = part!.blocks.find((b) => b.type === "numbered" && b.items.length === 7);
    expect(plan).toBeDefined();
    const items = part!.blocks.filter((b): b is Extract<ReportBlock, { type: "item" }> => b.type === "item");
    const demands = items.filter((i) => i.flag === "Validity not verified against governing law.");
    expect(demands.map((d) => d.title)).toEqual(["Pay the claimed rent balance of $850", "Vacate the unit"]);
    for (const demand of demands) {
      expect(demand.lines).toContain("Claimed by: Fixture Housing Authority");
    }
    expect(text).toContain("From the notice: The notice claims $850 is owed.");
  });

  it("contains the governing-law layers for the fixture's place", () => {
    expect(subheadings(part!)).toContain("How to find the governing law for Pennsylvania (U.S. state or territory)");
    expect(text).toContain("The official website of the Pennsylvania (U.S. state or territory) legislature for the current statutes or code.");
    expect(text).toContain("The state judiciary's website for court rules, official forms and self-help pages.");
  });

  it("contains the fixture's counsel questions plus the standing ones, and the uncertainties", () => {
    expect(subheadings(part!)).toContain("Questions to bring to a lawyer");
    expect(text).toContain("Is the answer date counted in calendar days or business days?");
    expect(text).toContain("Does the claimed balance match the rent ledger?");
    expect(text).toContain("What is the real deadline in my situation, and how is it counted?");
    expect(subheadings(part!)).toContain("Still unknown");
    expect(text).toContain("The notice does not say how it was served.");
  });
});

describe("Templates render proof", () => {
  const doc = build(["templates"]);
  const [part] = doc.parts;
  const text = partText(part!);
  const tables = part!.blocks.filter((b): b is Extract<ReportBlock, { type: "table" }> => b.type === "table");

  it("renders exactly the templates part with all four tools", () => {
    expect(doc.parts).toHaveLength(1);
    expect(part!.kind).toBe("templates");
    expect(part!.title).toBe("Notice Response Templates");
    expect(subheadings(part!)).toEqual(expect.arrayContaining([
      "Deadline tracker",
      "Records and communications log",
      "Request for information: letter outline",
      "What not to send without advice",
      "Lawyer intake sheet",
    ]));
  });

  it("prefills the deadline tracker with the fixture's stated dates", () => {
    const [tracker] = tables;
    expect(tracker!.columns).toEqual(["Stated in notice", "What it is", "Verified date and rule", "Done"]);
    expect(tracker!.rows).toEqual([
      ["2026-12-15", "Answer date stated in the notice", "", ""],
      ["2027-01-05", "Hearing date stated in the notice", "", ""],
    ]);
  });

  it("includes a blank records log", () => {
    const [, log] = tables;
    expect(log!.columns).toEqual(["Date", "Who", "How (mail, email, call, visit)", "What was said or sent"]);
    expect(log!.rows).toEqual([]);
    expect(log!.blankRows).toBeGreaterThan(0);
  });

  it("addresses the request-for-information letter outline from the fixture's notice metadata", () => {
    const letter = part!.blocks.find((b): b is Extract<ReportBlock, { type: "letter" }> => b.type === "letter");
    expect(letter).toBeDefined();
    expect(letter!.lines).toContain("To: Fixture Housing Authority");
    expect(letter!.lines).toContain("Re: Fixture eviction notice, received 2026-11-20");
    expect(text).toContain("Statements admitting what happened or what you owe.");
  });

  it("prefills the lawyer intake sheet from the fixture analysis", () => {
    const fields = part!.blocks.filter((b): b is Extract<ReportBlock, { type: "fields" }> => b.type === "fields");
    const intake = fields[fields.length - 1]!;
    expect(intake.rows).toContainEqual(["Notice", "Fixture eviction notice"]);
    expect(intake.rows).toContainEqual(["From", "Fixture Housing Authority"]);
    expect(intake.rows).toContainEqual(["Stated dates", "2026-12-15 (Answer date stated in the notice); 2027-01-05 (Hearing date stated in the notice)"]);
    expect(text).toContain("Is the answer date counted in calendar days or business days?");
    expect(text).toContain("Does the claimed balance match the rent ledger?");
  });
});

describe("Course render proof", () => {
  const doc = build(["course"]);
  const [part] = doc.parts;
  const text = partText(part!);
  const LESSONS = [
    "Lesson 1: Reading a legal notice",
    "Lesson 2: Dates and deadlines",
    "Lesson 3: Finding the governing law",
    "Lesson 4: Evidence and records",
    "Lesson 5: Getting help",
  ];

  it("renders exactly the course part with five lessons in order", () => {
    expect(doc.parts).toHaveLength(1);
    expect(part!.kind).toBe("course");
    expect(part!.title).toBe("Notice Basics Course");
    const heads = subheadings(part!);
    expect(heads.filter((h) => h.startsWith("Lesson "))).toEqual(LESSONS);
    expect(heads[heads.length - 1]).toBe("Self-check answers");
  });

  it("applies exercises to the fixture's own notice", () => {
    expect(text).toContain("Your analysis read the document as: Eviction notice, from Fixture Housing Authority.");
    expect(text).toContain("It found 2 demand(s) and 2 stated date(s).");
    expect(text).toContain("2026-12-15: Answer date stated in the notice (not yet verified)");
    expect(text).toContain("2027-01-05: Hearing date stated in the notice (not yet verified)");
    expect(text).toContain("From your analysis: Is the answer date counted in calendar days or business days?");
  });

  it("ends with a self-check answer key matching the lessons' questions", () => {
    const blocks = part!.blocks;
    const answersAt = blocks.findIndex((b) => b.type === "subheading" && b.text === "Self-check answers");
    expect(answersAt).toBeGreaterThan(-1);
    const key = blocks[answersAt + 1];
    expect(key?.type).toBe("numbered");
    if (key?.type !== "numbered") throw new Error("answer key missing");
    // 2 + 2 + 2 + 1 + 1 self-check questions across the five lessons.
    expect(key.items).toHaveLength(8);
    for (const item of key.items) expect(item).toContain(" Answer: ");
    expect(key.items[0]).toContain("Does a notice from a private sender, on its own, decide that you are in the wrong?");
  });
});

describe("Bundle composition proof", () => {
  it("expands kinds in catalog order, de-duplicated", () => {
    expect(reportKindsFor(["bundle"])).toEqual(["snapshot", "guide", "templates", "course"]);
    expect(reportKindsFor(["bundle", "guide"])).toEqual(["snapshot", "guide", "templates", "course"]);
    expect(reportKindsFor(["guide", "templates"])).toEqual(["guide", "templates"]);
    expect(reportKindsFor(["course", "snapshot"])).toEqual(["snapshot", "course"]);
  });

  it("renders all four parts exactly once for a bundle order", () => {
    const doc = build(["bundle"]);
    expect(doc.parts.map((p) => p.kind)).toEqual(["snapshot", "guide", "templates", "course"]);
    expect(doc.parts.map((p) => p.title)).toEqual([
      "Notice Snapshot",
      "Notice Response Guide",
      "Notice Response Templates",
      "Notice Basics Course",
    ]);
  });

  it("de-duplicates when a bundle order also names a component offer", () => {
    const doc = build(["bundle", "guide"]);
    expect(doc.parts.map((p) => p.kind)).toEqual(["snapshot", "guide", "templates", "course"]);
    expect(doc.parts.filter((p) => p.kind === "guide")).toHaveLength(1);
  });

  it("renders exactly the named parts for a multi-offer order", () => {
    const doc = build(["guide", "templates"]);
    expect(doc.parts.map((p) => p.kind)).toEqual(["guide", "templates"]);
  });
});

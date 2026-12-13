import { describe, expect, it } from "vitest";
import { PARTNER_INTEREST_CATEGORY, PARTNER_INTEREST_DISCLOSURE, partnerInterestRow, partnerInterestSchema } from "./partner-interest";

const valid = { full_name: "Test Lawyer", contact_email: "lawyer@example.org", licensed_jurisdictions: "Pennsylvania", practice_areas: "Housing", confirm_own_details: true as const };

describe("partner-lawyer interest", () => {
  it("accepts a minimal real-details submission and fills optional fields", () => {
    const parsed = partnerInterestSchema.parse(valid);
    expect(parsed).toMatchObject({ firm: "", message: "", contact_phone: "", website: "" });
  });
  it("requires explicit confirmation of own details", () => {
    expect(partnerInterestSchema.safeParse({ ...valid, confirm_own_details: false }).success).toBe(false);
    const { confirm_own_details: _omit, ...rest } = valid;
    expect(partnerInterestSchema.safeParse(rest).success).toBe(false);
  });
  it("rejects bots that fill the hidden field", () => {
    expect(partnerInterestSchema.safeParse({ ...valid, website: "https://spam.example" }).success).toBe(false);
  });
  it("rejects forged ownership, status, approval or payment fields", () => {
    for (const forged of [{ user_id: "other" }, { status: "approved" }, { category: "housing_urgent" }, { launch_hold: false }, { paid: true }])
      expect(partnerInterestSchema.safeParse({ ...valid, ...forged }).success).toBe(false);
  });
  it("rejects invalid email, phone and oversize input", () => {
    expect(partnerInterestSchema.safeParse({ ...valid, contact_email: "not-an-email" }).success).toBe(false);
    expect(partnerInterestSchema.safeParse({ ...valid, contact_phone: "<script>" }).success).toBe(false);
    expect(partnerInterestSchema.safeParse({ ...valid, message: "x".repeat(3001) }).success).toBe(false);
  });
  it("builds an unverified, new inquiry row without ownership", () => {
    const row = partnerInterestRow(partnerInterestSchema.parse({ ...valid, firm: "Test Firm", message: "Hello" }));
    expect(row).toMatchObject({ category: PARTNER_INTEREST_CATEGORY, status: "new", urgency: "normal", epistemic_status: "ALLEGED_FACT", jurisdiction: "Pennsylvania", contact_phone: null });
    expect(row.summary).toContain("not verified");
    expect(row.summary).toContain("Firm: Test Firm");
    expect(row).not.toHaveProperty("user_id");
  });
  it("states that interest is not an agreement and no fees are shared", () => {
    expect(PARTNER_INTEREST_DISCLOSURE).toMatch(/not an application/);
    expect(PARTNER_INTEREST_DISCLOSURE).toMatch(/never takes a share of legal fees/);
  });
});

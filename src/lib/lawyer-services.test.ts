import { describe, it, expect, vi } from "vitest";
import { LAWYER_SERVICES, emptyPacket, packetSchema, lawyerProfileSchema, feeShareDecision, requireServiceRelease } from "./lawyer-services";
import { createJussPayCheckoutSession } from "./commerce/jusspay-stripe.server";
describe("Lawyer service launch boundaries", () => {
  it("keeps both proposed platform products in test-only draft state", () => {
    expect(LAWYER_SERVICES.listing).toMatchObject({ status: "draft", mode: "sandbox", interval: "month" });
    expect(LAWYER_SERVICES.casePrep).toMatchObject({ status: "draft", mode: "sandbox", interval: "session" });
    expect(LAWYER_SERVICES.liveCharging).toBe(false);
  });
  it("cannot send a packet or charge before founder and partner sign-off", () => {
    expect(requireServiceRelease).toThrow("founder and a partner lawyer");
  });
  it.each(["Arizona ABS", "Utah sandbox", "New Jersey", "New York", ""])("does not enable fee sharing for %s", place => {
    expect(feeShareDecision(place).allowed).toBe(false);
  });
  it("rejects client ownership, recipient, status and payment claims in packet input", () => {
    const valid = { ...emptyPacket, title: "Test packet", jurisdiction: "Pennsylvania" };
    expect(packetSchema.safeParse(valid).success).toBe(true);
    for (const forged of [{user_id:"other"},{lawyer_profile_id:"other"},{status:"sent"},{paid:true},{share_consent_at:"now"}])
      expect(packetSchema.safeParse({...valid,...forged}).success).toBe(false);
  });
  it("rejects oversize private packet input", () => {
    expect(packetSchema.safeParse({...emptyPacket,title:"Test",jurisdiction:"PA",timeline:"x".repeat(10001)}).success).toBe(false);
  });
  it("rejects unsafe lawyer payment links and self-approval", () => {
    const profile = {display_name:"Test",jurisdiction:"PA",practice_areas:"Housing",scope:"Consultation",exclusions:"No representation",session_price_cents:10000,payment_url:"https://example.org/pay"};
    expect(lawyerProfileSchema.safeParse(profile).success).toBe(true);
    for (const payment_url of ["http://example.org","javascript:alert(1)","https://user:password@example.org/pay"])
      expect(lawyerProfileSchema.safeParse({...profile,payment_url}).success).toBe(false);
    expect(lawyerProfileSchema.safeParse({...profile,status:"approved",launch_hold:false}).success).toBe(false);
  });
  it("retires new Snapshot checkout without calling a provider", async () => {
    const request = vi.spyOn(globalThis,"fetch");
    await expect(createJussPayCheckoutSession({offerKey:"snapshot",userId:"test",analysisId:"test",claimNonce:"test",successUrl:"https://example.org",cancelUrl:"https://example.org"}, undefined)).rejects.toThrow("retired");
    expect(request).not.toHaveBeenCalled(); request.mockRestore();
  });
});

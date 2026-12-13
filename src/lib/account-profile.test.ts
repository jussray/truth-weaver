import { describe, expect, it } from "vitest";
import { normalizeProfile } from "./account-profile";
describe("private profile input", () => {
  it("trims names and permits removing an avatar", () => {
    expect(normalizeProfile(" Juss ", " ")).toEqual({ display_name: "Juss", avatar_url: null });
  });
  it("accepts public HTTPS image links", () => {
    expect(normalizeProfile("Juss", "https://example.com/avatar.png").avatar_url).toBe("https://example.com/avatar.png");
  });
  it("rejects names longer than the private profile limit", () => {
    expect(() => normalizeProfile("a".repeat(81), "")).toThrow("80");
  });
  for (const url of ["http://example.com/a", "javascript:alert(1)", "data:image/png;base64,AA", "https://user:password@example.com/a"]) {
    it(`rejects unsafe avatar input ${url.split(":")[0]}`, () => {
      expect(() => normalizeProfile("Juss", url)).toThrow("HTTPS");
    });
  }
});
import { describe, expect, it } from "vitest";
import { safeAccountPath } from "./account-entry";

describe("post-login return destination", () => {
  it("keeps intended internal destinations", () => {
    expect(safeAccountPath("/dashboard")).toBe("/dashboard");
    expect(safeAccountPath("/merchant/orders")).toBe("/merchant/orders");
    expect(safeAccountPath("/dashboard?tab=reports#recent")).toBe("/dashboard?tab=reports#recent");
  });
  it("fails closed for external, ambiguous or malformed destinations", () => {
    for (const path of [undefined, "", "https://example.invalid", "//example.invalid", "/\\example.invalid", "/%2fexample.invalid", "/%5cexample.invalid", "/\n/example.invalid", "/%0a/example.invalid", "/%zz"]) {
      expect(safeAccountPath(path)).toBe("/dashboard");
    }
  });
  it("rejects normalized double-slash paths", () => {
    expect(safeAccountPath("/a/..//example.invalid")).toBe("/dashboard");
  });
});

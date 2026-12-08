import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * Guard for the 2026-12-02 audit finding: the research server function requires a
 * signed-in free account, so no public copy may claim research is free "without an
 * account". (In-browser notice scanning genuinely is account-free; that claim is
 * about scanning, not research, and stays.)
 */
describe("free research copy guard", () => {
  const faq = readFileSync("src/components/storefront/faq.tsx", "utf8");
  const shop = readFileSync("src/routes/shop.tsx", "utf8");
  const llms = readFileSync("public/llms.txt", "utf8");

  it("home FAQ says research is free with a free account, never without an account", () => {
    expect(faq).not.toMatch(/research by location is free without an account/i);
    expect(faq).toMatch(/research by location is free with a free account/i);
  });

  it("shop intro says research is free with a free account, never without an account", () => {
    expect(shop).not.toMatch(/location without an account/i);
    expect(shop).toMatch(/location\s+with a free account/i);
  });

  it("llms.txt says research is free with a free account, never without an account", () => {
    expect(llms).not.toMatch(/legal research[^.\n]*free without an account/i);
    expect(llms).toMatch(/legal research is free with a free account/i);
  });
});

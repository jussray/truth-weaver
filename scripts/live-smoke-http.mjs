#!/usr/bin/env node
// Read-only HTTP smoke checks for the live Truth Weaver and Jussco sites.
// Usage: node scripts/live-smoke-http.mjs   (exits 1 on any failure)
// The company portfolio identifies the product; feature copy belongs to the product page.
const cardSlug = "truth-weaver";
const cardName = "Truth Weaver Counsel";
const productUrl = "https://truthweaver.jussco.company";
function companyCardHtml(body) {
  const cards = [...body.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article\s*>/gi)]
    .filter(([, attributes]) => /(?:^|\s)data-slug=["']truth-weaver["']/i.test(attributes));
  return cards.length === 1
    && /<h3\b[^>]*>\s*Truth Weaver Counsel\s*<\/h3>/i.test(cards[0][2])
    && /<a\b[^>]*\shref=["']https:\/\/truthweaver\.jussco\.company\/?["']/i.test(cards[0][2]);
}
function companyCardJson(body) {
  let portfolio;
  try { portfolio = JSON.parse(body); } catch { return false; }
  if (!Array.isArray(portfolio?.projects)) return false;
  const cards = portfolio.projects.filter((p) => p?.slug === cardSlug);
  return cards.length === 1 && cards[0].name === cardName
    && [productUrl, productUrl + "/"].includes(cards[0].link);
}
const checks = [
  { url: "https://truthweaver.jussco.company/", status: 200, includes: ["Truth Weaver"] },
  { url: "https://truthweaver.jussco.company/lawyers", status: 200, includes: ["Human help, with clear fees", "Case Prep"] },
  { url: "https://truthweaver.jussco.company/notice-analyzer", status: 200 },
  { url: "https://truthweaver.jussco.company/this-route-should-not-exist-smoke", status: 404 },
  { url: "https://www.jussco.company/", status: 200 },
  { url: "https://www.jussco.company/portfolio", status: 200, validate: companyCardHtml },
  { url: "https://www.jussco.company/data/portfolio.json", status: 200, validate: companyCardJson },
];
if (process.env.TRUTH_WEAVER_EXPECT_PARTNER_INTEREST === "true") {
  checks.push({ url: "https://truthweaver.jussco.company/lawyers", status: 200, includes: ["Express partner interest"] });
}
let failed = 0;
for (const c of checks) {
  try {
    const res = await fetch(c.url, { redirect: "follow", headers: { "user-agent": "truth-weaver-live-smoke/1" }, signal: AbortSignal.timeout(20_000) });
    const body = await res.text();
    const missing = (c.includes ?? []).filter((s) => !body.includes(s));
    if (c.validate && !c.validate(body)) missing.push("Truth Weaver portfolio card identity");
    const ok = res.status === c.status && missing.length === 0;
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"} ${res.status} ${c.url}${missing.length ? ` missing: ${missing.join(" | ")}` : ""}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ERR ${c.url} ${err instanceof Error ? err.message : err}`);
  }
}
console.log(`${checks.length - failed}/${checks.length} live checks passed`);
process.exit(failed ? 1 : 0);

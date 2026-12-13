#!/usr/bin/env node
// Read-only HTTP smoke checks for the live Truth Weaver and Jussco sites.
// Usage: node scripts/live-smoke-http.mjs   (exits 1 on any failure)
const checks = [
  { url: "https://truthweaver.jussco.company/", status: 200, includes: ["Truth Weaver"] },
  { url: "https://truthweaver.jussco.company/lawyers", status: 200, includes: ["Human help, with clear fees", "Case Prep"] },
  { url: "https://truthweaver.jussco.company/notice-analyzer", status: 200 },
  { url: "https://truthweaver.jussco.company/this-route-should-not-exist-smoke", status: 404 },
  { url: "https://www.jussco.company/", status: 200 },
  { url: "https://www.jussco.company/portfolio", status: 200, includes: ["Case Prep"] },
  { url: "https://www.jussco.company/data/portfolio.json", status: 200, includes: ["Truth Weaver", "Case Prep"] },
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

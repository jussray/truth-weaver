# Roadmap

## Signup and published inbox verification (2026-12-11)
- [x] Mount managed Apple and Google signup controls; regression tests verify identity-before-navigation and safe return paths. Real provider sign-in remains unverified.
- [ ] Verify published founder inbox and preferences ownership; production session availability is not established.
- [ ] Shopify custom-app installation: requires installation by the store owner in Shopify Dev Dashboard; draft tools cannot install apps.
- [x] Add private display name and avatar; desktop/mobile test-account save/reload, avatar removal, image failure/recovery and foreign/anonymous profile denial verified. Existing preferences and roles remain unchanged.
- [x] Reconcile the refreshed draft with current main, preserving security and lawyer-service changes; profile migration/snapshot renumbered to 0011. Focused tests, browser checks and automatic preview compilation pass; no publication.


## Selected security repairs (2026-12-11)
- [x] Restrict merchant role checks to the authenticated caller in the live database.
- [x] Replace reusable Snapshot report links with bounded private bytes and revocation rechecks; 572 Vitest, 2 Node and 21 Python tests pass, focused lint and preview build pass, and a live signed-in check confirmed foreign merchant-role denial.

## Paid reports + catalog launch (2026-11-04, founder approved)
- [x] Fix the 8 merchant `any` typing errors (full lint: 0 errors).
- [ ] Report catalog: Guide / Templates / Course / Bundle offers, each delivering its own paid PDF built from the buyer's saved analysis.
- [ ] Server-side PDF renderer + per-kind report builders with tests.
- [ ] Database: saved analyses (opt-in, server-written), purchase claims, one report per paid order (service-role only).
- [ ] Notice Analyzer: signed-in opt-in "save to my account" path.
- [ ] Cart: report products require sign-in + a saved analysis; checkout carries a hidden server-issued claim.
- [ ] Paid-order processing: webhook + "check for my purchase" reconcile → fresh Admin proof → generate + store PDF.
- [ ] /fulfillment: paid reports per order, analysis view, bounded private download.
- [ ] Shop + product pages: new catalog, delivery explanation.
- [ ] Create the 4 Shopify products (needs Shopify re-login + approval cards).
- [ ] Merchant store setup: order-notification registration + publish/draft control (works once the custom app is installed).
- [ ] Verify GitHub link end to end (repo main == project head). Connecting/switching sync is a Lovable settings step only the founder can do.
- [ ] Install the user-owned custom Shopify app. Blocked: founder action in Shopify Dev Dashboard (token probe 2026-11-04: `app_not_installed`).
- [ ] Publish Snapshot + real paid checkout end to end. Blocked: app install, then founder pays with a real card.


## Focused Shopify token repair (2026-11-01)
- [x] Replace static-only Admin acquisition with pinned-shop client credentials, bounded per-instance cache, and denial tests; preserve merchant-only legacy fallback.
- [x] 112 focused / 227 total Vitest + 2 Node tests pass; touched lint and automatic preview compilation pass. Desktop/mobile fulfillment and merchant sign-in denial and real 503 secret_missing fallback pass without page errors/overflow.
- [ ] Canonical sync and exact-head production repair proof. GitHub main and successful Vercel deployment still report predecessor 37591bfd; no manual merge/deploy. Full lint blocked by 8 pre-existing merchant any errors; no unrelated typing changes.
- [ ] Production custom-app payment proof. Blocked: user-owned app creation/installation in the same Shopify organization, secure intended-app credentials and separate webhook secret; no provider changes authorized here.

## Focused private Snapshot retrieval (2026-10-31)
- [x] Replace signed URLs with bounded private binary transfer (524288 bytes), token-only newest-owned-order selection and an explicit paid-report check control. 193 Vitest + 2 Node tests and touched lint pass; preview typecheck/build OK; desktop/mobile sign-in gates pass. Authenticated paid retrieval remains unproved without an existing account and real report.
- [x] Add authenticated, owner-bound, fresh-payment-gated private PDF retrieval and honest fulfillment states; focused tests and desktop/mobile signed-out browser checks pass. Authenticated browser readback blocked: requesting user has no matching test account; no paid order/report fixture created.
- [ ] Production paid-delivery proof. Blocked: real paid order/report, confirmed production credentials and webhook registration; no external mutations authorized here.

## Approved public UX cleanup (2026-10-31)
- [x] Simplify home, legal research and notice wording; preserve source/legal/privacy guards and Shop access.
- [x] Explain source checks on existing Source Center; gate operator diagnostics with existing merchant verification. Server endpoint authorization is a separate unresolved security boundary, not proved by hiding UI.
- [ ] Complete clean desktop/mobile browser verification. Desktop actions pass; mobile actions pass but hydration warnings remain. Focused tests/lint pass; global lint has pre-existing merchant typing errors and installed JS Playwright cannot locate its matching Chromium.
- [x] Audit canonical repository/runtime and project-scoped database read-only; no publication or infrastructure changes.

## Launch execution (2026-10-27)
- [x] Reauthenticate Shopify chat tools and read existing catalog.
- [x] Run current SEO foundations, database linter, slow-query and security checks.
- [ ] Add immutable paid-order Counsel storage and authenticated issuance/readback with fresh payment verification.
- [ ] Create purchasable guides/templates/courses/bundles. Blocked: approved product prices and actual deliverable content are missing.
- [ ] Real checkout and paid delivery. Blocked: app Admin credential and Customer Account OAuth configuration absent.
- [ ] Fix sitemap after SEO approval; verify preview and request publication without claiming deployment completion.

## COUNSEL (active)
- [ ] Database: jurisdictions, legal_sources, legal_books, issues, findings, issue_elements, remedies_defenses, issue_sources, issue_books, red_team_checks
- [ ] Seed source-family registry + book categories (labelled registry, not coverage)
- [ ] Domain layer: truth states, VERIFIED LAW guard, authority classification
- [ ] Server functions (auth-scoped issues; public registry reads)
- [ ] Auth page + session
- [ ] Screens: dashboard, new issue, issue workspace tabs, authority map, source registry, legal library, coverage
- [ ] Unit tests: VERIFIED LAW guard, authority classification
- [ ] Playwright: load, create issue, registry filters, books screen, blocked VERIFIED LAW promotion
- [ ] Typecheck + tests green

## Dropped
- ULTRATHINK plan (superseded by COUNSEL request)

## Storefront (active)
- [x] Reference-matched homepage visuals + animations
- [x] Responsive on mobile/tablet/desktop (this app only; other apps out of scope)
- [ ] Connect Shopify store; real products on Shop + legal area pages with checkout
- [x] Hero triage banner: problem text -> up to 3 of the 11 legal areas (keyword match, non-authorizing)
- [ ] GitHub: connect project to GitHub. Blocked: the founder has to approve this in the editor (+ menu → GitHub → Connect project)
- [x] Notice analyzer: upload/paste notice + jurisdiction → dates, obligations, questions for counsel (AI Gateway, non-authorizing) at /notice-analyzer
- [x] index.tsx import check: no malformed import found; typecheck + production build pass
- [ ] AI-only semantic triage (no keyword fallback, honest error, validated/deduped, stale-safe)
- [ ] Harden Shopify cart: errors throw (incl 402), validate HTTPS checkout host, refresh cart before redirect
- [ ] Claim store (blocked: needs founder to click Claim in Shopify menu)
- [ ] First product (blocked: needs founder name, price, deliverable, fulfillment)
- [ ] Publish after checks

- [x] Snapshot entitlement decision seam (pure, fail-closed, revocable) + tests
- [ ] Snapshot production delivery. Blocked: Admin token secret, server-side customer binding store, entitlement table, secure report download route
- [ ] Fulfillment/status page, product images, live tests, publish. On hold per founder (no publication/sale; drafts kept)

## Merchant portal (approved interview plan)
- [x] Merchant role for founder test account + one-time vendor invites (lawyers/paralegals)
- [x] /merchant layout (sidebar, header, role gate), products price editor (one-click / typed phrase for big changes), orders (details hidden, logged reveal), activity log
- [x] Notice Analyzer: scans below 85% clarity are rejected and must be retaken
- [x] Rule tests + browser test file for price edit → activity log → confirmation message
- [x] Live catalog price round-trip (Deep Dive draft $29 → $29.01 → $29, read back) via Lovable's Shopify connection
- [ ] Portal price writes + /merchant/orders. Blocked: app's server-side Shopify admin token is rejected (401); needs a Shopify admin API token with write_products + read_orders
- [ ] Real checkout → paid Snapshot delivery. Founder approved a test sale; Snapshot must be set Active in Shopify admin (tools cannot change product status)

## Launch (founder request 2026-10-25)
- [ ] Counsel document on /fulfillment: compile Notice Analyzer results, branded PDF download + print
- [ ] "You may also like" on product pages: AI picks from real catalog only, labeled fallback
- [ ] Blurry scan browser test: blocked until a clear scan is uploaded
- [ ] SEO review (fast foundations scan) and fix failing findings
- [ ] Database check: linter + slow queries
- [ ] Shop categories (guides, templates, courses, bundles): real category pages with what each includes, honest empty state, area filters
- [ ] Guide/template/course/bundle products in Shopify. Blocked: founder must approve titles, prices and the actual deliverable files; digital delivery after payment not yet wired
- [ ] Typecheck, unit tests, Playwright, then publish the full site

- [ ] Connect X (Twitter) read-only: key lives in GitHub repo secrets (write-only); user must paste it into the X connect card. BLOCKED on user.
- [ ] Connect HubSpot (Entire portal, service key). BLOCKED on user completing connect card.
- [ ] Shopify custom app install. BLOCKED on user in Shopify admin.

## Read-only production FCR runtime audit (2026-12-07)
- [x] `TRUTHWEAVER_FCR_SERVICE_TOKEN`: MISSING from the platform's presence-only production configuration; value never inspected or characterized.
- [x] `/api/internal/legal-research`: MISSING at the canonical production host; empty OPTIONS returned 404 with no research data or provider call.

## Account preferences and signed-in inbox (2026-12-10)
- [x] Verify the bound Lovable Cloud database and create only owner-scoped account preferences.
- [x] Remove fabricated/local-only inbox fallback; persist owned create, update and delete operations.
- [x] Production build and automatic preview typecheck pass; 563 Vitest, 2 Node and 21 Python tests pass; focused lint passes. Temporary signed-in test account verified preferences, inquiry create/update/delete across independent browsers, mobile layout, rejected ownership spoofing, anonymous denial, and truthful save failures.
- [ ] Published-site inbox readback: waits for separate publication approval; no deployment performed. Founder-account test waits for the founder to create/sign in to their own account.
- Scope: only account preferences were added. The existing optional workspace-activity table remains absent; newsletter delivery and usage counting were not activated.

## Lawyer services model (2026-12-12)
- [x] Add private listing and Case Prep drafts, separate-fee disclosures, a results-to-intake action, and disabled jurisdiction review groundwork.
- [x] Retire new Snapshot promotion/checkout without deleting existing buyer access.
- [x] Apply existing Deep Dive/Premium delivery migrations and complete consent-only activity storage; do not enable paid offers.
- [x] Full tests: 587 Vitest, 2 Node and 21 Python pass; production build and preview typecheck pass. Playwright verified public fee/hold copy and temporary signed-in packet save/reload.
- [ ] Cross-account runtime RLS probes, real partner delivery, targeted repository Playwright and production verification remain unverified; workspace credits ran out.
- [ ] Real partner verification, recipient delivery and recurring listing/Case Prep checkout: waits for real lawyer details, exact prices, provider setup and founder/partner sign-off. No real lawyers, orders or payments fabricated.
- [ ] GitHub sync readback/merge and publication: only after applicable checks pass.

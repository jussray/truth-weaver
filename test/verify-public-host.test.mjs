import assert from "node:assert/strict";
import { test } from "node:test";
import { endpoint, observePublicHost } from "../scripts/verify-public-host.mjs";

const version = "12345678-1234-4321-a123-123456789abc";
const body = { ok: true, service: "truth-weaver", versionId: version };
const json = (payload, status = 200) => Response.json(payload, { status, headers: { "cache-control": "no-store" } });

test("anonymous readback targets only the known public hostname and matches a provider UUID", async () => {
  const result = await observePublicHost(version, async (url, options) => {
    assert.equal(url, endpoint);
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers.authorization, undefined);
    assert.equal(options.method, "GET");
    return json(body);
  });
  assert.equal(result.state, "LIVE_HOST_MATCHES_EXPECTED_WORKER_VERSION");
  assert.equal(result.lovableReleaseVerified, false);
  assert.equal(result.authenticationVerified, false);
});

test("a different valid Worker UUID is not the requested release", async () => {
  const r = await observePublicHost(version, async () => json({ ...body, versionId: version.replace(/^1/, "2") }));
  assert.equal(r.state, "LIVE_HOST_WORKER_VERSION_MISMATCH");
});

test("HTML, wrong service, malformed JSON and oversized bodies are never proof", async () => {
  for (const [factory, expected] of [
    [() => new Response("<html>SPA fallback</html>", { headers: { "content-type": "text/html" } }), "NO_WORKER_IDENTITY_NOT_LOVABLE_PROOF"],
    [() => json({ ...body, service: "other" }), "INVALID_IDENTITY_RESPONSE"],
    [() => new Response("broken", { headers: { "content-type": "application/json" } }), "INVALID_IDENTITY_RESPONSE"],
    [() => json({ ...body, pad: "x".repeat(5000) }), "INVALID_IDENTITY_RESPONSE"],
  ]) assert.equal((await observePublicHost(version, async () => factory())).state, expected);
});

test("redirects do not follow or print destination/header data", async () => {
  const r = await observePublicHost(version, async () => new Response(null, {
    status: 302, headers: { location: "https://example.test/?private=do-not-print" },
  }));
  assert.equal(r.state, "UNFOLLOWED_REDIRECT");
  assert.doesNotMatch(JSON.stringify(r), /do-not-print/);
});

test("a denied anonymous route, missing route and origin failure stay distinct", async () => {
  for (const [status, state] of [
    [403, "ANONYMOUS_READBACK_DENIED"], [404, "VERSION_ROUTE_UNAVAILABLE"], [502, "UNEXPECTED_HTTP_STATUS"],
  ]) assert.equal((await observePublicHost(version, async () => new Response(null, { status }))).state, state);
});

test("an unbound Worker reports no identity without claiming Lovable or auth proof", async () => {
  const r = await observePublicHost(version, async () => json({
    ok: false, service: "truth-weaver", error: "release_identity_unavailable",
  }, 503));
  assert.equal(r.state, "WORKER_IDENTITY_UNAVAILABLE");
  assert.equal(r.lovableReleaseVerified, false);
});

test("network errors are reported without including the error or upstream response", async () => {
  const r = await observePublicHost(version, async () => { throw new Error("do-not-print"); });
  assert.equal(r.state, "HOST_UNREACHABLE");
  assert.doesNotMatch(JSON.stringify(r), /do-not-print/);
});

test("an invalid expected version is rejected before making a request", async () => {
  let called = false;
  await assert.rejects(() => observePublicHost("git-sha-not-worker-version", async () => { called = true; }), /UUID/);
  assert.equal(called, false);
});


test("a matching identity is not accepted from a cacheable or possibly stale response", async () => {
  for (const headers of [
    {},
    { "cache-control": "public, max-age=60" },
    { "cache-control": "no-store", age: "45" },
    { "cache-control": "no-store", age: "unknown" },
    { "cache-control": "no-store", age: "-1" },
  ]) {
    const r = await observePublicHost(version, async () => Response.json(body, { headers }));
    assert.equal(r.state, "CACHE_POLICY_UNVERIFIED");
  }
});

test("a no-store response with zero Age can match the expected version", async () => {
  const r = await observePublicHost(version, async () => Response.json(body, {
    headers: { "cache-control": "private, NO-STORE", age: "0" },
  }));
  assert.equal(r.state, "LIVE_HOST_MATCHES_EXPECTED_WORKER_VERSION");
});

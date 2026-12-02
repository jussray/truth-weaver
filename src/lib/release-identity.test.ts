import { afterEach, describe, expect, it } from "vitest";
import { releaseIdentityResponse, resolveVersionEnv } from "./release-identity";

const id = "11111111-1111-4111-8111-111111111111";
const env = { TW_VERSION_METADATA: { id, tag: "private-metadata", timestamp: "fixture" }, unrelated: "private-value" };
const request = (method = "GET") => new Request("https://truthweaver.jussco.company/version", { method });

describe("public release identity", () => {
  it("returns only the platform version ID, never other binding values", async () => {
    const response = releaseIdentityResponse(request(), env);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, service: "truth-weaver", versionId: id });
  });
  it("returns unavailable rather than asserting a missing or invalid version", async () => {
    for (const value of [undefined, {}, { TW_VERSION_METADATA: { id: "invalid" } }]) {
      const response = releaseIdentityResponse(request(), value);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ ok: false, service: "truth-weaver", error: "release_identity_unavailable" });
    }
  });
  it("supports HEAD and rejects mutations", async () => {
    const head = releaseIdentityResponse(request("HEAD"), env);
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect(releaseIdentityResponse(request("POST"), env).status).toBe(405);
  });
});

describe("resolveVersionEnv", () => {
  const runtimeId = "22222222-2222-4222-8222-222222222222";
  const runtimeEnv = { TW_VERSION_METADATA: { id: runtimeId, tag: "", timestamp: "fixture" } };
  const requestWithRuntimeEnv = () => {
    const req = request() as Request & { runtime?: { cloudflare?: { env?: unknown } } };
    req.runtime = { cloudflare: { env: runtimeEnv } };
    return req;
  };

  afterEach(() => {
    delete (globalThis as { __env__?: unknown }).__env__;
  });

  it("prefers the direct env argument when it carries the binding", () => {
    expect(resolveVersionEnv(requestWithRuntimeEnv(), env)).toBe(env);
  });
  it("falls back to request.runtime.cloudflare.env when the argument lacks the binding", () => {
    expect(resolveVersionEnv(requestWithRuntimeEnv(), undefined)).toBe(runtimeEnv);
    expect(resolveVersionEnv(requestWithRuntimeEnv(), {})).toBe(runtimeEnv);
  });
  it("falls back to globalThis.__env__ when neither the argument nor the request carries it", () => {
    (globalThis as { __env__?: unknown }).__env__ = runtimeEnv;
    expect(resolveVersionEnv(request(), undefined)).toBe(runtimeEnv);
  });
  it("returns the original env when no source carries the binding, so the handler still fails closed", async () => {
    expect(resolveVersionEnv(request(), undefined)).toBeUndefined();
    const response = releaseIdentityResponse(request(), resolveVersionEnv(request(), undefined));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, service: "truth-weaver", error: "release_identity_unavailable" });
  });
  it("recovers the identity end-to-end when only the runtime channel carries the binding", async () => {
    const response = releaseIdentityResponse(requestWithRuntimeEnv(), resolveVersionEnv(requestWithRuntimeEnv(), undefined));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, service: "truth-weaver", versionId: runtimeId });
  });
});

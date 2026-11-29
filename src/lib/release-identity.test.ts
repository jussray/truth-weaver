import { describe, expect, it } from "vitest";
import { releaseIdentityResponse } from "./release-identity";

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

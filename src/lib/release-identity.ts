function carriesVersionMetadata(value: unknown): boolean {
  return typeof value === "object" && value !== null && "TW_VERSION_METADATA" in value;
}

/**
 * Resolve the env the release-identity handler may read the platform
 * version metadata from. A direct Workers entry receives env as its fetch
 * argument, but the built Nitro entry is invoked through the Vite SSR
 * bridge with the request only, so the argument is undefined there; in
 * that runtime the same invocation's platform env rides on
 * `request.runtime.cloudflare.env` (set by Nitro's Cloudflare handler)
 * and on `globalThis.__env__`. Every source is platform-supplied for the
 * current invocation — a caller cannot inject any of them — and when no
 * source carries the binding the original env is returned unchanged, so
 * the handler still fails closed.
 */
export function resolveVersionEnv(request: Request, env: unknown): unknown {
  if (carriesVersionMetadata(env)) return env;
  const runtimeEnv = (request as { runtime?: { cloudflare?: { env?: unknown } } }).runtime?.cloudflare?.env;
  if (carriesVersionMetadata(runtimeEnv)) return runtimeEnv;
  const globalEnv = (globalThis as { __env__?: unknown }).__env__;
  if (carriesVersionMetadata(globalEnv)) return globalEnv;
  return env;
}

/** Cloudflare's platform-supplied version ID, never a caller-supplied release claim. */
export function releaseIdentityResponse(request: Request, env: unknown): Response {
  const headers = { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" };
  const method = request.method;
  if (method !== "GET" && method !== "HEAD") {
    return new Response(JSON.stringify({ ok: false, error: "method_not_allowed" }), {
      status: 405, headers: { ...headers, allow: "GET, HEAD" },
    });
  }
  const metadata = (env as { TW_VERSION_METADATA?: { id?: unknown } } | null)?.TW_VERSION_METADATA;
  const id = metadata?.id;
  const valid = typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const payload = valid
    ? { ok: true, service: "truth-weaver", versionId: id }
    : { ok: false, service: "truth-weaver", error: "release_identity_unavailable" };
  return new Response(method === "HEAD" ? null : JSON.stringify(payload), { status: valid ? 200 : 503, headers });
}

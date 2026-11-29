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

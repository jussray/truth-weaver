/** Public, anonymous readback; never infer a Lovable release from editor metadata. */
import { pathToFileURL } from "node:url";

export const endpoint = "https://truthweaver.jussco.company/version";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const maxBytes = 4096;

async function smallJson(response) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  let size = 0;
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function observePublicHost(expectedWorkerVersion, fetcher = fetch) {
  if (typeof expectedWorkerVersion !== "string" || !uuid.test(expectedWorkerVersion)) {
    throw new Error("Provide the Cloudflare API's active Worker version UUID.");
  }
  const receipt = (state) => ({
    endpoint,
    state,
    lovableReleaseVerified: false,
    authenticationVerified: false,
  });
  let response;
  try {
    response = await fetcher(endpoint, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return receipt("HOST_UNREACHABLE");
  }
  const discard = async (state) => {
    try { await response.body?.cancel(); } catch { /* receipt never includes upstream data */ }
    return receipt(state);
  };
  if (response.status >= 300 && response.status < 400) return discard("UNFOLLOWED_REDIRECT");
  if (response.status === 401 || response.status === 403) return discard("ANONYMOUS_READBACK_DENIED");
  if (response.status === 404 || response.status === 410) return discard("VERSION_ROUTE_UNAVAILABLE");
  if (response.status !== 200 && response.status !== 503) return discard("UNEXPECTED_HTTP_STATUS");
  const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return discard("NO_WORKER_IDENTITY_NOT_LOVABLE_PROOF");
  const payload = await smallJson(response);
  if (response.status === 503 && payload?.ok === false && payload.service === "truth-weaver" &&
      payload.error === "release_identity_unavailable") {
    return receipt("WORKER_IDENTITY_UNAVAILABLE");
  }
  if (response.status !== 200 || payload?.ok !== true || payload.service !== "truth-weaver" ||
      typeof payload.versionId !== "string" || !uuid.test(payload.versionId)) {
    return receipt("INVALID_IDENTITY_RESPONSE");
  }
  const cachePolicy = response.headers.get("cache-control")?.split(",").map((value) => value.trim().toLowerCase()) ?? [];
  const age = response.headers.get("age");
  if (!cachePolicy.includes("no-store") || (age !== null && !/^0+$/.test(age.trim()))) {
    return receipt("CACHE_POLICY_UNVERIFIED");
  }
  return receipt(payload.versionId.toLowerCase() === expectedWorkerVersion.toLowerCase()
    ? "LIVE_HOST_MATCHES_EXPECTED_WORKER_VERSION"
    : "LIVE_HOST_WORKER_VERSION_MISMATCH");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await observePublicHost(process.argv[2]);
    console.log(JSON.stringify(result));
    process.exitCode = result.state === "LIVE_HOST_MATCHES_EXPECTED_WORKER_VERSION" ? 0 : 1;
  } catch {
    console.error("Usage: node scripts/verify-public-host.mjs <active Cloudflare Worker version UUID>");
    process.exitCode = 2;
  }
}

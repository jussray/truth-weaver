const FALLBACK = "/dashboard";
const ORIGIN = "https://account-entry.invalid";

/** Accept only unambiguous same-origin route destinations. */
export function safeAccountPath(path?: string): string {
  if (!path || !path.startsWith("/") || path.startsWith("//") || /[\\\s\u0000-\u001f\u007f]/.test(path)) return FALLBACK;
  try {
    const decoded = decodeURIComponent(path);
    if (decoded.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(decoded)) return FALLBACK;
    const target = new URL(path, ORIGIN);
    if (target.origin !== ORIGIN || target.pathname.startsWith("//")) return FALLBACK;
    return target.pathname + target.search + target.hash;
  } catch {
    return FALLBACK;
  }
}

const FALLBACK = "/dashboard";
const ORIGIN = "https://account-entry.invalid";

function containsControl(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });
}

/** Accept only unambiguous same-origin route destinations. */
export function safeAccountPath(path?: string): string {
  if (!path || !path.startsWith("/") || path.startsWith("//") || /[\\\s]/.test(path) || containsControl(path)) return FALLBACK;
  try {
    const decoded = decodeURIComponent(path);
    if (decoded.startsWith("//") || decoded.includes("\\") || containsControl(decoded)) return FALLBACK;
    const target = new URL(path, ORIGIN);
    if (target.origin !== ORIGIN || target.pathname.startsWith("//")) return FALLBACK;
    return target.pathname + target.search + target.hash;
  } catch {
    return FALLBACK;
  }
}

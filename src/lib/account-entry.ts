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

/** A failed auth read never grants entry to a protected route. */
export async function verifiedAccountUser<T>(read: () => Promise<{ data: { user: T | null }; error: unknown }>): Promise<T | null> {
  try {
    const { data, error } = await read();
    return error || !data?.user ? null : data.user;
  } catch {
    return null;
  }
}

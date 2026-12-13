/** An avatar is optional, but cannot contain credentials or a non-HTTPS URL. */
export function normalizeProfile(displayName: string, avatar: string) {
  const display_name = displayName.trim();
  if (display_name.length > 80) throw new Error("Display name must be 80 characters or fewer.");
  if (!avatar.trim()) return { display_name, avatar_url: null };
  try {
    const url = new URL(avatar.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.href.length > 2048) throw new Error();
    return { display_name, avatar_url: url.href };
  } catch {
    throw new Error("Use a public HTTPS image link without a username or password.");
  }
}
type ProviderResult = {
  redirected?: boolean;
  error?: unknown;
  tokens?: { access_token?: unknown };
};
type ConfirmUser = (token: string) => Promise<{
  data: { user: { id: string } | null };
  error: unknown;
}>;
type ReadSession = () => Promise<{
  data: { session: { access_token: string; user: { id: string } } | null };
  error: unknown;
}>;

// A provider response is not proof that the generated helper installed its session.
export async function completeLovableSignIn(
  start: () => Promise<unknown>,
  readSession: ReadSession,
  confirmUser: ConfirmUser,
): Promise<"signed-in" | "redirected" | "failed"> {
  try {
    const result = (await start()) as ProviderResult | null | undefined;
    if (!result || result.error) return "failed";
    if (result.redirected) return "redirected";
    const token = result.tokens?.access_token;
    if (typeof token !== "string" || !token) return "failed";
    const verified = await confirmUser(token);
    const id = verified.data.user?.id;
    if (verified.error || !id) return "failed";
    const installed = await readSession();
    const session = installed.data.session;
    if (installed.error || session?.access_token !== token || session.user.id !== id) {
      return "failed";
    }
    return "signed-in";
  } catch {
    return "failed";
  }
}

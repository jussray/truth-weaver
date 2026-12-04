import { useEffect } from "react";
import { recordWorkspaceOpen } from "@/lib/account-activity";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import { verifiedAccountUser } from "@/lib/account-entry";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  beforeLoad: async ({ location }) => {
    const user = await verifiedAccountUser(() => supabase.auth.getUser());
    if (!user) {
      throw redirect({ to: "/login", search: { redirect: location.pathname } });
    }
    return { user };
  },
  component: AuthenticatedWorkspace,
});

function AuthenticatedWorkspace() {
  const { user } = Route.useRouteContext();
  useEffect(() => { void recordWorkspaceOpen(user.id); }, [user.id]);
  return <Outlet />;
}

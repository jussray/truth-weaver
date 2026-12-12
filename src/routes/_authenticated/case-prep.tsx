import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CounselPage, StateBox, WorkspaceNav, tw } from "@/components/counsel/page";
import { CasePrepEditor } from "@/components/lawyer-services/case-prep-editor";
import { getMyLawyerWorkspace } from "@/lib/lawyer-services.functions";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/seo";
export const Route = createFileRoute("/_authenticated/case-prep")({
  head: () => pageHead({ path: "/case-prep", title: "Your private Case Prep packets | Truth Weaver", description: "Save a private lawyer intake draft. Sending and charging remain on hold.", noindex: true }),
  component: CasePrepPage,
});
function CasePrepPage() {
  const read = useServerFn(getMyLawyerWorkspace);
  const { user } = Route.useRouteContext();
  const q = useQuery({ queryKey: ["lawyer-workspace", user.id], queryFn: async () => {
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    if (!token) throw new Error("Sign in to view private packets.");
    return read({ headers: { Authorization: `Bearer ${token}` } });
  }});
  return <CounselPage title="Your private intake packets" eyebrow="Case Prep preview"><WorkspaceNav /><CasePrepEditor />
    <h2 className="mb-4 mt-8 font-serif text-2xl">Saved drafts (most recent 50)</h2>
    {q.isPending ? <StateBox kind="loading">Loading private packets…</StateBox> : q.isError ? <StateBox kind="error">{q.error.message}<button onClick={() => void q.refetch()} className={tw.ghost}>Try again</button></StateBox> : !q.data.packets.length ? <StateBox kind="empty">No private drafts saved yet.</StateBox> : q.data.packets.map(packet => <details key={packet.id} className={`${tw.card} mb-4`}><summary className="cursor-pointer text-gold">{packet.title} · {packet.jurisdiction} · {packet.status}</summary><CasePrepEditor initial={packet} /></details>)}
  </CounselPage>;
}

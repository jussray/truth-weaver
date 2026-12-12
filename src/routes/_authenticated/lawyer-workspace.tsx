import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { CounselPage, StateBox, WorkspaceNav, tw } from "@/components/counsel/page";
import { supabase } from "@/integrations/supabase/client";
import { LAWYER_SERVICES, lawyerProfileSchema, type LawyerProfileInput } from "@/lib/lawyer-services";
import { getMyLawyerWorkspace, saveMyLawyerProfile } from "@/lib/lawyer-services.functions";
import { pageHead } from "@/lib/seo";
export const Route = createFileRoute("/_authenticated/lawyer-workspace")({ head: () => pageHead({ path: "/lawyer-workspace", title: "Lawyer listing draft and intake inbox | Truth Weaver", description: "Private draft listing with jurisdiction, practice areas, scope, price and exclusions. No live subscription or public listing.", noindex: true }), component: LawyerWorkspace });
async function authHeaders() {
  const user = await supabase.auth.getUser();
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (user.error || !user.data.user || !token) throw new Error("Sign in to your private workspace.");
  return { Authorization: `Bearer ${token}` };
}
function LawyerWorkspace() {
  const { user } = Route.useRouteContext();
  const read = useServerFn(getMyLawyerWorkspace);
  const q = useQuery({ queryKey: ["lawyer-workspace",user.id], queryFn: async () => read({ headers: await authHeaders() }) });
  return <CounselPage title="Lawyer listing draft and intake inbox" eyebrow="Partner preview"><WorkspaceNav />
    <p className={`${tw.card} mb-6 text-sm leading-6`}>Listing subscription proposal: ${LAWYER_SERVICES.listing.priceUsd}/month, the same regardless of client count or your legal fees. Nothing is charged or published. Saving a draft is not credential verification or admission as a partner.</p>
    {q.isPending ? <StateBox kind="loading">Loading your private listing…</StateBox> : q.isError ? <StateBox kind="error">{q.error.message}<button className={tw.ghost} onClick={() => void q.refetch()}>Try again</button></StateBox> : <><ProfileForm key={q.data.profile?.id ?? "new"} initial={q.data.profile} /><section className={`${tw.card} mt-6`}><h2 className="font-serif text-2xl">Incoming intake packets</h2>{q.data.received.length ? q.data.received.map(p => <article key={p.id} className="mt-4"><h3>{p.title}</h3><p className="whitespace-pre-line">{p.timeline}</p><p className="whitespace-pre-line">{p.documents}</p><p className="whitespace-pre-line">{p.questions}</p><p>{p.goal}</p></article>) : <p className="mt-3 text-sm text-parchment/70">No packets have been shared. Session requests remain on hold until partner verification and launch approval.</p>}</section></>}
  </CounselPage>;
}
function ProfileForm({ initial }: { initial: LawyerProfileInput | null }) {
  const [form,setForm] = useState<LawyerProfileInput>(initial ? { display_name: initial.display_name, jurisdiction: initial.jurisdiction, practice_areas: initial.practice_areas, scope: initial.scope, exclusions: initial.exclusions, session_price_cents: initial.session_price_cents, payment_url: initial.payment_url } : { display_name: "", jurisdiction: "", practice_areas: "", scope: "", exclusions: "", session_price_cents: 0, payment_url: "" });
  const [confirmed,setConfirmed] = useState(false);
  const save = useServerFn(saveMyLawyerProfile);
  const qc = useQueryClient();
  const mutation = useMutation({ mutationFn: async () => {
    if (!confirmed) throw new Error("Confirm that these are your own real professional details.");
    const parsed = lawyerProfileSchema.safeParse(form);
    if (!parsed.success) throw new Error("Complete your real listing details and use a secure direct payment link.");
    return save({ data: parsed.data, headers: await authHeaders() });
  }, onSuccess: () => { void qc.invalidateQueries({queryKey:["lawyer-workspace"]}); }});
  return <form className={`${tw.card} space-y-4`} onSubmit={e => {e.preventDefault();mutation.mutate();}}><h2 className="font-serif text-2xl">Your private listing draft</h2>
    {([['display_name','Professional name'],['jurisdiction','Licensed jurisdiction(s)'],['practice_areas','Practice areas'],['scope','What the session includes'],['exclusions','What is not included'],['payment_url','Your own direct payment link']] as const).map(([key,label]) => <label key={key} className="block text-sm">{label}<input required maxLength={key === 'scope' || key === 'exclusions' ? 2000 : 1000} type={key === 'payment_url' ? 'url' : 'text'} className={`${tw.input} mt-2`} value={form[key]} onChange={e => setForm(f=>({...f,[key]:e.target.value}))} /></label>)}
    <label className="block text-sm">Your session price (USD)<input required type="number" min="0" max="100000" step="0.01" value={form.session_price_cents / 100} className={`${tw.input} mt-2`} onChange={e => setForm(f=>({...f,session_price_cents:Math.round(Number(e.target.value)*100)}))} /></label>
    <p className="text-sm leading-6 text-parchment/70">Users pay your legal fee directly to you under your agreement. Truth Weaver does not collect it. Do not add ratings, best-lawyer claims or guarantees. Credential review and jurisdiction-specific legal review are required before any listing can go public.</p>
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-1" />These are my own real professional details. I understand this is a private, unverified draft.</label>
    <button disabled={!confirmed || mutation.isPending} className={tw.btn}>{mutation.isPending ? 'Saving listing…' : 'Save listing draft'}</button>
    {mutation.isError && <p role="alert" className="text-warn">{mutation.error.message}</p>}{mutation.isSuccess && <p role="status" className="text-gold">Private listing draft saved. Nothing was published or charged.</p>}
  </form>;
}

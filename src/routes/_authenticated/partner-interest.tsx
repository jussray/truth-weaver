import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CounselPage, StateBox, tw } from "@/components/counsel/page";
import { supabase } from "@/integrations/supabase/client";
import { PARTNER_INTEREST_DISCLOSURE, partnerInterestSchema } from "@/lib/partner-interest";
import { getPartnerInterestWorkspace, submitPartnerInterest } from "@/lib/partner-interest.functions";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/partner-interest")({
  head: () => pageHead({ path: "/partner-interest", title: "Partner-lawyer interest | Truth Weaver", description: "Lawyers can tell Truth Weaver they are interested in partner listings before listings and session requests launch.", noindex: true }),
  component: PartnerInterestPage,
});

async function authHeaders() {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw new Error("Sign in to send your interest.");
  return { Authorization: `Bearer ${token}` };
}

type Row = { id: string; client_name: string; contact_email: string | null; contact_phone: string | null; jurisdiction: string | null; summary: string; status: string; created_at: string };
const empty = { full_name: "", contact_email: "", contact_phone: "", firm: "", licensed_jurisdictions: "", practice_areas: "", message: "", website: "" };

function PartnerInterestPage() {
  const { user } = Route.useRouteContext();
  const read = useServerFn(getPartnerInterestWorkspace);
  const q = useQuery({ queryKey: ["partner-interest", user.id], queryFn: async () => read({ headers: await authHeaders() }) });
  return <CounselPage title="Interested in becoming a partner lawyer?" eyebrow="Lawyer partners">
    <section className={`${tw.card} space-y-3`}>
      <p className="leading-7 text-parchment/75">Truth Weaver helps people understand a legal notice for free and organize their facts before speaking with a lawyer they choose. Partner listings and session requests are not open yet. Tell us you are interested and the founder will follow up before launch.</p>
      <p className="text-sm leading-6 text-gold">{PARTNER_INTEREST_DISCLOSURE}</p>
      <Link to="/lawyers" className="text-sm text-gold underline">How fees and the launch hold work</Link>
    </section>
    <InterestForm defaultEmail={user.email ?? ""} />
    {q.isPending ? <div className="mt-6"><StateBox kind="loading">Loading your submissions…</StateBox></div>
      : q.isError ? <div className="mt-6"><StateBox kind="error">{q.error.message} <button className={tw.ghost} onClick={() => void q.refetch()}>Try again</button></StateBox></div>
      : <>
        <RowList title="What you have sent" rows={q.data.mine} emptyText="You have not sent interest yet." />
        {q.data.inbox && <RowList title="Founder inbox: all partner interest" rows={q.data.inbox} emptyText="No lawyers have expressed interest yet." showContact />}
      </>}
  </CounselPage>;
}

function InterestForm({ defaultEmail }: { defaultEmail: string }) {
  const [form, setForm] = useState({ ...empty, contact_email: defaultEmail });
  const [confirmed, setConfirmed] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = useServerFn(submitPartnerInterest);
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = partnerInterestSchema.safeParse({ ...form, confirm_own_details: confirmed });
      if (!parsed.success) throw new Error(confirmed ? "Add your name, a valid email, where you are licensed and your practice areas." : "Confirm these are your own professional details.");
      return submit({ data: parsed.data, headers: await authHeaders() });
    },
    onSuccess: () => { setSent(true); setForm({ ...empty, contact_email: defaultEmail }); setConfirmed(false); void qc.invalidateQueries({ queryKey: ["partner-interest"] }); },
  });
  const field = (key: keyof typeof empty, label: string, opts: { required?: boolean; type?: string; max: number; area?: boolean }) =>
    <label className="block text-sm">{label}{opts.required ? "" : " (optional)"}
      {opts.area
        ? <textarea maxLength={opts.max} rows={4} className={`${tw.input} mt-2`} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} />
        : <input required={opts.required} maxLength={opts.max} type={opts.type ?? "text"} className={`${tw.input} mt-2`} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} />}
    </label>;
  return <form data-testid="partner-interest-form" className={`${tw.card} mt-6 space-y-4`} onSubmit={e => { e.preventDefault(); setSent(false); mutation.mutate(); }}>
    <h2 className="font-serif text-2xl">Send your interest</h2>
    {field("full_name", "Your name", { required: true, max: 160 })}
    {field("contact_email", "Email", { required: true, type: "email", max: 254 })}
    {field("contact_phone", "Phone", { type: "tel", max: 40 })}
    {field("firm", "Firm or practice", { max: 200 })}
    {field("licensed_jurisdictions", "Where you are licensed", { required: true, max: 240 })}
    {field("practice_areas", "Practice areas", { required: true, max: 1000 })}
    {field("message", "Anything else we should know", { max: 3000, area: true })}
    <input aria-hidden="true" tabIndex={-1} autoComplete="off" className="hidden" name="website" value={form.website} onChange={e => setForm(f => ({ ...f, website: e.target.value }))} />
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} className="mt-1" />These are my own real professional details. I understand this is not an application, verification or agreement.</label>
    {mutation.isError && <StateBox kind="error">{mutation.error.message}</StateBox>}
    {sent && <p role="status" data-testid="partner-interest-sent" className="text-sm text-gold">Thanks, your interest was sent. Nothing was published or charged.</p>}
    <button className={tw.btn} disabled={mutation.isPending}>{mutation.isPending ? "Sending…" : "Send interest"}</button>
  </form>;
}

function RowList({ title, rows, emptyText, showContact = false }: { title: string; rows: Row[]; emptyText: string; showContact?: boolean }) {
  return <section className={`${tw.card} mt-6`}>
    <h2 className="font-serif text-2xl">{title}</h2>
    {rows.length ? rows.map(r => <article key={r.id} className="mt-4 border-t border-gold/10 pt-4 text-sm">
      <p className="font-semibold">{r.client_name} <span className="font-normal text-parchment/60">· {new Date(r.created_at).toLocaleDateString()} · {r.status}</span></p>
      {showContact && <p className="text-parchment/75">{r.contact_email}{r.contact_phone ? ` · ${r.contact_phone}` : ""}</p>}
      <p className="mt-2 whitespace-pre-line text-parchment/75">{r.summary}</p>
    </article>) : <p className="mt-3 text-sm text-parchment/70">{emptyText}</p>}
  </section>;
}

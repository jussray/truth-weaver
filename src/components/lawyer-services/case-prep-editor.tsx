import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { tw } from "@/components/counsel/page";
import { emptyPacket, LAWYER_SERVICES, packetSchema, SERVICE_DISCLOSURE, type PacketInput } from "@/lib/lawyer-services";
import { saveMyCasePrep } from "@/lib/lawyer-services.functions";

export function CasePrepEditor({ initial = emptyPacket }: { initial?: PacketInput }) {
  const [form, setForm] = useState<PacketInput>(() => ({ ...(initial.id ? { id: initial.id } : {}), title: initial.title, jurisdiction: initial.jurisdiction, timeline: initial.timeline, documents: initial.documents, questions: initial.questions, goal: initial.goal }));
  const [consent, setConsent] = useState(false);
  const queryClient = useQueryClient();
  const save = useServerFn(saveMyCasePrep);
  const mutation = useMutation({
    mutationFn: async () => {
      if (!consent) throw new Error("Choose whether to save this packet privately to your account.");
      const input = packetSchema.safeParse(form);
      if (!input.success) throw new Error("Add a packet title and jurisdiction; shorten any oversized entries.");
      const { data, error } = await supabase.auth.getUser();
      const session = (await supabase.auth.getSession()).data.session;
      if (error || !data.user || !session) throw new Error("Sign in to save your private packet. Nothing has been sent.");
      return save({ data: input.data, headers: { Authorization: `Bearer ${session.access_token}` } });
    },
    onSuccess: (packet) => { setForm(current => ({ ...current, id: packet.id })); void queryClient.invalidateQueries({ queryKey: ["lawyer-workspace"] }); },
  });
  return <section aria-label="Case Prep packet" className={`${tw.card} space-y-4`}>
    <h2 className="font-serif text-2xl text-parchment">Prepare for a lawyer conversation</h2>
    <p className="text-sm leading-6 text-parchment/75">Your explainer is free. Saving a draft packet is free during this preview. Case Prep’s proposed ${LAWYER_SERVICES.casePrep.priceUsd} per-session fee is separate from the lawyer’s fee. No charging or sending is available yet.</p>
    <p className="text-sm leading-6 text-parchment/70">{SERVICE_DISCLOSURE}</p>
    <form onSubmit={e => { e.preventDefault(); mutation.mutate(); }} className="space-y-4">
      {([
        ["title", "Packet title", 200], ["jurisdiction", "Place / jurisdiction", 240],
        ["timeline", "What has happened so far / timeline", 10000], ["documents", "Documents to bring (list only)", 6000],
        ["questions", "Questions to bring to a lawyer", 6000], ["goal", "What outcome do I want?", 3000],
      ] as const).map(([key,label,max]) => <label key={key} className="block text-sm text-parchment">{label}
        {key === "title" || key === "jurisdiction" ? <input required maxLength={max} className={`${tw.input} mt-2`} value={form[key]} onChange={e => setForm(f => ({...f,[key]: e.target.value}))} /> : <textarea maxLength={max} rows={3} className={`${tw.input} mt-2`} value={form[key]} onChange={e => setForm(f => ({...f,[key]: e.target.value}))} />}
      </label>)}
      <p className="text-xs leading-5 text-parchment/65">Review and correct the text. Dates remain unverified. Do not include account numbers, passwords or original document files. This preview stores a document list, not attachments.</p>
      <label className="flex items-start gap-3 text-sm text-parchment"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-1" />Save this packet privately to my account. It will not be shared with a lawyer.</label>
      <button type="submit" className={tw.btn} disabled={mutation.isPending || !consent}>{mutation.isPending ? "Saving packet…" : "Save private draft"}</button>
      {mutation.isError && <p role="alert" className="text-sm text-warn">{mutation.error.message}</p>}
      {mutation.isSuccess && <p role="status" className="text-sm text-gold">Private draft saved. No packet was sent and no payment was taken.</p>}
    </form>
    <Link to="/lawyers" className={tw.ghost}>Send my intake packet / request a session</Link>
    <p className="text-xs text-parchment/60">Partner sessions are on hold. A lawyer must review their scope and fees with you before you pay them.</p>
  </section>;
}

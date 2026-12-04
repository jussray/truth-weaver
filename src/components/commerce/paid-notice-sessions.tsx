import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { StateBox, tw } from "@/components/counsel/page";
import { supabase } from "@/integrations/supabase/client";
import { NOTICE_TEXT_MAX, type NoticeAnalyzerInput } from "@/lib/notice-analyzer";
import { decodePaidNoticeExport, eligibleNoticeOrders, parsePaidNoticeForm, type PaidNoticeKind, type PaidNoticeSelection } from "@/lib/commerce/paid-session-client";
import { listMyDeepDiveEntitlements, getMyDeepDiveSession, prepareMyDeepDiveReport, askMyDeepDiveFollowUp, refreshMyDeepDiveReport, downloadMyDeepDiveReport } from "@/lib/commerce/deep-dive.functions";
import { listMyPremiumEntitlements, getMyPremiumSession, runMyPremiumRound, refreshMyPremiumConsolidatedReport, downloadMyPremiumRoundReport, downloadMyPremiumConsolidatedReport } from "@/lib/commerce/premium.functions";

type Deep = Extract<Awaited<ReturnType<typeof getMyDeepDiveSession>>, { state: "ready" }>["session"];
type Premium = Extract<Awaited<ReturnType<typeof getMyPremiumSession>>, { state: "ready" }>["session"];
type Session = { kind: "deepDive"; value: Deep } | { kind: "premium"; value: Premium };
type Headers = { Authorization: string };
const title = (kind: PaidNoticeKind) => kind === "deepDive" ? "Notice Deep Dive" : "Notice Premium";
const unavailable = "Access or delivery could not be verified. No report was released. Check your account before trying again.";

async function ownHeaders(userId: string): Promise<Headers> {
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== userId || !data.session.access_token) throw new Error("Session unavailable");
  return { Authorization: "Bearer " + data.session.access_token };
}

/** Private state is discarded when the authenticated identity changes. */
export function PaidNoticeSessions() {
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user.id ?? null));
    return () => subscription.unsubscribe();
  }, []);
  return <section aria-labelledby="paid-notice-sessions" className="mb-6 space-y-4">
    <h2 id="paid-notice-sessions" className="font-serif text-2xl text-parchment">Purchased Deep Dive and Premium sessions</h2>
    <p className="text-sm text-parchment/70">Existing purchases only. Payment and ownership are verified by the server before opening a session or releasing a report. This is a research aid, not legal advice; official legal sources must still be checked.</p>
    {userId ? <BuyerWorkspace key={userId} userId={userId} /> : <StateBox kind="empty">Sign in to check existing purchases.</StateBox>}
  </section>;
}

function BuyerWorkspace({ userId }: { userId: string }) {
  const listDeep = useServerFn(listMyDeepDiveEntitlements);
  const listPremium = useServerFn(listMyPremiumEntitlements);
  const [orders, setOrders] = useState<PaidNoticeSelection[]>([]);
  const [selected, setSelected] = useState<PaidNoticeSelection | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function check() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setSelected(null); setOrders([]); setMessage("");
    try {
      const headers = await ownHeaders(userId);
      const [deep, premium] = await Promise.allSettled([listDeep({ headers }), listPremium({ headers })]);
      await ownHeaders(userId);
      const next: PaidNoticeSelection[] = [];
      if (deep.status === "fulfilled" && deep.value.state === "ready") {
        next.push(...eligibleNoticeOrders(deep.value.entitlements).map(row => ({ kind: "deepDive" as const, orderId: row.orderId })));
      }
      if (premium.status === "fulfilled" && premium.value.state === "ready") {
        next.push(...eligibleNoticeOrders(premium.value.entitlements).map(row => ({ kind: "premium" as const, orderId: row.orderId })));
      }
      setOrders(next);
      const complete = deep.status === "fulfilled" && deep.value.state === "ready" && premium.status === "fulfilled" && premium.value.state === "ready";
      setMessage(complete ? next.length ? "Select an order to verify access." : "No eligible session is recorded." : "One or more purchase lists are unavailable. Only returned candidates are shown.");
    } catch { setMessage(unavailable); }
    finally { lock.current = false; setBusy(false); }
  }

  return <div className={tw.card}>
    <button type="button" className={tw.btn} disabled={busy || selected !== null} onClick={() => void check()}>Check my paid sessions</button>
    {busy && <StateBox kind="loading">Checking recorded purchases…</StateBox>}
    {message && <p role="status" className="my-3 text-sm text-parchment/70">{message}</p>}
    {!selected && <ul className="space-y-2">{orders.map(order => <li key={order.kind + order.orderId}>
      <button type="button" className={tw.ghost} onClick={() => setSelected(order)}>{title(order.kind)} · Order {order.orderId.split("/").at(-1)}</button>
    </li>)}</ul>}
    {selected && <OrderWorkspace key={selected.kind + selected.orderId} userId={userId} selection={selected} close={() => setSelected(null)} />}
  </div>;
}

function OrderWorkspace({ userId, selection, close }: { userId: string; selection: PaidNoticeSelection; close: () => void }) {
  const getDeep = useServerFn(getMyDeepDiveSession);
  const getPremium = useServerFn(getMyPremiumSession);
  const prepare = useServerFn(prepareMyDeepDiveReport);
  const followUp = useServerFn(askMyDeepDiveFollowUp);
  const refreshDeep = useServerFn(refreshMyDeepDiveReport);
  const downloadDeep = useServerFn(downloadMyDeepDiveReport);
  const runRound = useServerFn(runMyPremiumRound);
  const refreshPremium = useServerFn(refreshMyPremiumConsolidatedReport);
  const downloadRound = useServerFn(downloadMyPremiumRoundReport);
  const downloadConsolidated = useServerFn(downloadMyPremiumConsolidatedReport);
  const [session, setSession] = useState<Session | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const { orderId, kind } = selection;

  async function read(headers: Headers): Promise<Session | null> {
    if (kind === "deepDive") {
      const result = await getDeep({ data: { orderId }, headers });
      return result.state === "ready" ? { kind, value: result.session } : null;
    }
    const result = await getPremium({ data: { orderId }, headers });
    return result.state === "ready" ? { kind, value: result.session } : null;
  }

  async function perform<T>(action: (headers: Headers) => Promise<T>, apply: (result: T) => void) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage("");
    try {
      const result = await action(await ownHeaders(userId));
      await ownHeaders(userId);
      if (mounted.current) apply(result);
    } catch {
      if (mounted.current) { setSession(null); setMessage(unavailable); }
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  }

  function open() {
    void perform(read, value => { setSession(value); if (!value) setMessage(unavailable); });
  }

  function mutate(action: (headers: Headers) => Promise<{ state: string }>) {
    void perform(async headers => {
      const result = await action(headers);
      return { result, session: await read(await ownHeaders(userId)) };
    }, value => {
      setSession(value.session);
      const ok = ["created", "already_ready", "answered", "updated", "already_current", "completed"].includes(value.result.state);
      setMessage(ok && value.session ? "Session updated. Review your remaining access and reports." :
        value.result.state === "exhausted" ? "No further paid rounds or questions are available." : unavailable + " A claimed generation slot may already have been consumed.");
    });
  }

  function submitNotice(notice: NoticeAnalyzerInput, contextNote: string) {
    if (kind === "deepDive") mutate(headers => prepare({ data: { orderId, notice }, headers }));
    else mutate(headers => runRound({ data: { orderId, notice, contextNote }, headers }));
  }

  function download(round?: number) {
    void perform(headers => kind === "deepDive" ? downloadDeep({ data: { orderId }, headers }) :
      round === undefined ? downloadConsolidated({ data: { orderId }, headers }) : downloadRound({ data: { orderId, round }, headers }), result => {
      if (result.state !== "ready") { setSession(null); setMessage(unavailable); return; }
      const bytes = decodePaidNoticeExport(result, kind, kind === "premium" && round === undefined);
      if (!bytes) { setMessage("The report could not be read safely. No file was downloaded."); return; }
      const url = URL.createObjectURL(new Blob([bytes], { type: result.mediaType }));
      const link = document.createElement("a");
      link.href = url; link.download = kind === "deepDive" ? "Truth-Weaver-Deep-Dive.txt" : round === undefined ? "Truth-Weaver-Premium-Consolidated.txt" : "Truth-Weaver-Premium-Round-" + round + ".txt";
      link.rel = "noreferrer noopener"; link.referrerPolicy = "no-referrer";
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Report download requested.");
    });
  }

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const question = String(form.get("question") ?? "").trim();
    if (form.get("consent") !== "on" || question.length < 3 || question.length > 1000) { setMessage("Review your question and consent before sending."); return; }
    mutate(headers => followUp({ data: { orderId, question }, headers }));
  }

  return <div className="mt-4 space-y-4 border-t border-gold/20 pt-4" aria-busy={busy}>
    <h3 className="font-serif text-xl">{title(kind)} · Order {orderId.split("/").at(-1)}</h3>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={tw.btn} disabled={busy} onClick={open}>Verify session access</button>
      <button type="button" className={tw.ghost} disabled={busy} onClick={close}>Close session</button>
    </div>
    {busy && <StateBox kind="loading">Verifying or processing your session…</StateBox>}
    {message && <p role="status" className="text-sm text-parchment/70">{message}</p>}
    {session?.kind === "deepDive" && <>
      <p>Follow-up questions remaining: {session.value.followUpsRemaining}</p>
      {!session.value.reportReady && <NoticeForm busy={busy} kind={kind} submit={submitNotice} />}
      {session.value.reportReady && <>
        <button type="button" disabled={busy} className={tw.btn} onClick={() => download()}>Download Deep Dive report</button>
        {session.value.updatedExportAvailable && <button type="button" disabled={busy} className={tw.ghost} onClick={() => mutate(headers => refreshDeep({ data: { orderId }, headers }))}>Refresh updated report</button>}
        <ul className="space-y-3">{session.value.followUps.map(item => <li key={item.sequence} className="break-words">
          <p className="font-semibold">{item.question}</p><p className="whitespace-pre-wrap">{item.answer}</p>
          {item.uncertainties.length > 0 && <p className="text-sm text-parchment/70">Unverified: {item.uncertainties.join("; ")}</p>}
        </li>)}</ul>
        {session.value.followUpsRemaining > 0 && <form onSubmit={ask} className="space-y-3">
          <label className="block">Follow-up question<textarea name="question" required minLength={3} maxLength={1000} className={tw.input} /></label>
          <label className="flex gap-2 text-sm"><input type="checkbox" name="consent" required /> I consent to sending this question for AI analysis. A claimed slot may be consumed even if generation fails.</label>
          <button type="submit" disabled={busy} className={tw.btn}>Submit follow-up question</button>
        </form>}
      </>}
    </>}
    {session?.kind === "premium" && <>
      <p>Analysis rounds remaining: {session.value.roundsRemaining}</p>
      {session.value.roundsRemaining > 0 && <NoticeForm busy={busy} kind={kind} submit={submitNotice} />}
      <ul className="space-y-3">{session.value.rounds.map(item => <li key={item.round} className="break-words">
        <p>Round {item.round} · {item.documentTitle || "Notice"}</p>
        <button type="button" disabled={busy} className={tw.ghost} onClick={() => download(item.round)}>Download round {item.round}</button>
      </li>)}</ul>
      {session.value.consolidatedUpdateAvailable && <button type="button" disabled={busy} className={tw.btn} onClick={() => mutate(headers => refreshPremium({ data: { orderId }, headers }))}>Refresh consolidated report</button>}
      {session.value.consolidatedVersion > 0 && <button type="button" disabled={busy} className={tw.ghost} onClick={() => download()}>Download consolidated report</button>}
    </>}
  </div>;
}

function NoticeForm({ busy, kind, submit }: { busy: boolean; kind: PaidNoticeKind; submit: (notice: NoticeAnalyzerInput, contextNote: string) => void }) {
  const [invalid, setInvalid] = useState(false);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const notice = parsePaidNoticeForm(data);
    setInvalid(!notice);
    if (notice) submit(notice, String(data.get("contextNote") ?? "").trim());
  }
  return <form onSubmit={onSubmit} className="space-y-3">
    <p className="text-sm text-parchment/70">Paste only the reviewed notice text needed for analysis. Remove unnecessary personal identifiers. A claimed generation slot may be consumed even if generation fails.</p>
    <label className="block">Notice text<textarea className={tw.input} name="noticeText" required minLength={40} maxLength={NOTICE_TEXT_MAX} rows={6} /></label>
    <label className="block">Jurisdiction<select className={tw.input} name="jurisdictionType" required defaultValue=""><option value="">Choose jurisdiction</option><option value="federal">Federal</option><option value="state">State</option><option value="international">International</option></select></label>
    <label className="block">Jurisdiction detail<input className={tw.input} name="jurisdictionDetail" maxLength={120} /></label>
    <label className="block">Document title<input className={tw.input} name="documentTitle" maxLength={160} /></label>
    <label className="block">Document type<input className={tw.input} name="documentType" maxLength={120} /></label>
    <label className="block">Issuer<input className={tw.input} name="issuer" maxLength={160} /></label>
    <label className="block">Relevant notice date<input className={tw.input} name="receivedDate" type="date" required /></label>
    {kind === "premium" && <label className="block">Context update (optional)<textarea className={tw.input} name="contextNote" maxLength={1000} /></label>}
    <label className="flex gap-2 text-sm"><input type="checkbox" name="consent" required /> I consent to sending the reviewed text for AI analysis.</label>
    {invalid && <StateBox kind="error">Check the notice text, jurisdiction, date and consent before submitting.</StateBox>}
    <button type="submit" className={tw.btn} disabled={busy}>{kind === "deepDive" ? "Prepare Deep Dive report" : "Run Premium analysis round"}</button>
  </form>;
}

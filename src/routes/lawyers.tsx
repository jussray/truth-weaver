import { createFileRoute, Link } from "@tanstack/react-router";
import { CounselPage, tw } from "@/components/counsel/page";
import { pageHead } from "@/lib/seo";
import { LAWYER_SERVICES, SERVICE_DISCLOSURE } from "@/lib/lawyer-services";
export const Route = createFileRoute("/lawyers")({
  head: () => pageHead({ path: "/lawyers", title: "Prepare to speak with a lawyer | Truth Weaver", description: "Understand separate Case Prep and lawyer fees, prepare your intake packet, and review the partner-session launch hold.", noindex: true }),
  component: LawyersPage,
});
function LawyersPage() {
  return <CounselPage title="Human help, with clear fees" eyebrow="Lawyer partners">
    <section className={`${tw.card} space-y-4`}>
      <h2 className="font-serif text-2xl">Your explainer stays free</h2>
      <p className="leading-7 text-parchment/75">Upload a notice, read the explanation and prepare questions without buying a Snapshot. Guides, templates and courses are separate educational resources, not human legal services.</p>
      <div className="flex flex-wrap gap-3"><Link to="/notice-analyzer" className={tw.btn}>Explain my notice free</Link><Link to="/case-prep" className={tw.ghost}>Prepare my intake packet</Link></div>
    </section>
    <section className={`${tw.card} mt-6 space-y-4`}>
      <h2 className="font-serif text-2xl">Know what you are paying for</h2>
      <p className="leading-7 text-parchment/75">{SERVICE_DISCLOSURE}</p>
      <p className="leading-7 text-parchment/75">Proposed Case Prep fee: ${LAWYER_SERVICES.casePrep.priceUsd} per requested session. Proposed lawyer listing subscription: ${LAWYER_SERVICES.listing.priceUsd}/month, fixed regardless of clients or what the lawyer bills. These are draft prices, not available purchases.</p>
      <p className="text-sm text-gold">No payment is taken in this preview. Founder and partner-lawyer sign-off is required before live charging.</p>
    </section>
    <section className={`${tw.card} mt-6 space-y-4`}>
      <h2 className="font-serif text-2xl">Choose a lawyer after reviewing their terms</h2>
      <p className="leading-7 text-parchment/75">No partner lawyers are available to request through Truth Weaver yet. We will not fill this space with made-up profiles. Each reviewed listing will state jurisdiction, practice areas, the session price, scope and what is not included. No ratings, best-lawyer rankings or outcome guarantees.</p>
      <p className="text-sm text-parchment/70">For urgent deadlines, contact a licensed lawyer, legal aid, court self-help center or an official referral service directly. Do not wait for this preview.</p>
      <Link to="/lawyer-workspace" className={tw.ghost}>Lawyer listing draft and intake inbox</Link>
    </section>
    <section data-testid="partner-interest-cta" className={`${tw.card} mt-6 space-y-4`}>
      <h2 className="font-serif text-2xl">Are you a lawyer?</h2>
      <p className="leading-7 text-parchment/75">Tell us you are interested in partner listings before they open. A free account is required so we can reply. Sending interest is not an application or agreement, and nothing is published or charged.</p>
      <Link to="/partner-interest" className={tw.btn}>Express partner interest</Link>
    </section>
    <details className={`${tw.card} mt-6`}><summary className="cursor-pointer text-gold">Why partner sessions are still on hold</summary><p className="mt-3 text-sm leading-6 text-parchment/75">Separating the fees is not legal clearance. Advertising, referral, privacy and unauthorized-practice rules need review in each jurisdiction. Arizona ABS, the Utah sandbox and certified referral services do not automatically authorize Truth Weaver. Legal fee sharing is disabled everywhere.</p><div className="mt-3 flex flex-wrap gap-4 text-sm text-gold"><a href="https://www.njcourts.gov/sites/default/files/notices/2017/06/n170621f.pdf" target="_blank" rel="noreferrer">NJ joint opinion 732/44/54 (2017)</a><a href="https://nysba.org/ethics-opinion-1132/" target="_blank" rel="noreferrer">NYSBA opinion 1132 (2017)</a></div><p className="mt-3 text-xs text-parchment/60">Dated, fact-specific references, not current approval of this model. Governing law is the authority.</p></details>
  </CounselPage>;
}

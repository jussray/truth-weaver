import { Link } from "@tanstack/react-router";
import { tw } from "@/components/counsel/page";

/** Public entrance, not an authorization decision. Private routes and APIs retain their own checks. */
export function AccountWelcome({ compact = false }: { compact?: boolean }) {
  return <section data-testid="account-welcome" aria-label="Welcome to Truth Weaver" className={compact ? "mx-auto mb-4 max-w-md text-sm text-parchment/75" : "mx-auto my-8 max-w-4xl rounded-2xl border border-gold/25 bg-ink/70 p-6 text-parchment"}>
    <p className={tw.label}>Truth Weaver Counsel</p>
    <h2 className="mt-2 font-serif text-2xl">Welcome to your private research workspace.</h2>
    <p className="mt-3 text-sm leading-6 text-parchment/75">Create an account or sign in to run legal research, save your work and access purchased reports. Your account email is used for account access and essential service messages. Optional product updates and limited usage analytics are separate choices in your account settings.</p>
    {!compact && <div className="mt-4 flex flex-wrap gap-3">
      <Link to="/signup" className={tw.btn}>Create your account</Link>
      <Link to="/login" className={tw.ghost}>Sign in to your workspace</Link>
    </div>}
    <p className="mt-3 text-xs text-parchment/60">Educational research, not legal advice. No legal notice text or research questions are collected for usage analytics.</p>
  </section>;
}

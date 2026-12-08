import type { PaymentProofDecision } from "./shopify-order-proof";
import type { CustomerBinding } from "./snapshot-entitlement";

/**
 * $49 Premium entitlement seam. Pure and server-only by contract, mirroring
 * the Deep Dive seam: every input must come from server-owned state, never
 * from the request body, checkout return URL, query string, cookie, or
 * continuity marker.
 *
 * - authUserId: from requireSupabaseAuth context (server-validated session)
 * - binding: server-persisted link between that user and a Shopify customer
 * - proof: result of a FRESH Admin read (verifyFreshTruthWeaverPurchase)
 * - entitlement: server-persisted grant row, including revocation state
 *
 * The multi-round bound is a counted, durable claim: at most
 * PREMIUM_MAX_ROUNDS rounds per paid order, claimed atomically by the
 * tw_claim_premium_round RPC. The Premium copy promises the paper explained
 * "across multiple rounds" with "next steps that update as facts come in"
 * but states no number. Three total rounds — the initial pass plus two
 * update rounds — is the smallest count that makes both promises real
 * (more than one round, and more than one update) while capping paid AI
 * exposure per order; each Premium round is a full analyzer pass, far
 * heavier than a Deep Dive follow-up question, so the bound sits below
 * Deep Dive's five. It is enforced by the database claim, never by
 * client state.
 */
export const PREMIUM_MAX_ROUNDS = 3;
export const PREMIUM_CONTEXT_NOTE_MAX_CHARS = 1000;

export type PremiumEntitlement = {
  authUserId: string;
  orderId: string;
  offer: "premium";
  grantedAt: string;
  revokedAt: string | null;
  expiresAt: string | null;
};

export type PremiumAccessDecision =
  | { access: true; orderId: string; authority: "non-authorizing" }
  | {
      access: false;
      reason:
        | "not_authenticated"
        | "customer_not_bound"
        | "payment_not_proven"
        | "no_entitlement"
        | "entitlement_mismatch"
        | "revoked"
        | "expired";
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function decidePremiumAccess(input: {
  authUserId: string | null;
  binding: CustomerBinding | null;
  proof: PaymentProofDecision | null;
  entitlement: PremiumEntitlement | null;
  now: Date;
}): PremiumAccessDecision {
  const { authUserId, binding, proof, entitlement, now } = input;
  const deny = (reason: Extract<PremiumAccessDecision, { access: false }>["reason"]) =>
    ({ access: false, reason }) as const;

  if (!authUserId || !UUID.test(authUserId)) return deny("not_authenticated");
  if (!binding || binding.authUserId !== authUserId) return deny("customer_not_bound");
  if (!proof || proof.granted !== true || proof.offer !== "premium") return deny("payment_not_proven");
  if (!entitlement) return deny("no_entitlement");
  if (entitlement.authUserId !== authUserId || entitlement.orderId !== proof.orderId ||
      entitlement.offer !== "premium") return deny("entitlement_mismatch");
  if (entitlement.revokedAt !== null) return deny("revoked");
  if (entitlement.expiresAt !== null) {
    const exp = Date.parse(entitlement.expiresAt);
    if (!Number.isFinite(exp) || exp <= now.getTime()) return deny("expired");
  }
  return { access: true, orderId: proof.orderId, authority: "non-authorizing" };
}

/** Remaining rounds from a durable claimed-slot count. Never negative. */
export function premiumRoundsRemaining(claimedSlots: number): number {
  if (!Number.isSafeInteger(claimedSlots) || claimedSlots < 0) return 0;
  return Math.max(0, PREMIUM_MAX_ROUNDS - claimedSlots);
}

/** Returns the cleaned context note, or null when absent/unusable. */
export function cleanPremiumContextNote(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/\p{Cc}+/gu, " ").trim();
  if (cleaned.length === 0 || cleaned.length > PREMIUM_CONTEXT_NOTE_MAX_CHARS) return null;
  return cleaned;
}

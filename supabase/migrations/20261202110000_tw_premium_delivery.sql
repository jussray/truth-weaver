-- Trust boundary for Truth Weaver $49 Notice Premium purchases.
-- Mirrors the Deep Dive trust boundary (20261202100000), which mirrors
-- Snapshot (20261014095600): this migration never marks an order paid,
-- publishes a Shopify product or authorizes a download. Only server-side,
-- verified Shopify identity and paid-order processing may write these
-- records. The multi-round bound (3 rounds per paid order) is enforced
-- atomically by tw_claim_premium_round and backed by the round CHECK on
-- the reservation table. The provenance trail is append-only: clients get
-- no write path at all, and a trigger rejects UPDATE/DELETE for every role.

CREATE TABLE public.tw_premium_entitlements (
  order_gid text PRIMARY KEY CHECK (order_gid ~ '^gid://shopify/Order/[1-9][0-9]*$'),
  auth_user_id uuid NOT NULL REFERENCES public.tw_shopify_customer_bindings(auth_user_id) ON DELETE CASCADE,
  variant_gid text NOT NULL CHECK (variant_gid = 'gid://shopify/ProductVariant/68177215881437'),
  offer text NOT NULL DEFAULT 'premium' CHECK (offer = 'premium'),
  shopify_verified_at timestamptz NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_premium_expiry_after_grant CHECK (expires_at IS NULL OR expires_at > granted_at),
  CONSTRAINT tw_premium_order_owner_unique UNIQUE (order_gid, auth_user_id)
);
CREATE INDEX tw_premium_entitlements_owner_idx ON public.tw_premium_entitlements (auth_user_id);
ALTER TABLE public.tw_premium_entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_premium_entitlements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tw_premium_entitlements TO authenticated;
GRANT ALL ON public.tw_premium_entitlements TO service_role;
CREATE POLICY tw_premium_read_own_entitlements ON public.tw_premium_entitlements
  FOR SELECT TO authenticated USING (auth.uid() = auth_user_id);
-- Authenticated clients cannot insert, modify or delete grants, including their own.

-- One durable reservation row per claimed round slot. A claimed round is
-- never automatically released, so a provider failure after the claim still
-- counts against the bound (same rule as Deep Dive follow-up slots and the
-- Snapshot generation reservation). Only completed rounds get a rounds row.
CREATE TABLE public.tw_premium_round_reservations (
  order_gid text NOT NULL,
  auth_user_id uuid NOT NULL,
  round integer NOT NULL CHECK (round BETWEEN 1 AND 3),
  reserved_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_premium_round_reservation_owner_fk FOREIGN KEY (order_gid, auth_user_id)
    REFERENCES public.tw_premium_entitlements (order_gid, auth_user_id) ON DELETE CASCADE,
  CONSTRAINT tw_premium_round_reservations_pkey PRIMARY KEY (order_gid, round)
);
ALTER TABLE public.tw_premium_round_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_premium_round_reservations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tw_premium_round_reservations TO service_role;
-- No client policies: only the trusted service-role RPC can claim a round.

-- Completed rounds: the input descriptor the buyer supplied for the round
-- plus the output descriptor of the analysis pass it produced. Written once,
-- at completion, by the server only.
CREATE TABLE public.tw_premium_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_gid text NOT NULL,
  auth_user_id uuid NOT NULL,
  round integer NOT NULL CHECK (round BETWEEN 1 AND 3),
  document_title text NOT NULL DEFAULT '',
  document_type text NOT NULL DEFAULT '',
  issuer text NOT NULL DEFAULT '',
  received_date text NOT NULL DEFAULT '',
  jurisdiction_type text NOT NULL DEFAULT '',
  jurisdiction_detail text NOT NULL DEFAULT '',
  context_note text CHECK (context_note IS NULL OR char_length(context_note) BETWEEN 1 AND 1000),
  text_chars integer NOT NULL CHECK (text_chars >= 0),
  generated_at text NOT NULL,
  report_version integer NOT NULL CHECK (report_version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_premium_round_slot_fk FOREIGN KEY (order_gid, round)
    REFERENCES public.tw_premium_round_reservations (order_gid, round) ON DELETE CASCADE,
  CONSTRAINT tw_premium_round_owner_fk FOREIGN KEY (order_gid, auth_user_id)
    REFERENCES public.tw_premium_entitlements (order_gid, auth_user_id) ON DELETE CASCADE,
  CONSTRAINT tw_premium_round_unique UNIQUE (order_gid, round)
);
CREATE INDEX tw_premium_rounds_owner_idx ON public.tw_premium_rounds (auth_user_id, order_gid, round);
ALTER TABLE public.tw_premium_rounds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_premium_rounds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tw_premium_rounds TO authenticated;
GRANT ALL ON public.tw_premium_rounds TO service_role;
CREATE POLICY tw_premium_read_own_rounds ON public.tw_premium_rounds
  FOR SELECT TO authenticated USING (auth.uid() = auth_user_id);
-- Authenticated clients cannot insert, modify or delete rounds, including their own.

-- Append-only provenance trail: one input entry per claimed round (written
-- before the paid AI call, so a round whose generation never completed is
-- still visible in the chain) and one output entry per completed round.
-- `seq` is the strict append order the consolidated export renders.
CREATE TABLE public.tw_premium_provenance (
  seq bigint GENERATED ALWAYS AS IDENTITY,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_gid text NOT NULL,
  auth_user_id uuid NOT NULL,
  round integer NOT NULL CHECK (round BETWEEN 1 AND 3),
  kind text NOT NULL CHECK (kind IN ('round_input', 'round_output')),
  document_title text,
  document_type text,
  issuer text,
  context_note text CHECK (context_note IS NULL OR char_length(context_note) BETWEEN 1 AND 1000),
  text_chars integer CHECK (text_chars IS NULL OR text_chars >= 0),
  generated_at text,
  report_version integer CHECK (report_version IS NULL OR report_version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_premium_provenance_shape CHECK (
    (kind = 'round_input' AND text_chars IS NOT NULL AND generated_at IS NULL AND report_version IS NULL)
    OR (kind = 'round_output' AND generated_at IS NOT NULL AND report_version IS NOT NULL AND text_chars IS NULL)
  ),
  CONSTRAINT tw_premium_provenance_owner_fk FOREIGN KEY (order_gid, auth_user_id)
    REFERENCES public.tw_premium_entitlements (order_gid, auth_user_id) ON DELETE CASCADE,
  CONSTRAINT tw_premium_provenance_round_unique UNIQUE (order_gid, round, kind)
);
CREATE INDEX tw_premium_provenance_owner_idx ON public.tw_premium_provenance (auth_user_id, order_gid, seq);
ALTER TABLE public.tw_premium_provenance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_premium_provenance FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tw_premium_provenance TO authenticated;
GRANT ALL ON public.tw_premium_provenance TO service_role;
CREATE POLICY tw_premium_read_own_provenance ON public.tw_premium_provenance
  FOR SELECT TO authenticated USING (auth.uid() = auth_user_id);
-- No role can rewrite the trail: UPDATE and DELETE are rejected outright,
-- so history cannot be laundered after the fact. (This also means deleting
-- an entitlement that has provenance rows aborts on the cascade — the trail
-- outlives the grant by design; revocation is a column, never a delete.)
CREATE OR REPLACE FUNCTION public.tw_premium_provenance_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'tw_premium_provenance is append-only';
END;
$$;
CREATE TRIGGER tw_premium_provenance_no_update
  BEFORE UPDATE OR DELETE ON public.tw_premium_provenance
  FOR EACH ROW EXECUTE FUNCTION public.tw_premium_provenance_append_only();

-- Export objects for Premium: one 'round' location per completed round and
-- 'consolidated' locations rebuilt as later rounds land. Versions share one
-- per-order sequence, exactly like Deep Dive report locations.
CREATE TABLE public.tw_premium_report_locations (
  order_gid text NOT NULL,
  auth_user_id uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  scope text NOT NULL CHECK (scope IN ('round', 'consolidated')),
  round integer NOT NULL CHECK (round BETWEEN 1 AND 3),
  CONSTRAINT tw_premium_report_owner_fk FOREIGN KEY (order_gid, auth_user_id)
    REFERENCES public.tw_premium_entitlements (order_gid, auth_user_id) ON DELETE CASCADE,
  private_storage_key text NOT NULL UNIQUE CHECK (char_length(private_storage_key) BETWEEN 12 AND 512),
  media_type text NOT NULL CHECK (media_type = 'text/plain;charset=utf-8'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_premium_report_locations_pkey PRIMARY KEY (order_gid, version)
);
CREATE INDEX tw_premium_report_locations_owner_idx
  ON public.tw_premium_report_locations (auth_user_id, order_gid, scope, round);
ALTER TABLE public.tw_premium_report_locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_premium_report_locations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tw_premium_report_locations TO service_role;
-- No client read of private object keys. Report access must be server-issued,
-- after a fresh Shopify order verification, identity binding, entitlement and owner check.

-- Atomically claims the next round slot for a live entitlement.
-- Returns the claimed round (> 0), 0 when the round bound is exhausted,
-- or -1 when no live entitlement exists for this owner and order. The
-- entitlement row lock serializes concurrent claims, so the count check and
-- the insert can never race past the bound.
CREATE OR REPLACE FUNCTION public.tw_claim_premium_round(
  p_auth_user_id uuid, p_order_gid text
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '' AS $$
DECLARE
  claimed_count integer;
  next_round integer;
BEGIN
  PERFORM 1
  FROM public.tw_premium_entitlements AS e
  WHERE e.order_gid = p_order_gid AND e.auth_user_id = p_auth_user_id
    AND e.offer = 'premium' AND e.revoked_at IS NULL
    AND (e.expires_at IS NULL OR e.expires_at > now())
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN -1;
  END IF;
  SELECT count(*) INTO claimed_count
  FROM public.tw_premium_round_reservations AS r
  WHERE r.order_gid = p_order_gid;
  IF claimed_count >= 3 THEN
    RETURN 0;
  END IF;
  next_round := claimed_count + 1;
  INSERT INTO public.tw_premium_round_reservations (order_gid, auth_user_id, round)
  VALUES (p_order_gid, p_auth_user_id, next_round);
  RETURN next_round;
END;
$$;
REVOKE ALL ON FUNCTION public.tw_claim_premium_round(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tw_claim_premium_round(uuid, text) TO service_role;

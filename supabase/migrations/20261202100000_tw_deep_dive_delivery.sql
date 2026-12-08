-- Trust boundary for Truth Weaver $29 Notice Deep Dive purchases.
-- Mirrors the Snapshot trust boundary (20261014095600): this migration never
-- marks an order paid, publishes a Shopify product or authorizes a download.
-- Only server-side, verified Shopify identity and paid-order processing may
-- write these records. The follow-up session bound (5 questions per paid
-- order) is enforced atomically by tw_claim_deepdive_followup and backed by
-- the sequence CHECK on the reservation table.

CREATE TABLE public.tw_deepdive_entitlements (
  order_gid text PRIMARY KEY CHECK (order_gid ~ '^gid://shopify/Order/[1-9][0-9]*$'),
  auth_user_id uuid NOT NULL REFERENCES public.tw_shopify_customer_bindings(auth_user_id) ON DELETE CASCADE,
  variant_gid text NOT NULL CHECK (variant_gid = 'gid://shopify/ProductVariant/68177215324381'),
  offer text NOT NULL DEFAULT 'deepDive' CHECK (offer = 'deepDive'),
  shopify_verified_at timestamptz NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_deepdive_expiry_after_grant CHECK (expires_at IS NULL OR expires_at > granted_at),
  CONSTRAINT tw_deepdive_order_owner_unique UNIQUE (order_gid, auth_user_id)
);
CREATE INDEX tw_deepdive_entitlements_owner_idx ON public.tw_deepdive_entitlements (auth_user_id);
ALTER TABLE public.tw_deepdive_entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_deepdive_entitlements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tw_deepdive_entitlements TO authenticated;
GRANT ALL ON public.tw_deepdive_entitlements TO service_role;
CREATE POLICY tw_deepdive_read_own_entitlements ON public.tw_deepdive_entitlements
  FOR SELECT TO authenticated USING (auth.uid() = auth_user_id);
-- Authenticated clients cannot insert, modify or delete grants, including their own.

CREATE TABLE public.tw_deepdive_report_locations (
  order_gid text NOT NULL,
  auth_user_id uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  followups_through integer NOT NULL DEFAULT 0 CHECK (followups_through >= 0),
  CONSTRAINT tw_deepdive_report_owner_fk FOREIGN KEY (order_gid, auth_user_id)
    REFERENCES public.tw_deepdive_entitlements (order_gid, auth_user_id) ON DELETE CASCADE,
  private_storage_key text NOT NULL UNIQUE CHECK (char_length(private_storage_key) BETWEEN 12 AND 512),
  media_type text NOT NULL CHECK (media_type = 'text/plain;charset=utf-8'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_deepdive_report_locations_pkey PRIMARY KEY (order_gid, version)
);
ALTER TABLE public.tw_deepdive_report_locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_deepdive_report_locations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tw_deepdive_report_locations TO service_role;
-- No client read of private object keys. Report access must be server-issued,
-- after a fresh Shopify order verification, identity binding, entitlement and owner check.

-- One paid AI attempt per Shopify order for the base Deep Dive report.
-- Reservation is durable and never automatically released after ambiguous
-- provider failures or retries (same rule as Snapshot generation).
CREATE TABLE public.tw_deepdive_generation_reservations (
  order_gid text PRIMARY KEY REFERENCES public.tw_deepdive_entitlements(order_gid) ON DELETE CASCADE,
  auth_user_id uuid NOT NULL,
  reserved_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_deepdive_generation_owner_fk FOREIGN KEY (order_gid, auth_user_id)
    REFERENCES public.tw_deepdive_entitlements (order_gid, auth_user_id) ON DELETE CASCADE
);
ALTER TABLE public.tw_deepdive_generation_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_deepdive_generation_reservations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tw_deepdive_generation_reservations TO service_role;
-- No client policies: only the trusted service-role RPC can claim a slot.
CREATE OR REPLACE FUNCTION public.tw_reserve_deepdive_generation(
  p_auth_user_id uuid, p_order_gid text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '' AS $$
DECLARE claimed integer;
BEGIN
  -- Payment and current entitlement are checked again by the server caller.
  -- Locking with a unique order key prevents concurrent paid AI calls.
  INSERT INTO public.tw_deepdive_generation_reservations (order_gid, auth_user_id)
  SELECT e.order_gid, e.auth_user_id
  FROM public.tw_deepdive_entitlements AS e
  WHERE e.order_gid = p_order_gid AND e.auth_user_id = p_auth_user_id
    AND e.offer = 'deepDive' AND e.revoked_at IS NULL
    AND (e.expires_at IS NULL OR e.expires_at > now())
  ON CONFLICT (order_gid) DO NOTHING;
  GET DIAGNOSTICS claimed = ROW_COUNT;
  RETURN claimed = 1;
END;
$$;
REVOKE ALL ON FUNCTION public.tw_reserve_deepdive_generation(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tw_reserve_deepdive_generation(uuid, text) TO service_role;

-- Bounded follow-up session: one reservation row per claimed question slot.
-- A claimed slot is durable and never automatically released, so a provider
-- failure after the claim still counts against the bound (same rule as the
-- Snapshot generation reservation). Only answered slots get a followups row.
CREATE TABLE public.tw_deepdive_followup_reservations (
  order_gid text NOT NULL,
  auth_user_id uuid NOT NULL,
  sequence integer NOT NULL CHECK (sequence BETWEEN 1 AND 5),
  reserved_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_deepdive_followup_reservation_owner_fk FOREIGN KEY (order_gid, auth_user_id)
    REFERENCES public.tw_deepdive_entitlements (order_gid, auth_user_id) ON DELETE CASCADE,
  CONSTRAINT tw_deepdive_followup_reservations_pkey PRIMARY KEY (order_gid, sequence)
);
ALTER TABLE public.tw_deepdive_followup_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_deepdive_followup_reservations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tw_deepdive_followup_reservations TO service_role;
-- No client policies: only the trusted service-role RPC can claim a slot.

CREATE TABLE public.tw_deepdive_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_gid text NOT NULL,
  auth_user_id uuid NOT NULL,
  sequence integer NOT NULL CHECK (sequence BETWEEN 1 AND 5),
  question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 1000),
  answer text NOT NULL CHECK (char_length(answer) BETWEEN 1 AND 4000),
  uncertainties text[] NOT NULL DEFAULT '{}' CHECK (cardinality(uncertainties) <= 6),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tw_deepdive_followup_slot_fk FOREIGN KEY (order_gid, sequence)
    REFERENCES public.tw_deepdive_followup_reservations (order_gid, sequence) ON DELETE CASCADE,
  CONSTRAINT tw_deepdive_followup_owner_fk FOREIGN KEY (order_gid, auth_user_id)
    REFERENCES public.tw_deepdive_entitlements (order_gid, auth_user_id) ON DELETE CASCADE,
  CONSTRAINT tw_deepdive_followup_sequence_unique UNIQUE (order_gid, sequence)
);
CREATE INDEX tw_deepdive_followups_owner_idx ON public.tw_deepdive_followups (auth_user_id, order_gid, sequence);
ALTER TABLE public.tw_deepdive_followups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_deepdive_followups FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tw_deepdive_followups TO authenticated;
GRANT ALL ON public.tw_deepdive_followups TO service_role;
CREATE POLICY tw_deepdive_read_own_followups ON public.tw_deepdive_followups
  FOR SELECT TO authenticated USING (auth.uid() = auth_user_id);
-- Authenticated clients cannot insert, modify or delete follow-ups, including their own.

-- Atomically claims the next follow-up slot for a live entitlement.
-- Returns the claimed sequence (> 0), 0 when the session bound is exhausted,
-- or -1 when no live entitlement exists for this owner and order. The
-- entitlement row lock serializes concurrent claims, so the count check and
-- the insert can never race past the bound.
CREATE OR REPLACE FUNCTION public.tw_claim_deepdive_followup(
  p_auth_user_id uuid, p_order_gid text
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '' AS $$
DECLARE
  claimed_count integer;
  next_sequence integer;
BEGIN
  PERFORM 1
  FROM public.tw_deepdive_entitlements AS e
  WHERE e.order_gid = p_order_gid AND e.auth_user_id = p_auth_user_id
    AND e.offer = 'deepDive' AND e.revoked_at IS NULL
    AND (e.expires_at IS NULL OR e.expires_at > now())
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN -1;
  END IF;
  SELECT count(*) INTO claimed_count
  FROM public.tw_deepdive_followup_reservations AS r
  WHERE r.order_gid = p_order_gid;
  IF claimed_count >= 5 THEN
    RETURN 0;
  END IF;
  next_sequence := claimed_count + 1;
  INSERT INTO public.tw_deepdive_followup_reservations (order_gid, auth_user_id, sequence)
  VALUES (p_order_gid, p_auth_user_id, next_sequence);
  RETURN next_sequence;
END;
$$;
REVOKE ALL ON FUNCTION public.tw_claim_deepdive_followup(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tw_claim_deepdive_followup(uuid, text) TO service_role;

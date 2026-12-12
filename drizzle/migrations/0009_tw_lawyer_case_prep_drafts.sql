CREATE TABLE public.tw_lawyer_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL UNIQUE,
 display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 160),
 jurisdiction text NOT NULL CHECK (char_length(jurisdiction) BETWEEN 1 AND 240),
 practice_areas text NOT NULL CHECK (char_length(practice_areas) BETWEEN 1 AND 1000),
 scope text NOT NULL CHECK (char_length(scope) BETWEEN 1 AND 2000),
 exclusions text NOT NULL CHECK (char_length(exclusions) BETWEEN 1 AND 2000),
 session_price_cents integer NOT NULL CHECK (session_price_cents >= 0), currency text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
 payment_url text NOT NULL CHECK (payment_url ~ '^https://[^/[:space:]]+'),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','suspended')),
 launch_hold boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.tw_lawyer_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tw_lawyer_profiles TO anon, authenticated;
GRANT INSERT (user_id,display_name,jurisdiction,practice_areas,scope,exclusions,session_price_cents,payment_url), UPDATE (display_name,jurisdiction,practice_areas,scope,exclusions,session_price_cents,payment_url) ON public.tw_lawyer_profiles TO authenticated;
GRANT ALL ON public.tw_lawyer_profiles TO service_role;
ALTER TABLE public.tw_lawyer_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY lawyer_public_read ON public.tw_lawyer_profiles FOR SELECT TO anon USING (status = 'approved' AND NOT launch_hold);
CREATE POLICY lawyer_owned_or_public_read ON public.tw_lawyer_profiles FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (status = 'approved' AND NOT launch_hold));
CREATE POLICY lawyer_own_draft_insert ON public.tw_lawyer_profiles FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND status = 'draft' AND launch_hold);
CREATE POLICY lawyer_own_draft_update ON public.tw_lawyer_profiles FOR UPDATE TO authenticated USING (user_id = (select auth.uid()) AND status = 'draft' AND launch_hold) WITH CHECK (user_id = (select auth.uid()) AND status = 'draft' AND launch_hold);
CREATE TRIGGER lawyer_profile_updated BEFORE UPDATE ON public.tw_lawyer_profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TABLE public.tw_case_prep_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
 lawyer_profile_id uuid REFERENCES public.tw_lawyer_profiles(id),
 title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
 jurisdiction text NOT NULL CHECK (char_length(jurisdiction) BETWEEN 1 AND 240),
 timeline text NOT NULL DEFAULT '' CHECK (char_length(timeline) <= 10000),
 documents text NOT NULL DEFAULT '' CHECK (char_length(documents) <= 6000),
 questions text NOT NULL DEFAULT '' CHECK (char_length(questions) <= 6000),
 goal text NOT NULL DEFAULT '' CHECK (char_length(goal) <= 3000),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','accepted','declined','withdrawn')),
 share_consent_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX case_prep_owner_created ON public.tw_case_prep_requests(user_id,created_at DESC);
CREATE INDEX case_prep_lawyer ON public.tw_case_prep_requests(lawyer_profile_id);
REVOKE ALL ON public.tw_case_prep_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.tw_case_prep_requests TO authenticated;
GRANT INSERT (user_id,title,jurisdiction,timeline,documents,questions,goal), UPDATE (title,jurisdiction,timeline,documents,questions,goal) ON public.tw_case_prep_requests TO authenticated;
GRANT ALL ON public.tw_case_prep_requests TO service_role;
ALTER TABLE public.tw_case_prep_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY case_prep_owner_or_recipient_read ON public.tw_case_prep_requests FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (status IN ('sent','accepted') AND share_consent_at IS NOT NULL AND lawyer_profile_id IN (SELECT id FROM public.tw_lawyer_profiles WHERE user_id = (select auth.uid()) AND status = 'approved' AND NOT launch_hold)));
CREATE POLICY case_prep_own_draft_insert ON public.tw_case_prep_requests FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND status = 'draft' AND lawyer_profile_id IS NULL AND share_consent_at IS NULL);
CREATE POLICY case_prep_own_draft_update ON public.tw_case_prep_requests FOR UPDATE TO authenticated USING (user_id = (select auth.uid()) AND status = 'draft') WITH CHECK (user_id = (select auth.uid()) AND status = 'draft' AND lawyer_profile_id IS NULL AND share_consent_at IS NULL);
CREATE POLICY case_prep_own_draft_delete ON public.tw_case_prep_requests FOR DELETE TO authenticated USING (user_id = (select auth.uid()) AND status = 'draft');
CREATE TRIGGER case_prep_updated BEFORE UPDATE ON public.tw_case_prep_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TABLE public.tw_jurisdiction_service_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), jurisdiction text NOT NULL UNIQUE,
 program text NOT NULL, authority_url text NOT NULL, review_note text NOT NULL DEFAULT '',
 fee_share_enabled boolean NOT NULL DEFAULT false CHECK (fee_share_enabled = false),
 reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.tw_jurisdiction_service_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tw_jurisdiction_service_reviews TO authenticated;
GRANT ALL ON public.tw_jurisdiction_service_reviews TO service_role;
ALTER TABLE public.tw_jurisdiction_service_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_review_merchant_read ON public.tw_jurisdiction_service_reviews FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'merchant')));
CREATE INDEX tw_deepdive_locations_order_owner ON public.tw_deepdive_report_locations(order_gid,auth_user_id);
CREATE INDEX tw_deepdive_generation_order_owner ON public.tw_deepdive_generation_reservations(order_gid,auth_user_id);
CREATE INDEX tw_deepdive_reservation_order_owner ON public.tw_deepdive_followup_reservations(order_gid,auth_user_id);
CREATE INDEX tw_deepdive_followup_order_owner ON public.tw_deepdive_followups(order_gid,auth_user_id);
ALTER POLICY tw_deepdive_read_own_entitlements ON public.tw_deepdive_entitlements USING ((select auth.uid()) = auth_user_id);
ALTER POLICY tw_deepdive_read_own_followups ON public.tw_deepdive_followups USING ((select auth.uid()) = auth_user_id);
CREATE INDEX tw_premium_reservation_order_owner ON public.tw_premium_round_reservations(order_gid,auth_user_id);
CREATE INDEX tw_premium_round_order_owner ON public.tw_premium_rounds(order_gid,auth_user_id);
CREATE INDEX tw_premium_provenance_order_owner ON public.tw_premium_provenance(order_gid,auth_user_id);
CREATE INDEX tw_premium_location_order_owner ON public.tw_premium_report_locations(order_gid,auth_user_id);
ALTER POLICY tw_premium_read_own_entitlements ON public.tw_premium_entitlements USING ((select auth.uid()) = auth_user_id);
ALTER POLICY tw_premium_read_own_rounds ON public.tw_premium_rounds USING ((select auth.uid()) = auth_user_id);
ALTER POLICY tw_premium_read_own_provenance ON public.tw_premium_provenance USING ((select auth.uid()) = auth_user_id);
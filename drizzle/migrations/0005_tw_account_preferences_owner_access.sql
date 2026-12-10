CREATE TABLE public.tw_account_preferences (
  user_id uuid PRIMARY KEY,
  newsletter_opt_in boolean NOT NULL DEFAULT false,
  analytics_opt_in boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.tw_account_preferences FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.tw_account_preferences TO authenticated;
GRANT SELECT ON public.tw_account_preferences TO service_role;
ALTER TABLE public.tw_account_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY tw_preferences_own_read ON public.tw_account_preferences FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY tw_preferences_own_insert ON public.tw_account_preferences FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY tw_preferences_own_update ON public.tw_account_preferences FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE FUNCTION public.tw_stamp_account_preferences() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;
REVOKE ALL ON FUNCTION public.tw_stamp_account_preferences() FROM public, anon, authenticated;
CREATE TRIGGER tw_stamp_account_preferences BEFORE INSERT OR UPDATE ON public.tw_account_preferences FOR EACH ROW EXECUTE FUNCTION public.tw_stamp_account_preferences();
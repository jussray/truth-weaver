-- Product-specific opt-in preferences. No copied email addresses, legal content,
-- device fingerprinting, IP addresses, tracking pixels, or cross-product identifiers.
begin;
create table public.tw_account_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  newsletter_opt_in boolean not null default false,
  analytics_opt_in boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.tw_account_preferences enable row level security;
revoke all on public.tw_account_preferences from public, anon, authenticated;
grant select, insert, update on public.tw_account_preferences to authenticated;
grant select on public.tw_account_preferences to service_role;
create policy tw_preferences_own_read on public.tw_account_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
create policy tw_preferences_own_insert on public.tw_account_preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy tw_preferences_own_update on public.tw_account_preferences
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function public.tw_stamp_account_preferences() returns trigger
  language plpgsql security invoker set search_path = ''
  as $$
  begin
    new.updated_at := now();
    return new;
  end;
  $$;
revoke all on function public.tw_stamp_account_preferences() from public, anon, authenticated;
create trigger tw_stamp_account_preferences
  before insert or update on public.tw_account_preferences
  for each row execute function public.tw_stamp_account_preferences();

-- A coarse daily active-account signal only. Client cannot supply event dates or content.
create table public.tw_workspace_activity (
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_day date not null default ((now() at time zone 'UTC')::date),
  primary key (user_id, activity_day)
);
alter table public.tw_workspace_activity enable row level security;
revoke all on public.tw_workspace_activity from public, anon, authenticated;
grant insert (user_id) on public.tw_workspace_activity to authenticated;
grant select on public.tw_workspace_activity to service_role;
create policy tw_activity_consent_insert on public.tw_workspace_activity
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and activity_day = ((now() at time zone 'UTC')::date)
    and exists (
      select 1 from public.tw_account_preferences p
      where p.user_id = tw_workspace_activity.user_id and p.analytics_opt_in is true
    )
  );
commit;

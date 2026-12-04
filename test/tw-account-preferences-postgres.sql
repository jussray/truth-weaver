-- Disposable test database only. Supabase roles and auth.uid() are local fixtures.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable set search_path = '' as
$$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
insert into auth.users values
 ('10000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000002');
\ir ../supabase/migrations/20261204070000_tw_account_preferences.sql

-- Unauthenticated callers cannot access preferences or analytics.
set role anon;
do $$ begin
  begin
    perform 1 from public.tw_account_preferences;
    raise exception 'anonymous preference read unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.tw_workspace_activity(user_id) values ('10000000-0000-4000-8000-000000000001');
    raise exception 'anonymous activity insert unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
insert into public.tw_account_preferences(user_id) values ('10000000-0000-4000-8000-000000000001');
do $$ begin
  if not exists(select 1 from public.tw_account_preferences where not newsletter_opt_in and not analytics_opt_in) then
    raise exception 'consent does not default off';
  end if;
  begin
    insert into public.tw_workspace_activity(user_id) values ('10000000-0000-4000-8000-000000000001');
    raise exception 'activity without consent unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.tw_account_preferences(user_id) values ('10000000-0000-4000-8000-000000000002');
    raise exception 'cross-account preferences unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;
update public.tw_account_preferences set analytics_opt_in=true;
insert into public.tw_workspace_activity(user_id) values ('10000000-0000-4000-8000-000000000001');
do $$ begin
  if exists(select 1 from public.tw_account_preferences where newsletter_opt_in) then
    raise exception 'analytics opt-in implicitly enabled newsletter';
  end if;
  begin
    insert into public.tw_workspace_activity(user_id) values ('10000000-0000-4000-8000-000000000001');
    raise exception 'duplicate daily activity unexpectedly allowed';
  exception when unique_violation then null; end;
  begin
    insert into public.tw_workspace_activity(user_id,activity_day) values ('10000000-0000-4000-8000-000000000001',current_date-1);
    raise exception 'client-chosen activity day unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.tw_workspace_activity;
    raise exception 'raw activity read unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$ begin
  if exists(select 1 from public.tw_account_preferences) then
    raise exception 'cross-account preferences leaked';
  end if;
  begin
    insert into public.tw_workspace_activity(user_id) values ('10000000-0000-4000-8000-000000000001');
    raise exception 'cross-account activity unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.tw_account_preferences(user_id,analytics_opt_in) values ('10000000-0000-4000-8000-000000000002',true);
update public.tw_account_preferences set analytics_opt_in=false,newsletter_opt_in=true;
do $$ begin
  begin
    insert into public.tw_workspace_activity(user_id) values ('10000000-0000-4000-8000-000000000002');
    raise exception 'revoked analytics consent unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set role service_role;
do $$ begin
  if (select count(*) from public.tw_workspace_activity) <> 1 then
    raise exception 'expected exactly one eligible daily activity';
  end if;
  if (select count(*) from public.tw_account_preferences where newsletter_opt_in) <> 1 then
    raise exception 'expected exactly one separate newsletter preference';
  end if;
end $$;
reset role;

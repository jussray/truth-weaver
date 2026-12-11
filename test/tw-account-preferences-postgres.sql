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

-- Run the actual inbox and counter migrations with two synthetic accounts.
create table public.issues (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable set search_path = '' as
$$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
grant execute on function auth.jwt() to anon, authenticated, service_role;
\ir ../supabase/migrations/20261123120000_tw_inquiries.sql
-- Mirror the exposed inbox table grants, while its real migration supplies owner RLS.
grant select, insert, update, delete on public.tw_inquiries to authenticated;
\ir ../supabase/migrations/20261211021740_tw_inquiry_activity_totals.sql

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
insert into public.tw_inquiries(id,user_id,client_name,summary) values
 ('20000000-0000-4000-8000-000000000001',auth.uid(),'Synthetic before opt-in','Fixture only');
do $$ begin
  if not exists(select 1 from public.tw_account_preferences where analytics_opt_in and not inquiry_analytics_opt_in) then
    raise exception 'daily analytics unexpectedly opted account into inbox measurement';
  end if;
  begin
    perform 1 from tw_inquiry_metrics.operation_totals;
    raise exception 'authenticated account has direct access to inbox aggregate';
  exception when insufficient_privilege then null; end;
end $$;
update public.tw_account_preferences set inquiry_analytics_opt_in=true;
insert into public.tw_inquiries(id,user_id,client_name,summary) values
 ('20000000-0000-4000-8000-000000000002',auth.uid(),'Synthetic after opt-in','Fixture only');

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
update public.tw_account_preferences set inquiry_analytics_opt_in=true;
update public.tw_inquiries set status='triaged' where id='20000000-0000-4000-8000-000000000002';
delete from public.tw_inquiries where id='20000000-0000-4000-8000-000000000002';

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
update public.tw_inquiries set status='triaged' where id='20000000-0000-4000-8000-000000000002';
update public.tw_inquiries set status='triaged' where id='20000000-0000-4000-8000-000000000002';
begin;
update public.tw_inquiries set status='dismissed' where id='20000000-0000-4000-8000-000000000002';
rollback;
delete from public.tw_inquiries where id='20000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claims','{"is_anonymous":true}',false);
insert into public.tw_inquiries(id,user_id,client_name,summary) values
 ('20000000-0000-4000-8000-000000000003',auth.uid(),'Synthetic anonymous','Fixture only');
select set_config('request.jwt.claims','{}',false);
update public.tw_account_preferences set inquiry_analytics_opt_in=false;
delete from public.tw_inquiries where id='20000000-0000-4000-8000-000000000001';
reset role;

-- Privileged maintenance without a session and FK cascades must not count.
select set_config('request.jwt.claim.sub','',false);
insert into public.tw_inquiries(id,user_id,client_name,summary) values
 ('20000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000002','Synthetic maintenance','Fixture only');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
delete from auth.users where id='10000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claim.sub','',false);

do $$ declare
  app_role text;
begin
  foreach app_role in array array['anon','authenticated'] loop
    if has_schema_privilege(app_role,'tw_inquiry_metrics','USAGE')
        or has_table_privilege(app_role,'tw_inquiry_metrics.operation_totals','SELECT,INSERT,UPDATE,DELETE')
        or has_function_privilege(app_role,'tw_inquiry_metrics.count_owned_operation()','EXECUTE') then
      raise exception 'client role has direct access to inbox aggregate';
    end if;
  end loop;
end $$;

set role service_role;
do $$ begin
  if (select jsonb_object_agg(operation,total) from tw_inquiry_metrics.operation_totals)
      is distinct from '{"created":1,"updated":1,"deleted":1}'::jsonb then
    raise exception 'expected only the three committed owner actions with active consent';
  end if;
  if has_table_privilege('service_role','tw_inquiry_metrics.operation_totals','INSERT,UPDATE,DELETE') then
    raise exception 'reporting role can mutate aggregate totals';
  end if;
end $$;
reset role;

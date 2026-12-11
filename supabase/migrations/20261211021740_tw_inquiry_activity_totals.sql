-- Internal aggregate only: no event rows, dates, inquiry contents, or identifiers.
begin;

alter table public.tw_account_preferences
  add column inquiry_analytics_opt_in boolean not null default false;

create schema tw_inquiry_metrics;
revoke all on schema tw_inquiry_metrics from public, anon, authenticated, service_role;
grant usage on schema tw_inquiry_metrics to service_role;

create table tw_inquiry_metrics.operation_totals (
  operation text primary key check (operation in ('created', 'updated', 'deleted')),
  total bigint not null default 0 check (total >= 0)
);
alter table tw_inquiry_metrics.operation_totals enable row level security;
revoke all on tw_inquiry_metrics.operation_totals from public, anon, authenticated, service_role;
grant select on tw_inquiry_metrics.operation_totals to service_role;

insert into tw_inquiry_metrics.operation_totals(operation)
  values ('created'), ('updated'), ('deleted');

create function tw_inquiry_metrics.count_owned_operation() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  category text;
  opted_in boolean;
begin
  -- No privileged maintenance, cascades, anonymous sessions, or cross-owner activity.
  if pg_catalog.pg_trigger_depth() <> 1 or actor is null
      or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    return null;
  end if;
  case tg_op
    when 'INSERT' then
      if new.user_id is distinct from actor then return null; end if;
      category := 'created';
    when 'UPDATE' then
      if old.user_id is distinct from actor or new.user_id is distinct from actor
          or (new.status is not distinct from old.status
              and new.converted_issue_id is not distinct from old.converted_issue_id) then
        return null;
      end if;
      category := 'updated';
    when 'DELETE' then
      if old.user_id is distinct from actor then return null; end if;
      category := 'deleted';
    else return null;
  end case;

  -- Serialize the check against an opt-out saved in a concurrent transaction.
  select p.inquiry_analytics_opt_in into opted_in
    from public.tw_account_preferences p where p.user_id = actor for share;
  if opted_in is not true then return null; end if;
  update tw_inquiry_metrics.operation_totals
    set total = total + 1 where operation = category;
  return null;
end;
$$;
revoke all on function tw_inquiry_metrics.count_owned_operation()
  from public, anon, authenticated, service_role;
create trigger tw_count_owned_inquiry_operation
  after insert or update of status, converted_issue_id or delete on public.tw_inquiries
  for each row execute function tw_inquiry_metrics.count_owned_operation();

commit;

-- REVIEW CANDIDATE ONLY: not a migration or applied database change.
-- Generate a tracked migration using the repository's approved Supabase
-- migration workflow, validate on a disposable database, then deploy normally.
-- One global search attempt per UTC day. No user identity or case text stored.
create table public.firecrawl_legal_daily_reservations (
  day date primary key
);
alter table public.firecrawl_legal_daily_reservations enable row level security;
revoke all on table public.firecrawl_legal_daily_reservations from public, anon, authenticated, service_role;
grant select, insert on table public.firecrawl_legal_daily_reservations to service_role;
-- No authenticated/anon policies. No update or delete granted.

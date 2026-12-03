grant select, insert, update, delete on public.tw_inquiries to authenticated;
grant all on public.tw_inquiries to service_role;

create index if not exists tw_inquiries_user_created_idx
  on public.tw_inquiries (user_id, created_at desc);
create index if not exists tw_inquiries_converted_issue_idx
  on public.tw_inquiries (converted_issue_id);

alter policy "Users can view their own inquiries"
  on public.tw_inquiries to authenticated
  using ((select auth.uid()) = user_id);

alter policy "Users can insert their own inquiries"
  on public.tw_inquiries to authenticated
  with check ((select auth.uid()) = user_id);

alter policy "Users can update their own inquiries"
  on public.tw_inquiries to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "Users can delete their own inquiries"
  on public.tw_inquiries to authenticated
  using ((select auth.uid()) = user_id);
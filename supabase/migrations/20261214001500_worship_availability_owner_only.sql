-- Keep team-wide availability private to the designated General Admin.
-- Members still read their own responses and date blocks.
-- This singleton is provisioned privately for each deployment; no owner ID lives in source control.
create table public.worship_availability_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references public.profiles(id) on delete cascade
);
alter table public.worship_availability_owner enable row level security;
revoke all on public.worship_availability_owner from public, anon, authenticated;
grant select on public.worship_availability_owner to authenticated;
create policy "worship availability reviewer can read own grant"
on public.worship_availability_owner for select to authenticated
using (user_id = (select auth.uid()) and (select public.is_admin()));

create or replace function public.can_review_worship_availability()
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select (select public.is_admin()) and exists (
    select 1 from public.worship_availability_owner
    where user_id = (select auth.uid())
  );
$$;
revoke all on function public.can_review_worship_availability() from public, anon;
grant execute on function public.can_review_worship_availability() to authenticated;

alter policy "worship unavailability read relevant"
on public.worship_member_unavailability
to authenticated using (
  (select public.can_review_worship_availability())
  or exists (
    select 1 from public.network_memberships nm
    where nm.id = worship_member_unavailability.membership_id
      and nm.user_id = (select auth.uid())
      and nm.status = 'active'::public.membership_status
  )
);

alter policy "worship response read relevant"
on public.worship_assignment_responses
to authenticated using (
  (select public.can_review_worship_availability())
  or exists (
    select 1 from public.worship_schedule_members wsm
    join public.network_memberships nm on nm.id = wsm.membership_id
    where wsm.id = worship_assignment_responses.assignment_id
      and nm.user_id = (select auth.uid())
      and nm.status = 'active'::public.membership_status
  )
);

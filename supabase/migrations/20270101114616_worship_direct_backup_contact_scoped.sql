create schema if not exists reviver_private;
revoke all on schema reviver_private from public, anon, authenticated;
grant usage on schema reviver_private to authenticated;

create function reviver_private.worship_direct_backup_contact(p_request_id uuid)
returns table(phone text, title text, starts_at timestamptz, role text)
language sql stable security definer set search_path = '' as $$
  select p.phone, s.title, s.starts_at, a.role
  from public.worship_substitution_requests r
  join public.worship_schedule_members a on a.id=r.assignment_id
  join public.network_memberships owner_m on owner_m.id=r.requested_by_membership_id and owner_m.id=a.membership_id
  join public.networks n on n.id=owner_m.network_id and n.slug='worship'
  join public.network_memberships backup_m on backup_m.id=r.proposed_membership_id and backup_m.network_id=owner_m.network_id
  join public.worship_member_profiles consent on consent.membership_id=backup_m.id
  join public.profiles p on p.id=backup_m.user_id
  join public.worship_schedules s on s.id=a.schedule_id
  where auth.uid() is not null and owner_m.user_id=auth.uid() and owner_m.status='active'
    and r.id=p_request_id and r.status='requested' and backup_m.status='active'
    and consent.communication_opt_in is true and consent.communication_preference='WhatsApp direto'
    and p.phone is not null and trim(p.phone)<>''
    and exists (
      select 1 from public.worship_substitution_offers o
      where o.request_id=r.id and o.proposed_membership_id=backup_m.id and o.status='pending'
    )
    and exists (
      select 1 from public.my_worship_substitution_candidates() c
      where c.assignment_id=a.id and c.membership_id=backup_m.id
    );
$$;

revoke all on function reviver_private.worship_direct_backup_contact(uuid) from public, anon, authenticated;
grant execute on function reviver_private.worship_direct_backup_contact(uuid) to authenticated;

create function public.my_worship_direct_backup_contact(p_request_id uuid)
returns table(phone text, title text, starts_at timestamptz, role text)
language sql stable security invoker set search_path = '' as $$
  select * from reviver_private.worship_direct_backup_contact(p_request_id);
$$;
revoke all on function public.my_worship_direct_backup_contact(uuid) from public, anon, authenticated;
grant execute on function public.my_worship_direct_backup_contact(uuid) to authenticated;
comment on function public.my_worship_direct_backup_contact(uuid) is 'Contact only for the authenticated requester for their own pending, eligible backup offer with explicit direct WhatsApp opt-in; no service key or general directory.';


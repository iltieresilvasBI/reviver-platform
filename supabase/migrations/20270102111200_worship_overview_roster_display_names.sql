create or replace function public.worship_published_schedule_overview()
returns table (id uuid,title text,starts_at timestamptz,call_time timestamptz,group_code text,location text,participants jsonb)
language sql stable security definer set search_path = ''
as $$
  select s.id,s.title,s.starts_at,s.call_time,s.group_code,s.location,
    coalesce((select jsonb_agg(jsonb_build_object('name',r.name,'role',r.role) order by r.role,r.name)
      from (
        select distinct coalesce(nullif(mp.full_name,''),nullif(p.display_name,''),'Integrante') as name,wsm.role
        from public.worship_schedule_members wsm
        join public.network_memberships nm on nm.id=wsm.membership_id
        join public.networks n on n.id=nm.network_id and n.slug='worship'
        left join public.profiles p on p.id=nm.user_id
        left join lateral (select m.full_name from public.ministry_people m where m.linked_user_id=nm.user_id order by m.active desc,m.created_at limit 1) mp on true
        where wsm.schedule_id=s.id
        union
        select distinct mp.full_name,pp.role
        from public.worship_schedule_pending_people pp
        join public.ministry_people mp on mp.id=pp.person_id
        where pp.schedule_id=s.id
      ) r), '[]'::jsonb) as participants
  from public.worship_schedules s
  where auth.uid() is not null
    and (public.is_admin(auth.uid()) or public.has_network_role(auth.uid(),'worship','member'::public.network_role))
    and s.publication_state='published'
    and s.status in ('planned','confirmed')
    and s.starts_at>=now()
  order by s.starts_at,s.id;
$$;
revoke all on function public.worship_published_schedule_overview() from public, anon;
grant execute on function public.worship_published_schedule_overview() to authenticated;
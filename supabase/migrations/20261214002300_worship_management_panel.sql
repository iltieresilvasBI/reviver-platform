-- Owner-only operations reuse the existing substitution inbox and attendance records.
create or replace function public.worship_management_candidates(p_assignment_id uuid)
returns table(membership_id uuid, display_name text, group_code text, source text, last_sang timestamptz)
language sql stable security invoker set search_path = ''
as $$
  with slot as (
    select a.id, a.membership_id, a.role, s.id as schedule_id, s.starts_at,
           coalesce(s.group_code,p.group_code) as group_code
    from public.worship_schedule_members a
    join public.worship_schedules s on s.id=a.schedule_id
    left join public.worship_member_profiles p on p.membership_id=a.membership_id
    where a.id=p_assignment_id and (select public.can_review_worship_availability())
      and s.publication_state='published' and s.status in ('planned','confirmed') and s.starts_at>now()
      and a.role in ('ministro','cantor_principal','backing_vocal')
      and (
        exists(select 1 from public.worship_assignment_responses rr where rr.assignment_id=a.id and rr.response_status='declined')
        or exists(select 1 from public.worship_member_unavailability u where u.membership_id=a.membership_id
          and (s.starts_at at time zone 'Europe/Lisbon')::date between u.starts_on and u.ends_on)
      )
  )
  select r.membership_id,r.display_name,r.group_code,
    case when r.group_code=s.group_code then 'same_group' else 'backup' end,
    h.last_sang
  from slot s
  join public.worship_backup_roster r on r.membership_id is not null and s.role=any(r.roles)
  left join lateral (
    select max(hs.starts_at) as last_sang
    from public.worship_schedule_members hm
    join public.worship_schedules hs on hs.id=hm.schedule_id
    where hm.membership_id=r.membership_id and hm.attendance_status='completed'
      and hm.role in ('ministro','cantor_principal','backing_vocal')
      and hs.publication_state='published' and hs.status<>'cancelled' and hs.starts_at<=now()
  ) h on true
  where r.membership_id<>s.membership_id
    and (r.group_code=s.group_code or exists(
      select 1 from public.worship_roster_backups b where b.primary_membership_id=s.membership_id
        and b.backup_membership_id=r.membership_id and b.role=s.role and b.eligible
    ))
    and not exists(select 1 from public.worship_member_unavailability u where u.membership_id=r.membership_id
      and (s.starts_at at time zone 'Europe/Lisbon')::date between u.starts_on and u.ends_on)
    and not exists(select 1 from public.worship_schedule_members x where x.schedule_id=s.schedule_id and x.membership_id=r.membership_id)
    and not exists(select 1 from public.worship_substitution_requests q
      join public.worship_schedule_members qa on qa.id=q.assignment_id
      where qa.schedule_id=s.schedule_id and q.status in ('requested','accepted') and q.proposed_membership_id=r.membership_id)
  order by (r.group_code=s.group_code) desc nulls last,
    coalesce(h.last_sang<=now()-interval '28 days',false) desc,
    h.last_sang asc nulls last,r.display_name,r.membership_id;
$$;

create or replace function public.invite_worship_management_backup(p_assignment_id uuid,p_backup_id uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare a public.worship_schedule_members%rowtype; request_id uuid; actor uuid;
begin
  if not public.can_review_worship_availability() then raise exception 'Acesso reservado ao Adm Geral.'; end if;
  select * into a from public.worship_schedule_members where id=p_assignment_id for update;
  if not found then raise exception 'Esta posição não está disponível.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('worship-admin-invite:'||a.schedule_id::text,0));
  perform 1 from public.worship_schedules where id=a.schedule_id and publication_state='published'
    and status in ('planned','confirmed') and starts_at>now() for no key update;
  if not found then raise exception 'Escolhe um culto futuro publicado.'; end if;
  if exists(select 1 from public.worship_substitution_requests r where r.assignment_id=a.id and r.status in ('requested','accepted')) then
    raise exception 'Esta posição já tem um convite em aberto.';
  end if;
  if not exists(select 1 from public.worship_management_candidates(a.id) c where c.membership_id=p_backup_id) then
    raise exception 'Este substituto já não está disponível para a função. Atualiza o painel.';
  end if;
  select m.id into actor from public.network_memberships m join public.networks n on n.id=m.network_id
  where m.user_id=auth.uid() and m.status='active' and n.slug='worship' limit 1;
  insert into public.worship_substitution_requests(assignment_id,requested_by_membership_id,proposed_membership_id,status)
    values(a.id,a.membership_id,p_backup_id,'requested') returning id into request_id;
  insert into public.worship_substitution_offers(request_id,proposed_membership_id,priority)
    values(request_id,p_backup_id,1);
  insert into public.worship_substitution_events(request_id,event_type,actor_membership_id,from_membership_id,to_membership_id,details)
    values(request_id,'requested_by_admin',actor,a.membership_id,p_backup_id,jsonb_build_object('role',a.role,'offers',1));
  return request_id;
end;
$$;

create or replace function public.record_worship_management_presence(p_schedule_id uuid,p_assignment_id uuid,p_present boolean)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not public.can_review_worship_availability() then raise exception 'Acesso reservado ao Adm Geral.'; end if;
  if p_present is null then raise exception 'Escolhe se a pessoa cantou.'; end if;
  perform 1 from public.worship_schedules where id=p_schedule_id and publication_state='published'
    and starts_at<=now() and status<>'cancelled' for no key update;
  if not found then raise exception 'Só podes registar presença depois do início de um culto publicado.'; end if;
  update public.worship_schedule_members set attendance_status=case when p_present then 'completed' else 'assigned' end
  where id=p_assignment_id and schedule_id=p_schedule_id and role in ('ministro','cantor_principal','backing_vocal');
  if not found then raise exception 'Esta voz não pertence ao culto.'; end if;
end;
$$;

revoke all on function public.worship_management_candidates(uuid),public.invite_worship_management_backup(uuid,uuid),public.record_worship_management_presence(uuid,uuid,boolean) from public,anon;
grant execute on function public.worship_management_candidates(uuid),public.invite_worship_management_backup(uuid,uuid),public.record_worship_management_presence(uuid,uuid,boolean) to authenticated;

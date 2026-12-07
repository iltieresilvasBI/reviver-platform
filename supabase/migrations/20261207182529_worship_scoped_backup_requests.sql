create table public.worship_planned_backups (
  primary_person_id uuid references public.ministry_people(id) on delete cascade,
  primary_membership_id uuid references public.network_memberships(id) on delete cascade,
  backup_person_id uuid references public.ministry_people(id) on delete cascade,
  backup_membership_id uuid references public.network_memberships(id) on delete cascade,
  primary_key text generated always as (coalesce('person:'||primary_person_id::text,primary_membership_id::text)) stored,
  backup_key text generated always as (coalesce('person:'||backup_person_id::text,backup_membership_id::text)) stored,
  role text not null,
  priority integer not null check (priority between 1 and 5),
  check (num_nonnulls(primary_person_id,primary_membership_id)=1),
  check (num_nonnulls(backup_person_id,backup_membership_id)=1),
  check (primary_key<>backup_key),
  primary key (primary_key,role,backup_key),
  unique (primary_key,role,priority)
);
create index worship_planned_backups_primary_person_idx on public.worship_planned_backups(primary_person_id);
create index worship_planned_backups_primary_member_idx on public.worship_planned_backups(primary_membership_id);
create index worship_planned_backups_backup_person_idx on public.worship_planned_backups(backup_person_id);
create index worship_planned_backups_backup_member_idx on public.worship_planned_backups(backup_membership_id);

alter table public.worship_planned_backups enable row level security;
revoke all on public.worship_planned_backups from anon, authenticated;
grant select,insert,update,delete on public.worship_planned_backups to authenticated;
create policy "worship leaders manage planned backups" on public.worship_planned_backups for all to authenticated
using ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')))
with check ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')));

create view public.worship_backup_roster with (security_invoker=true) as
select coalesce('person:'||person.id::text,m.id::text) as identity, person.id as person_id, m.id as membership_id,
       coalesce(person.full_name,p.display_name,'Integrante') as display_name, wp.group_code, wp.roles
from public.network_memberships m
join public.networks n on n.id=m.network_id and n.slug='worship' and n.active
join public.worship_member_profiles wp on wp.membership_id=m.id and wp.active
left join public.profiles p on p.id=m.user_id
left join lateral (
  select mp.id,mp.full_name from public.ministry_people mp
  join public.ministry_person_assignments ma on ma.person_id=mp.id and ma.network_id=n.id and ma.active
  where mp.linked_user_id=m.user_id and mp.active
  order by mp.id limit 1
) person on true
where m.status='active' and (
  current_user<>'authenticated' or (select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader'))
)
union all
select 'person:'||p.id::text,p.id,null::uuid,p.full_name,a.group_code,a.roles
from public.ministry_people p
join public.ministry_person_assignments a on a.person_id=p.id and a.active
join public.networks n on n.id=a.network_id and n.slug='worship' and n.active
where p.active and p.linked_user_id is null and (
  current_user<>'authenticated' or (select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader'))
);

create view public.worship_roster_backups with (security_invoker=true) as
with configured as (
  select primary_key,backup_key,role,priority,0 as source
  from public.worship_planned_backups
  union all
  select p.identity,b.identity,legacy.role,legacy.priority,1 as source
  from public.worship_member_backup_pool legacy
  join public.worship_backup_roster p on p.membership_id=legacy.primary_membership_id
  join public.worship_backup_roster b on b.membership_id=legacy.backup_membership_id
  where legacy.active and not exists (
    select 1 from public.worship_planned_backups planned
    where planned.primary_key=p.identity and planned.role=legacy.role
      and (planned.priority=legacy.priority or planned.backup_key=b.identity)
  )
)
select distinct on (c.primary_key,c.role,c.backup_key)
       c.primary_key,c.backup_key,c.role,c.priority,p.membership_id as primary_membership_id,
       b.membership_id as backup_membership_id,b.display_name as backup_name,b.group_code as backup_group,
       coalesce(p.group_code<>b.group_code and c.role=any(p.roles) and c.role=any(b.roles),false) as eligible
from configured c
join public.worship_backup_roster p on p.identity=c.primary_key
join public.worship_backup_roster b on b.identity=c.backup_key
order by c.primary_key,c.role,c.backup_key,c.source;

revoke all on public.worship_backup_roster,public.worship_roster_backups from public,anon,authenticated;
grant select on public.worship_backup_roster,public.worship_roster_backups to authenticated;

alter policy "backup pool members read" on public.worship_member_backup_pool
using (primary_membership_id in (
  select m.id from public.network_memberships m where m.user_id=(select auth.uid()) and m.status='active'
));

create function public.save_worship_backup(
  p_primary_key text,p_backup_key text,p_role text,p_priority integer,p_remove boolean default false
) returns void language plpgsql set search_path=public,pg_temp as $$
declare
  main_member public.worship_backup_roster%rowtype;
  reserve public.worship_backup_roster%rowtype;
begin
  if auth.uid() is null or not (
    public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')
  ) then raise exception 'Acesso reservado à liderança.'; end if;
  select * into main_member from public.worship_backup_roster where identity=p_primary_key;
  select * into reserve from public.worship_backup_roster where identity=p_backup_key;
  if main_member.identity is null or reserve.identity is null or p_primary_key=p_backup_key then
    raise exception 'Escolhe dois integrantes ativos diferentes.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('worship-backup:'||p_primary_key||':'||p_role,0));

  if p_remove then
    delete from public.worship_planned_backups where primary_key=p_primary_key and backup_key=p_backup_key and role=p_role;
  else
    if main_member.group_code is null or reserve.group_code is null or main_member.group_code=reserve.group_code
      or not (p_role=any(main_member.roles) and p_role=any(reserve.roles)) then
      raise exception 'O backup precisa exercer a mesma função num grupo diferente.';
    end if;
    if p_priority is null or p_priority not between 1 and 5 then raise exception 'Prioridade inválida.'; end if;
    if exists (
      select 1 from public.worship_roster_backups r
      where r.primary_key=p_primary_key and r.role=p_role and r.priority=p_priority and r.backup_key<>p_backup_key
    ) then raise exception 'Essa prioridade já está atribuída a outro backup desta função.'; end if;
    insert into public.worship_planned_backups(primary_person_id,primary_membership_id,backup_person_id,backup_membership_id,role,priority)
    values(main_member.person_id,case when main_member.person_id is null then main_member.membership_id end,
           reserve.person_id,case when reserve.person_id is null then reserve.membership_id end,p_role,p_priority)
    on conflict (primary_key,role,backup_key) do update set priority=excluded.priority;
  end if;

  delete from public.worship_member_backup_pool
  where primary_membership_id=main_member.membership_id and backup_membership_id=reserve.membership_id and role=p_role;
end;
$$;

create function public.my_worship_backups()
returns table(role text, priority integer, backup_name text, backup_group text, ready boolean)
language sql stable security definer set search_path=public,pg_temp as $$
  select b.role,b.priority,b.backup_name,b.backup_group,b.backup_membership_id is not null
  from public.worship_roster_backups b
  join public.network_memberships m on m.id=b.primary_membership_id
  where m.user_id=auth.uid() and m.status='active' and b.eligible
  order by b.role,b.priority,b.backup_name;
$$;

create function public.my_worship_substitution_candidates()
returns table(assignment_id uuid, membership_id uuid, backup_name text, backup_group text, priority integer)
language sql stable security definer set search_path=public,pg_temp as $$
  select a.id,b.backup_membership_id,b.backup_name,b.backup_group,b.priority
  from public.worship_schedule_members a
  join public.worship_schedules s on s.id=a.schedule_id
  join public.network_memberships m on m.id=a.membership_id
  join public.worship_roster_backups b on b.primary_membership_id=a.membership_id and b.role=a.role and b.eligible
  where m.user_id=auth.uid() and m.status='active' and b.backup_membership_id is not null
    and s.publication_state='published' and s.status in ('planned','confirmed') and s.starts_at>now()
    and not exists (
      select 1 from public.worship_member_unavailability u
      where u.membership_id=b.backup_membership_id
        and (s.starts_at at time zone 'Europe/Lisbon')::date between u.starts_on and u.ends_on
    )
    and not exists (
      select 1 from public.worship_schedule_members other
      where other.schedule_id=s.id and other.membership_id=b.backup_membership_id
    )
  order by a.id,b.priority,b.backup_name;
$$;

create function public.create_worship_backup_request(p_assignment_id uuid,p_backup_membership_id uuid,p_note text)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare
  assignment public.worship_schedule_members%rowtype;
  backup_priority integer;
  request_id uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sessão para pedir uma troca.'; end if;
  select a.* into assignment from public.worship_schedule_members a
  join public.network_memberships m on m.id=a.membership_id
  where a.id=p_assignment_id and m.user_id=auth.uid() and m.status='active'
  for update of a;
  if not found then raise exception 'Só podes pedir substituição para a tua própria escala.'; end if;
  if exists (
    select 1 from public.worship_substitution_requests r
    where r.assignment_id=p_assignment_id and r.status in ('requested','accepted')
  ) then raise exception 'Já existe um pedido de substituição aberto nesta posição.'; end if;

  select b.priority into backup_priority from public.my_worship_substitution_candidates() b
  where b.assignment_id=p_assignment_id and b.membership_id=p_backup_membership_id;
  if not found then raise exception 'Seleciona um dos teus backups disponíveis para esta função.'; end if;

  insert into public.worship_substitution_requests(assignment_id,requested_by_membership_id,proposed_membership_id,requester_note,status)
  values(assignment.id,assignment.membership_id,p_backup_membership_id,nullif(left(trim(p_note),500),''),'requested')
  returning id into request_id;
  insert into public.worship_substitution_offers(request_id,proposed_membership_id,priority)
  values(request_id,p_backup_membership_id,backup_priority);
  insert into public.worship_substitution_events(request_id,event_type,actor_membership_id,from_membership_id,to_membership_id,details)
  values(request_id,'requested_auto',assignment.membership_id,assignment.membership_id,p_backup_membership_id,jsonb_build_object('role',assignment.role,'offers',1));
  return request_id;
end;
$$;

create function public.decline_worship_backup_offer(p_offer_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare
  offer public.worship_substitution_offers%rowtype;
begin
  select o.* into offer from public.worship_substitution_offers o
  join public.network_memberships m on m.id=o.proposed_membership_id
  where o.id=p_offer_id and o.status='pending' and m.status='active' and m.user_id=auth.uid()
  for update of o;
  if not found then raise exception 'Este pedido já foi respondido ou não pertence à tua conta.'; end if;
  perform 1 from public.worship_substitution_requests r where r.id=offer.request_id and r.status='requested' for update;
  if not found then raise exception 'Este pedido já foi respondido.'; end if;
  update public.worship_substitution_offers set status='declined',responded_at=now() where id=offer.id;
  insert into public.worship_substitution_events(request_id,event_type,actor_membership_id,to_membership_id)
  values(offer.request_id,'backup_declined',offer.proposed_membership_id,offer.proposed_membership_id);
end;
$$;

create function public.close_worship_request_after_decline() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if not exists (
    select 1 from public.worship_substitution_offers o where o.request_id=new.request_id and o.status='pending'
  ) then
    update public.worship_substitution_requests set status='rejected',decided_at=now()
    where id=new.request_id and status='requested';
  end if;
  return new;
end;
$$;
revoke all on function public.close_worship_request_after_decline() from public,anon,authenticated;
create trigger close_worship_request_after_decline
after update of status on public.worship_substitution_offers
for each row when (old.status='pending' and new.status='declined')
execute function public.close_worship_request_after_decline();

alter policy "substitution offers system insert" on public.worship_substitution_offers
with check ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')));
alter policy "substitution offers proposed update" on public.worship_substitution_offers
using ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')))
with check ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')));
alter policy "worship substitutions requester insert" on public.worship_substitution_requests
with check ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')));
alter policy "worship substitutions participants update" on public.worship_substitution_requests
using ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')))
with check ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')));

revoke all on function public.save_worship_backup(text,text,text,integer,boolean),public.my_worship_backups(),
  public.my_worship_substitution_candidates(),public.create_worship_backup_request(uuid,uuid,text),
  public.decline_worship_backup_offer(uuid) from public,anon;
grant execute on function public.save_worship_backup(text,text,text,integer,boolean),public.my_worship_backups(),
  public.my_worship_substitution_candidates(),public.create_worship_backup_request(uuid,uuid,text),
  public.decline_worship_backup_offer(uuid) to authenticated;

create function public.save_worship_directory_roles(p_person_id uuid,p_group text,p_roles text[])
returns void language plpgsql set search_path=public,pg_temp as $$
declare
  person_assignment uuid;
  allowed_roles text[] := array['cantor_principal','backing_vocal','violao','guitarra','baixo','bateria','teclado','tecnico_som','iluminacao'];
begin
  if auth.uid() is null or not (
    public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')
  ) then raise exception 'Acesso reservado à liderança.'; end if;
  if (p_group is not null and p_group not in ('A','B','C','D')) or not (p_roles<@allowed_roles) then
    raise exception 'Grupo ou função inválidos.';
  end if;
  select a.id into person_assignment from public.ministry_people p
  join public.ministry_person_assignments a on a.person_id=p.id and a.active
  join public.networks n on n.id=a.network_id and n.slug='worship' and n.active
  where p.id=p_person_id and p.active and p.linked_user_id is null
  for update of p;
  if not found then raise exception 'O registo já mudou. Revê a lista de integrantes.'; end if;
  update public.ministry_person_assignments a
  set group_code=p_group,
      roles=array(select distinct r from unnest(a.roles||p_roles) as current(r)
        where r=any(p_roles) or not (r=any(allowed_roles))),
      instruments=array(select distinct r from unnest(p_roles) as selected(r)
        where r in ('violao','guitarra','baixo','bateria','teclado')),
      updated_at=now()
  where a.id=person_assignment;
end;
$$;
revoke all on function public.save_worship_directory_roles(uuid,text,text[]) from public,anon;
grant execute on function public.save_worship_directory_roles(uuid,text,text[]) to authenticated;

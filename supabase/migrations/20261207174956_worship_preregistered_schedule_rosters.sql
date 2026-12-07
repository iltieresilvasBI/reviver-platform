create table public.worship_schedule_pending_people (
  schedule_id uuid not null references public.worship_schedules(id) on delete cascade,
  person_id uuid not null references public.ministry_people(id) on delete cascade,
  role text not null,
  created_at timestamptz not null default now(),
  primary key (schedule_id, person_id, role)
);

create index worship_schedule_pending_people_person_idx
  on public.worship_schedule_pending_people(person_id);

create table public.worship_instrument_group_people (
  group_id uuid not null references public.worship_instrument_groups(id) on delete cascade,
  person_id uuid not null references public.ministry_people(id) on delete cascade,
  instrument text not null check (instrument in ('violao','guitarra','baixo','bateria','teclado')),
  primary key (group_id, person_id, instrument)
);

create index worship_instrument_group_people_person_idx
  on public.worship_instrument_group_people(person_id);

alter table public.worship_schedule_pending_people enable row level security;
alter table public.worship_instrument_group_people enable row level security;

revoke all on public.worship_schedule_pending_people, public.worship_instrument_group_people from anon, authenticated;
grant select, insert, delete on public.worship_schedule_pending_people, public.worship_instrument_group_people to authenticated;

create policy "worship leaders manage pre-registered participants" on public.worship_schedule_pending_people
for all to authenticated
using ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')))
with check ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')));

create policy "worship leaders manage pre-registered instrument groups" on public.worship_instrument_group_people
for all to authenticated
using ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')))
with check ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')));

create function public.link_worship_directory_assignments() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  member_id uuid;
begin
  if old.linked_user_id is not null or new.linked_user_id is null then
    return new;
  end if;

  select m.id into member_id
  from public.network_memberships m
  join public.networks n on n.id=m.network_id
  where m.user_id=new.linked_user_id and m.status='active' and n.slug='worship' and n.active;

  if member_id is null then
    return new;
  end if;

  insert into public.worship_schedule_members(schedule_id,membership_id,role)
  select p.schedule_id,member_id,p.role
  from public.worship_schedule_pending_people p
  join public.worship_schedules s on s.id=p.schedule_id
  where p.person_id=new.id and s.status in ('planned','confirmed') and s.starts_at>now()
  on conflict (schedule_id,membership_id,role) do nothing;

  delete from public.worship_schedule_pending_people p
  using public.worship_schedules s
  where p.person_id=new.id and s.id=p.schedule_id and s.status in ('planned','confirmed') and s.starts_at>now();

  insert into public.worship_instrument_group_members(group_id,membership_id,instrument)
  select g.group_id,member_id,g.instrument
  from public.worship_instrument_group_people g
  where g.person_id=new.id
  on conflict (group_id,membership_id,instrument) do nothing;

  delete from public.worship_instrument_group_people where person_id=new.id;
  return new;
end;
$$;

revoke all on function public.link_worship_directory_assignments() from public, anon, authenticated;

create trigger link_worship_directory_assignments
after update of linked_user_id on public.ministry_people
for each row
when (old.linked_user_id is null and new.linked_user_id is not null)
execute function public.link_worship_directory_assignments();

create function public.plan_worship_schedule_groups(
  p_schedule_id uuid,
  p_include_vocals boolean default true,
  p_instrument_group_id uuid default null
) returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  service public.worship_schedules%rowtype;
  worship_network uuid;
  scheduled_count integer;
  pending_count integer;
begin
  if auth.uid() is null or not (
    public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')
  ) then
    raise exception 'Acesso de liderança necessário.';
  end if;

  select * into service from public.worship_schedules
  where id=p_schedule_id for no key update;
  if not found or service.status not in ('planned','confirmed') then
    raise exception 'Esta escala não está disponível para alteração.';
  end if;
  if p_include_vocals and service.group_code is null then
    raise exception 'Define o grupo vocal da escala.';
  end if;
  if p_instrument_group_id is not null and not exists (
    select 1 from public.worship_instrument_groups g
    where g.id=p_instrument_group_id and g.active
  ) then
    raise exception 'O grupo instrumental já não está disponível.';
  end if;

  select n.id into strict worship_network from public.networks n where n.slug='worship' and n.active;

  -- Hold each directory record until the inserts finish, so linking an account
  -- concurrently cannot leave a planned assignment stranded in the directory.
  perform p.id
  from public.ministry_people p
  join public.ministry_person_assignments a on a.person_id=p.id
  where a.network_id=worship_network and a.active and p.active and p.linked_user_id is null
    and ((p_include_vocals and a.group_code=service.group_code) or exists (
      select 1 from public.worship_instrument_group_people g
      where g.group_id=p_instrument_group_id and g.person_id=p.id
    ))
  order by p.id
  for update of p;

  with candidates as (
    select wp.membership_id,
      case when 'cantor_principal'=any(wp.roles) then 'cantor_principal' else 'backing_vocal' end as role
    from public.worship_member_profiles wp
    where p_include_vocals and wp.group_code=service.group_code and wp.active
      and wp.roles && array['cantor_principal','backing_vocal']
    union
    select g.membership_id,g.instrument
    from public.worship_instrument_group_members g
    join public.worship_member_profiles wp on wp.membership_id=g.membership_id
    where g.group_id=p_instrument_group_id and wp.active and g.instrument=any(wp.roles)
  )
  insert into public.worship_schedule_members(schedule_id,membership_id,role)
  select service.id,c.membership_id,c.role
  from candidates c
  join public.network_memberships m on m.id=c.membership_id
  where m.network_id=worship_network and m.status='active'
    and not exists (
      select 1 from public.worship_member_unavailability u
      where u.membership_id=m.id
        and (service.starts_at at time zone 'Europe/Lisbon')::date between u.starts_on and u.ends_on
    )
    and not exists (
      select 1 from public.worship_schedule_members sm
      where sm.schedule_id=service.id and sm.membership_id=m.id
        and (sm.role=c.role or (sm.role in ('cantor_principal','backing_vocal') and c.role in ('cantor_principal','backing_vocal')))
    )
  on conflict (schedule_id,membership_id,role) do nothing;
  get diagnostics scheduled_count=row_count;

  with candidates as (
    select a.person_id,
      case when 'cantor_principal'=any(a.roles) then 'cantor_principal' else 'backing_vocal' end as role
    from public.ministry_person_assignments a
    where p_include_vocals and a.network_id=worship_network and a.active and a.group_code=service.group_code
      and a.roles && array['cantor_principal','backing_vocal']
    union
    select g.person_id,g.instrument
    from public.worship_instrument_group_people g
    join public.ministry_person_assignments a on a.person_id=g.person_id
      and a.network_id=worship_network and a.active
    where g.group_id=p_instrument_group_id and g.instrument=any(a.instruments)
  )
  insert into public.worship_schedule_pending_people(schedule_id,person_id,role)
  select service.id,c.person_id,c.role
  from candidates c
  join public.ministry_people p on p.id=c.person_id and p.active and p.linked_user_id is null
  where not exists (
    select 1 from public.worship_schedule_pending_people sp
    where sp.schedule_id=service.id and sp.person_id=c.person_id
      and (sp.role=c.role or (sp.role in ('cantor_principal','backing_vocal') and c.role in ('cantor_principal','backing_vocal')))
  )
  on conflict do nothing;
  get diagnostics pending_count=row_count;

  if p_instrument_group_id is not null then
    update public.worship_schedules set instrumental_group_id=p_instrument_group_id
    where id=service.id and instrumental_group_id is distinct from p_instrument_group_id;
  end if;

  return scheduled_count+pending_count;
end;
$$;

revoke all on function public.plan_worship_schedule_groups(uuid,boolean,uuid) from public, anon;
grant execute on function public.plan_worship_schedule_groups(uuid,boolean,uuid) to authenticated;

create function public.add_worship_pending_participant(p_schedule_id uuid, p_person_id uuid, p_role text)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
declare
  eligible_roles text[];
  chosen_role text := p_role;
begin
  if auth.uid() is null or not (
    public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')
  ) then
    raise exception 'Acesso de liderança necessário.';
  end if;
  perform 1 from public.worship_schedules where id=p_schedule_id and status in ('planned','confirmed') for no key update;
  if not found then raise exception 'Esta escala não está disponível para alteração.'; end if;

  select a.roles into eligible_roles
  from public.ministry_people p
  join public.ministry_person_assignments a on a.person_id=p.id
  join public.networks n on n.id=a.network_id
  where p.id=p_person_id and p.active and p.linked_user_id is null and a.active and n.slug='worship' and n.active
  for update of p;
  if not found then
    raise exception 'O registo já mudou. Revê os participantes elegíveis.';
  end if;
  if chosen_role is null then
    select role into chosen_role
    from unnest(eligible_roles) as available(role)
    where role<>'gestor_louvor'
    limit 1;
  end if;
  if chosen_role is null or chosen_role not in (
    'cantor_principal','backing_vocal','violao','guitarra','baixo','bateria','teclado','tecnico_som','iluminacao'
  ) then
    raise exception 'Escolhe uma função válida para a escala.';
  end if;
  insert into public.worship_schedule_pending_people(schedule_id,person_id,role)
  values(p_schedule_id,p_person_id,chosen_role)
  on conflict do nothing;
  return found;
end;
$$;

create function public.add_worship_pending_instrumentalist(p_group_id uuid, p_person_id uuid, p_instrument text)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not (
    public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')
  ) then
    raise exception 'Acesso de liderança necessário.';
  end if;
  perform 1 from public.ministry_people p
  join public.ministry_person_assignments a on a.person_id=p.id
  join public.networks n on n.id=a.network_id
  where p.id=p_person_id and p.active and p.linked_user_id is null and a.active and n.slug='worship' and n.active
    and p_instrument=any(a.instruments)
  for update of p;
  if not found then
    raise exception 'Seleciona um integrante ativo com esse instrumento configurado.';
  end if;
  perform 1 from public.worship_instrument_groups where id=p_group_id and active;
  if not found then raise exception 'O grupo instrumental já não está disponível.'; end if;
  insert into public.worship_instrument_group_people(group_id,person_id,instrument)
  values(p_group_id,p_person_id,p_instrument)
  on conflict do nothing;
end;
$$;

revoke all on function public.add_worship_pending_participant(uuid,uuid,text),
  public.add_worship_pending_instrumentalist(uuid,uuid,text) from public, anon;
grant execute on function public.add_worship_pending_participant(uuid,uuid,text),
  public.add_worship_pending_instrumentalist(uuid,uuid,text) to authenticated;

-- Account enrollment now transfers the assignments already saved by the leader.
-- The former test-schedule rule could silently add anyone in the group at sign-in.
CREATE OR REPLACE FUNCTION public.activate_preregistered_worship_person(p_person_id uuid)
 RETURNS network_memberships
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 v_person public.ministry_people%ROWTYPE;
 v_assignment public.ministry_person_assignments%ROWTYPE;
 v_user uuid;
 v_membership public.network_memberships;
 v_role public.network_role;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO v_person FROM public.ministry_people WHERE id=p_person_id AND active=true FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'person not found'; END IF;
 IF v_person.linked_user_id IS NOT NULL THEN RAISE EXCEPTION 'person already linked'; END IF;
 SELECT a.* INTO v_assignment FROM public.ministry_person_assignments a JOIN public.networks n ON n.id=a.network_id
 WHERE a.person_id=p_person_id AND n.slug='worship' AND a.active=true;
 IF NOT FOUND THEN RAISE EXCEPTION 'not preregistered for worship'; END IF;
 SELECT id INTO v_user FROM auth.users WHERE lower(email)=lower(v_person.email_normalized) AND email_confirmed_at IS NOT NULL LIMIT 1;
 IF v_user IS NULL THEN RAISE EXCEPTION 'account not found or unconfirmed'; END IF;
 v_role:=CASE WHEN 'gestor_louvor'=ANY(v_assignment.roles) THEN 'leader'::public.network_role ELSE 'member'::public.network_role END;
 SELECT * INTO v_membership FROM public.create_worship_member_by_email(v_person.email_normalized,v_role);
 IF v_membership.user_id<>v_user THEN RAISE EXCEPTION 'account mismatch'; END IF;
 UPDATE public.ministry_people SET linked_user_id=v_user,updated_at=now() WHERE id=p_person_id;
 UPDATE public.worship_member_profiles
 SET group_code=v_assignment.group_code,roles=array_remove(v_assignment.roles,'gestor_louvor'),updated_at=now()
 WHERE membership_id=v_membership.id;
 UPDATE public.profiles
 SET display_name=COALESCE(NULLIF(display_name,''),v_person.full_name),
     phone=COALESCE(NULLIF(phone,''),CASE WHEN v_person.phone_normalized IS NOT NULL THEN '+'||v_person.phone_normalized END),
     updated_at=now()
 WHERE id=v_user;
 UPDATE public.ministry_person_assignments
 SET admin_notes=concat_ws(E'\n',nullif(admin_notes,''),CASE WHEN v_role='leader'
  THEN 'Gestor do Louvor com acesso ativado; também é integrante. Sem acesso de Administrador Geral.'
  ELSE 'Integrante do Louvor com acesso ativado.'
 END),updated_at=now()
 WHERE id=v_assignment.id;
 RETURN v_membership;
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_preregistered_worship()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
 v_uid uuid := auth.uid();
 v_email text;
 v_person public.ministry_people%ROWTYPE;
 v_assignment public.ministry_person_assignments%ROWTYPE;
 v_network uuid;
 v_member_id uuid;
 v_role public.network_role;
BEGIN
 IF v_uid IS NULL THEN RETURN false; END IF;
 SELECT lower(email) INTO v_email FROM auth.users
 WHERE id=v_uid AND email_confirmed_at IS NOT NULL;
 IF v_email IS NULL THEN RETURN false; END IF;
 SELECT p.* INTO v_person
 FROM public.ministry_people p
 WHERE p.active=true AND p.linked_user_id IS NULL AND lower(p.email_normalized)=v_email
 ORDER BY p.created_at DESC LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT a.* INTO v_assignment
 FROM public.ministry_person_assignments a
 JOIN public.networks n ON n.id=a.network_id
 WHERE a.person_id=v_person.id AND n.slug='worship' AND n.active=true AND a.active=true;
 IF NOT FOUND THEN RETURN false; END IF;
 v_network:=v_assignment.network_id;
 v_role:=CASE WHEN 'gestor_louvor'=ANY(v_assignment.roles) THEN 'leader'::public.network_role ELSE 'member'::public.network_role END;
 INSERT INTO public.network_memberships
  (user_id,network_id,role,status,approved_at,approved_by,revoked_at,updated_at)
 VALUES (v_uid,v_network,v_role,'active',now(),v_person.created_by,NULL,now())
 ON CONFLICT(user_id,network_id) DO UPDATE SET
  role=CASE WHEN public.network_memberships.role='leader' THEN 'leader'::public.network_role ELSE EXCLUDED.role END,
  status='active'::public.membership_status,
  approved_at=COALESCE(public.network_memberships.approved_at,now()),
  approved_by=EXCLUDED.approved_by,revoked_at=NULL,updated_at=now()
 RETURNING id INTO v_member_id;
 INSERT INTO public.worship_member_profiles(membership_id,group_code,roles,active,updated_at)
 VALUES(v_member_id,v_assignment.group_code,array_remove(v_assignment.roles,'gestor_louvor'),true,now())
 ON CONFLICT(membership_id) DO UPDATE SET
 group_code=EXCLUDED.group_code,roles=EXCLUDED.roles,active=true,updated_at=now();
 UPDATE public.profiles
 SET display_name=COALESCE(NULLIF(display_name,''),v_person.full_name),
     phone=COALESCE(NULLIF(phone,''),CASE WHEN v_person.phone_normalized IS NOT NULL THEN '+'||v_person.phone_normalized END),
     updated_at=now()
 WHERE id=v_uid;
 UPDATE public.ministry_people SET linked_user_id=v_uid,updated_at=now() WHERE id=v_person.id;
 RETURN true;
END;
$function$;

revoke all on function public.activate_preregistered_worship_person(uuid),
  public.join_preregistered_worship() from public, anon;
grant execute on function public.activate_preregistered_worship_person(uuid),
  public.join_preregistered_worship() to authenticated;

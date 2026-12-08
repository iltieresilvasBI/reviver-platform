create function public.set_worship_vocal_group_assignment(
  p_identity text,p_expected_group text,p_new_group text
) returns void language plpgsql set search_path=public,pg_temp as $$
declare
  person public.worship_backup_roster%rowtype;
begin
  if auth.uid() is null or not (public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')) then
    raise exception 'Acesso reservado à liderança.';
  end if;

  select * into person from public.worship_backup_roster where identity=p_identity;
  if not found or person.group_code is distinct from p_expected_group then
    raise exception 'O grupo deste integrante mudou. Atualiza a lista e tenta novamente.';
  end if;

  if p_new_group is not null and not (person.roles && array['ministro','cantor_principal','backing_vocal']) then
    raise exception 'Atribui primeiro uma função vocal ao integrante.';
  end if;

  if person.person_id is not null then
    -- The same directory row is locked when an account is linked or deactivated.
    perform 1 from public.ministry_people
    where id=person.person_id and active and (linked_user_id is not null)=(person.membership_id is not null)
    for update;
    if not found then raise exception 'O cadastro mudou. Atualiza a lista e tenta novamente.'; end if;
  end if;

  if person.membership_id is not null then
    update public.worship_member_profiles wp set group_code=p_new_group,updated_at=now()
    from public.network_memberships m
    where wp.membership_id=person.membership_id and m.id=wp.membership_id and m.status='active'
      and wp.active and wp.group_code is not distinct from p_expected_group;
    if not found then raise exception 'O grupo deste integrante mudou. Atualiza a lista e tenta novamente.'; end if;
  end if;

  if person.person_id is not null then
    update public.ministry_person_assignments a set group_code=p_new_group,updated_at=now()
    from public.networks n
    where a.person_id=person.person_id and a.network_id=n.id and n.slug='worship' and n.active and a.active
      and (person.membership_id is not null or a.group_code is not distinct from p_expected_group);
    if not found then raise exception 'O cadastro mudou. Atualiza a lista e tenta novamente.'; end if;
  end if;
end;
$$;
revoke all on function public.set_worship_vocal_group_assignment(text,text,text) from public,anon;
grant execute on function public.set_worship_vocal_group_assignment(text,text,text) to authenticated;

create or replace function public.save_worship_vocal_formation(p_formation jsonb)
returns integer language plpgsql set search_path=public,pg_temp as $$
declare
  entry record;
  saved integer:=0;
begin
  if auth.uid() is null or not (public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')) then
    raise exception 'Acesso reservado à liderança.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('worship-vocal-formation',0));
  for entry in select * from jsonb_to_recordset(p_formation) as f(identity text,group_code text,previous_group text) order by identity loop
    if entry.group_code is null then raise exception 'Indica o grupo de destino.'; end if;
    perform public.set_worship_vocal_group_assignment(entry.identity,entry.previous_group,entry.group_code);
    saved:=saved+1;
  end loop;
  return saved;
end;
$$;

create or replace function public.save_worship_directory_roles(p_person_id uuid,p_group text,p_roles text[])
returns void language plpgsql set search_path=public,pg_temp as $$
declare
  person_assignment uuid;
  allowed_roles text[] := array['ministro','cantor_principal','backing_vocal','violao','guitarra','baixo','bateria','teclado','tecnico_som','iluminacao'];
begin
  if auth.uid() is null or not (
    public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')
  ) then raise exception 'Acesso reservado à liderança.'; end if;
  if (p_group is not null and not exists (select 1 from public.worship_vocal_groups where code=p_group)) or not (p_roles<@allowed_roles) then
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

create or replace function public.plan_worship_schedule_groups(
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
      case when 'ministro'=any(wp.roles) then 'ministro'
           when 'cantor_principal'=any(wp.roles) then 'cantor_principal' else 'backing_vocal' end as role
    from public.worship_member_profiles wp
    where p_include_vocals and wp.group_code=service.group_code and wp.active
      and wp.roles && array['ministro','cantor_principal','backing_vocal']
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
        and (sm.role=c.role or (sm.role in ('ministro','cantor_principal','backing_vocal') and c.role in ('ministro','cantor_principal','backing_vocal')))
    )
  on conflict (schedule_id,membership_id,role) do nothing;
  get diagnostics scheduled_count=row_count;

  with candidates as (
    select a.person_id,
      case when 'ministro'=any(a.roles) then 'ministro'
           when 'cantor_principal'=any(a.roles) then 'cantor_principal' else 'backing_vocal' end as role
    from public.ministry_person_assignments a
    where p_include_vocals and a.network_id=worship_network and a.active and a.group_code=service.group_code
      and a.roles && array['ministro','cantor_principal','backing_vocal']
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
      and (sp.role=c.role or (sp.role in ('ministro','cantor_principal','backing_vocal') and c.role in ('ministro','cantor_principal','backing_vocal')))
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

create or replace function public.add_worship_pending_participant(p_schedule_id uuid, p_person_id uuid, p_role text)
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
    'ministro','cantor_principal','backing_vocal','violao','guitarra','baixo','bateria','teclado','tecnico_som','iluminacao'
  ) then
    raise exception 'Escolhe uma função válida para a escala.';
  end if;
  insert into public.worship_schedule_pending_people(schedule_id,person_id,role)
  values(p_schedule_id,p_person_id,chosen_role)
  on conflict do nothing;
  return found;
end;
$$;

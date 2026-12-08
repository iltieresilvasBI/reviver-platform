create table public.worship_vocal_groups (
  code text primary key check (code ~ '^[A-Z][A-Z0-9]{0,7}$'),
  name text not null unique check (length(btrim(name)) between 2 and 80),
  sort_order integer not null default 100
);
insert into public.worship_vocal_groups(code,name,sort_order) values
  ('A','Grupo A',1),('B','Grupo B',2),('C','Grupo C',3),('D','Grupo D',4);
alter table public.worship_vocal_groups enable row level security;
grant select,insert on public.worship_vocal_groups to authenticated;
create policy "worship participants read vocal groups" on public.worship_vocal_groups
  for select to authenticated using ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','member')));
create policy "worship leaders create vocal groups" on public.worship_vocal_groups
  for insert to authenticated with check ((select public.is_admin()) or (select public.has_network_role(auth.uid(),'worship','leader')));

alter table public.worship_member_profiles drop constraint worship_member_profiles_group_code_check,
  add constraint worship_member_profiles_vocal_group_fk foreign key (group_code) references public.worship_vocal_groups(code);
alter table public.worship_schedules drop constraint worship_schedules_group_code_check,
  add constraint worship_schedules_vocal_group_fk foreign key (group_code) references public.worship_vocal_groups(code);
alter table public.worship_rotation_assignments drop constraint worship_rotation_assignments_group_code_check,
  add constraint worship_rotation_assignments_vocal_group_fk foreign key (group_code) references public.worship_vocal_groups(code);
alter table public.ministry_person_assignments drop constraint ministry_person_assignments_group_code_check,
  add constraint ministry_person_assignments_vocal_group_fk foreign key (group_code) references public.worship_vocal_groups(code);

create function public.save_worship_vocal_formation(p_formation jsonb)
returns integer language plpgsql set search_path=public,pg_temp as $$
declare
  entry record;
  person public.worship_backup_roster%rowtype;
  saved integer:=0;
begin
  if auth.uid() is null or not (public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')) then
    raise exception 'Acesso reservado à liderança.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('worship-vocal-formation',0));
  for entry in select * from jsonb_to_recordset(p_formation) as f(identity text,group_code text) loop
    select * into person from public.worship_backup_roster r where r.identity=entry.identity;
    if not found or person.group_code is not null or not person.roles && array['cantor_principal','backing_vocal'] then
      raise exception 'A equipa mudou. Volta a gerar a proposta.';
    end if;
    if person.membership_id is not null then
      update public.worship_member_profiles set group_code=entry.group_code,updated_at=now()
      where membership_id=person.membership_id and group_code is null and active;
    else
      update public.ministry_person_assignments a set group_code=entry.group_code,updated_at=now()
      from public.networks n,public.ministry_people p
      where a.person_id=person.person_id and a.person_id=p.id and p.active and p.linked_user_id is null
        and a.network_id=n.id and n.slug='worship' and a.active and a.group_code is null;
    end if;
    if not found then raise exception 'A equipa mudou. Volta a gerar a proposta.'; end if;
    saved:=saved+1;
  end loop;
  return saved;
end;
$$;

create function public.save_worship_band_formation(p_name text,p_formation jsonb)
returns uuid language plpgsql set search_path=public,pg_temp as $$
declare
  entry record;
  person public.worship_backup_roster%rowtype;
  band_id uuid;
begin
  if auth.uid() is null or not (public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')) then
    raise exception 'Acesso reservado à liderança.';
  end if;
  if jsonb_array_length(p_formation) not between 1 and 5 or exists (
    select 1 from jsonb_to_recordset(p_formation) as entries(identity text,instrument text)
    having count(*)<>count(distinct identity) or count(*)<>count(distinct instrument)
  ) then raise exception 'A formação precisa de músicos e instrumentos distintos.'; end if;
  insert into public.worship_instrument_groups(name) values (btrim(p_name)) returning id into band_id;
  for entry in select * from jsonb_to_recordset(p_formation) as f(identity text,instrument text) loop
    select * into person from public.worship_backup_roster r where r.identity=entry.identity;
    if not found or not (entry.instrument=any(person.roles)) then
      raise exception 'A equipa mudou. Volta a gerar a proposta.';
    end if;
    if person.membership_id is not null then
      insert into public.worship_instrument_group_members(group_id,membership_id,instrument)
      values (band_id,person.membership_id,entry.instrument);
    else
      perform public.add_worship_pending_instrumentalist(band_id,person.person_id,entry.instrument);
    end if;
  end loop;
  return band_id;
end;
$$;

revoke all on function public.save_worship_vocal_formation(jsonb),public.save_worship_band_formation(text,jsonb) from public,anon;
grant execute on function public.save_worship_vocal_formation(jsonb),public.save_worship_band_formation(text,jsonb) to authenticated;

create or replace function public.save_worship_directory_roles(p_person_id uuid,p_group text,p_roles text[])
returns void language plpgsql set search_path=public,pg_temp as $$
declare
  person_assignment uuid;
  allowed_roles text[] := array['cantor_principal','backing_vocal','violao','guitarra','baixo','bateria','teclado','tecnico_som','iluminacao'];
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

create or replace function public.upsert_ministry_person(
  p_network_slug text,
  p_mode text,
  p_overwrite_empty boolean,
  p_full_name text,
  p_preferred_name text default null,
  p_email text default null,
  p_phone text default null,
  p_birth_date date default null,
  p_group_code text default null,
  p_roles text[] default '{}',
  p_instruments text[] default '{}',
  p_vocal_classification text default null,
  p_active boolean default null,
  p_joined_on date default null,
  p_admin_notes text default null,
  p_communication_opt_in boolean default null,
  p_communication_preference text default null
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_network_id uuid;
  v_person_id uuid;
  v_email text;
  v_phone text;
  v_action text;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_mode not in ('create','update','upsert') then raise exception 'invalid import mode'; end if;
  if nullif(trim(p_full_name),'') is null then raise exception 'full name is required'; end if;
  if p_group_code is not null and not exists (select 1 from public.worship_vocal_groups where code=p_group_code) then raise exception 'invalid group'; end if;

  select id into v_network_id from public.networks where slug=p_network_slug and active=true;
  if v_network_id is null then raise exception 'ministry not found'; end if;
  if not public.is_admin(auth.uid()) and not public.has_network_role(auth.uid(),p_network_slug,'leader') then
    raise exception 'leader access required';
  end if;

  v_email=nullif(lower(trim(p_email)),'');
  v_phone=nullif(regexp_replace(trim(coalesce(p_phone,'')),'[^0-9+]','','g'),'');
  if v_phone like '00%' then v_phone='+'||substr(v_phone,3); end if;
  if v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then raise exception 'invalid email'; end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'phone must use international format'; end if;

  select mp.id into v_person_id
  from public.ministry_people mp
  join public.ministry_person_assignments ma on ma.person_id=mp.id and ma.network_id=v_network_id
  where (v_email is not null and mp.email_normalized=v_email)
     or (v_phone is not null and mp.phone_normalized=v_phone)
  limit 1;

  if p_mode='create' and v_person_id is not null then raise exception 'duplicate member'; end if;
  if p_mode='update' and v_person_id is null then raise exception 'member not found for update'; end if;

  if v_person_id is null then
    insert into public.ministry_people(
      full_name,preferred_name,email,email_normalized,phone,phone_normalized,birth_date,active,joined_on,
      communication_opt_in,communication_preference,created_by
    ) values (
      trim(p_full_name),nullif(trim(p_preferred_name),''),nullif(trim(p_email),''),v_email,nullif(trim(p_phone),''),v_phone,p_birth_date,
      coalesce(p_active,true),p_joined_on,coalesce(p_communication_opt_in,false),nullif(trim(p_communication_preference),''),auth.uid()
    ) returning id into v_person_id;
    v_action='created';
  else
    update public.ministry_people set
      full_name=trim(p_full_name),
      preferred_name=case when p_overwrite_empty or nullif(trim(p_preferred_name),'') is not null then nullif(trim(p_preferred_name),'') else preferred_name end,
      email=case when p_overwrite_empty or v_email is not null then nullif(trim(p_email),'') else email end,
      email_normalized=case when p_overwrite_empty or v_email is not null then v_email else email_normalized end,
      phone=case when p_overwrite_empty or v_phone is not null then nullif(trim(p_phone),'') else phone end,
      phone_normalized=case when p_overwrite_empty or v_phone is not null then v_phone else phone_normalized end,
      birth_date=case when p_overwrite_empty or p_birth_date is not null then p_birth_date else birth_date end,
      active=coalesce(p_active,active),
      joined_on=case when p_overwrite_empty or p_joined_on is not null then p_joined_on else joined_on end,
      communication_opt_in=coalesce(p_communication_opt_in,communication_opt_in),
      communication_preference=case when p_overwrite_empty or nullif(trim(p_communication_preference),'') is not null then nullif(trim(p_communication_preference),'') else communication_preference end,
      updated_at=now()
    where id=v_person_id;
    v_action='updated';
  end if;

  insert into public.ministry_person_assignments(person_id,network_id,group_code,roles,instruments,vocal_classification,active,joined_on,admin_notes)
  values (
    v_person_id,v_network_id,nullif(trim(p_group_code),''),coalesce(p_roles,'{}'),coalesce(p_instruments,'{}'),
    nullif(trim(p_vocal_classification),''),coalesce(p_active,true),p_joined_on,nullif(trim(p_admin_notes),'')
  )
  on conflict (person_id,network_id) do update set
    group_code=case when p_overwrite_empty or excluded.group_code is not null then excluded.group_code else ministry_person_assignments.group_code end,
    roles=case when p_overwrite_empty or cardinality(excluded.roles)>0 then excluded.roles else ministry_person_assignments.roles end,
    instruments=case when p_overwrite_empty or cardinality(excluded.instruments)>0 then excluded.instruments else ministry_person_assignments.instruments end,
    vocal_classification=case when p_overwrite_empty or excluded.vocal_classification is not null then excluded.vocal_classification else ministry_person_assignments.vocal_classification end,
    active=coalesce(p_active,ministry_person_assignments.active),
    joined_on=case when p_overwrite_empty or excluded.joined_on is not null then excluded.joined_on else ministry_person_assignments.joined_on end,
    admin_notes=case when p_overwrite_empty or excluded.admin_notes is not null then excluded.admin_notes else ministry_person_assignments.admin_notes end,
    updated_at=now();

  return jsonb_build_object('person_id',v_person_id,'action',v_action);
end;
$$;

create view public.worship_band_backup_roster with (security_invoker=true) as
select r.identity,array_agg(distinct b.id order by b.id) as band_ids,
  string_agg(distinct b.name,', ' order by b.name) as band_names
from public.worship_backup_roster r
join lateral (
  select group_id from public.worship_instrument_group_members where membership_id=r.membership_id
  union
  select group_id from public.worship_instrument_group_people where person_id=r.person_id
) membership on true
join public.worship_instrument_groups b on b.id=membership.group_id and b.active
group by r.identity;
revoke all on public.worship_band_backup_roster from public,anon;
grant select on public.worship_band_backup_roster to authenticated;

create function public.worship_backup_groups_differ(
  p_role text,p_primary_group text,p_backup_group text,p_primary_bands uuid[],p_backup_bands uuid[]
) returns boolean language sql immutable set search_path=public,pg_temp as $$
  select case when p_role in ('violao','guitarra','baixo','bateria','teclado')
    and p_primary_bands is not null and p_backup_bands is not null
  then not (p_primary_bands && p_backup_bands)
  else coalesce(p_primary_group<>p_backup_group,false) end;
$$;
revoke all on function public.worship_backup_groups_differ(text,text,text,uuid[],uuid[]) from public,anon;
grant execute on function public.worship_backup_groups_differ(text,text,text,uuid[],uuid[]) to authenticated;

create or replace view public.worship_roster_backups with (security_invoker=true) as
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
       coalesce(public.worship_backup_groups_differ(c.role,p.group_code,b.group_code,pb.band_ids,bb.band_ids)
         and c.role=any(p.roles) and c.role=any(b.roles),false) as eligible
from configured c
join public.worship_backup_roster p on p.identity=c.primary_key
join public.worship_backup_roster b on b.identity=c.backup_key
left join public.worship_band_backup_roster pb on pb.identity=c.primary_key
left join public.worship_band_backup_roster bb on bb.identity=c.backup_key
order by c.primary_key,c.role,c.backup_key,c.source;

create or replace function public.save_worship_backup(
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
    if not public.worship_backup_groups_differ(
      p_role,main_member.group_code,reserve.group_code,
      (select band_ids from public.worship_band_backup_roster where identity=p_primary_key),
      (select band_ids from public.worship_band_backup_roster where identity=p_backup_key)
    )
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

create function public.worship_batch_plan(
  p_start_month date,p_starting_group text,p_weekly jsonb,p_bands uuid[] default '{}'
) returns table(service_date date,service_type text,starts_at timestamptz,call_time timestamptz,
  group_code text,band_id uuid,existing_id uuid)
language plpgsql stable set search_path=public,pg_temp as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')) then
    raise exception 'Acesso reservado à liderança.';
  end if;
  if p_start_month is null or extract(day from p_start_month)<>1 or
     p_start_month<date_trunc('month',now() at time zone 'Europe/Lisbon')::date then
    raise exception 'Escolhe o mês atual ou um mês futuro.';
  end if;
  if not exists (select 1 from public.worship_vocal_groups g where g.code=p_starting_group) then
    raise exception 'Escolhe um grupo vocal inicial válido.';
  end if;
  if exists (select 1 from unnest(p_bands) as ids(id) where not exists (
    select 1 from public.worship_instrument_groups g where g.id=ids.id and g.active)) then
    raise exception 'Escolhe bandas ativas.';
  end if;
  if jsonb_array_length(p_weekly) is distinct from 3 or exists (
    select 1 from jsonb_to_recordset(p_weekly) as slots(weekday integer,service_time time,service_type text,call_offset integer)
    having array_agg(weekday order by weekday) is distinct from array[0,2,5]
      or not coalesce(bool_and(service_time is not null and service_time<time '24:00'
        and length(btrim(slots.service_type)) between 1 and 80 and slots.call_offset between 0 and 360),false)
      or count(slots.service_type)<>3 or count(slots.call_offset)<>3
  ) then raise exception 'Configura horários e nomes válidos para terça, sexta e domingo.'; end if;
  return query
    with slots as (
      select * from jsonb_to_recordset(p_weekly) as s(weekday integer,service_time time,service_type text,call_offset integer)
    ), days as (
      select p_start_month+offset_day as day from generate_series(0,(p_start_month+interval '4 months')::date-p_start_month-1) as d(offset_day)
    ), services as (
      select d.day,s.service_type,
        (d.day+s.service_time) at time zone 'Europe/Lisbon' as start_at,
        (d.day+s.service_time-make_interval(mins=>s.call_offset)) at time zone 'Europe/Lisbon' as arrive_at
      from days d join slots s on s.weekday=extract(dow from d.day)
    ), upcoming as (
      select s.*,row_number() over(order by s.start_at)-1 as pos
      from services s where s.start_at>now()
    ), codes as (
      select array_agg(g.code order by g.sort_order,g.code) as items from public.worship_vocal_groups g
    )
    select u.day,u.service_type,u.start_at,u.arrive_at,
      c.items[(1+(array_position(c.items,p_starting_group)-1+u.pos)%cardinality(c.items))::int],
      case when cardinality(p_bands)>0 then p_bands[(1+u.pos%cardinality(p_bands))::int] end,
      existing.id
    from upcoming u cross join codes c
    left join lateral (
      select w.id from public.worship_schedules w
      where w.starts_at=u.start_at and w.status<>'cancelled' order by w.id limit 1
    ) existing on true order by u.start_at;
end;
$$;

create function public.create_worship_batch(
  p_start_month date,p_starting_group text,p_weekly jsonb,p_bands uuid[] default '{}'
) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare
  service record;
  saved_id uuid;
  created integer:=0;
  skipped integer:=0;
  participants integer:=0;
begin
  if auth.uid() is null or not (public.is_admin() or public.has_network_role(auth.uid(),'worship','leader')) then
    raise exception 'Acesso reservado à liderança.';
  end if;
  -- Serialize batch requests and share the same transaction with roster creation.
  perform pg_advisory_xact_lock(hashtextextended('worship-schedule-batch',0));
  for service in select * from public.worship_batch_plan(p_start_month,p_starting_group,p_weekly,p_bands) loop
    if service.existing_id is not null then
      skipped:=skipped+1;
      continue;
    end if;
    insert into public.worship_schedules(title,service_type,starts_at,call_time,group_code,status,publication_state,created_by)
    values (service.service_type||' · '||(select name from public.worship_vocal_groups where code=service.group_code),
      service.service_type,service.starts_at,service.call_time,service.group_code,'planned','draft',auth.uid())
    returning id into saved_id;
    participants:=participants+public.plan_worship_schedule_groups(saved_id,true,service.band_id);
    created:=created+1;
  end loop;
  return jsonb_build_object('created',created,'skipped',skipped,'participants',participants);
end;
$$;
revoke all on function public.worship_batch_plan(date,text,jsonb,uuid[]),
  public.create_worship_batch(date,text,jsonb,uuid[]) from public,anon;
grant execute on function public.worship_batch_plan(date,text,jsonb,uuid[]),
  public.create_worship_batch(date,text,jsonb,uuid[]) to authenticated;

create function public.set_worship_member_access(
  p_active boolean,
  p_person_id uuid default null,
  p_membership_id uuid default null
) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  worship_network uuid;
  directory_person uuid;
  linked_account uuid;
  member_record public.network_memberships%rowtype;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Só o Administrador Geral pode ativar ou desativar integrantes.';
  end if;
  if p_active is null or num_nonnulls(p_person_id,p_membership_id)<>1 then
    raise exception 'Seleciona um integrante e um estado válidos.';
  end if;
  select id into strict worship_network from public.networks where slug='worship' and active;

  if p_person_id is not null then
    select p.id,coalesce(p.linked_user_id,(
      select u.id from auth.users u
      where lower(u.email)=p.email_normalized and u.email_confirmed_at is not null
      limit 1
    )) into directory_person,linked_account
    from public.ministry_people p
    join public.ministry_person_assignments a on a.person_id=p.id and a.network_id=worship_network
    where p.id=p_person_id
    for update of p;
    if not found then raise exception 'Integrante do Louvor não encontrado.'; end if;
    if linked_account is not null then
      select * into member_record from public.network_memberships
      where network_id=worship_network and user_id=linked_account for update;
    end if;
  else
    select user_id into linked_account from public.network_memberships
    where network_id=worship_network and id=p_membership_id;
    if not found then raise exception 'Integrante do Louvor não encontrado.'; end if;
    select p.id into directory_person from public.ministry_people p
    join public.ministry_person_assignments a on a.person_id=p.id and a.network_id=worship_network
    where p.linked_user_id=linked_account or (p.linked_user_id is null and exists (
      select 1 from auth.users u where u.id=linked_account
      and lower(u.email)=p.email_normalized and u.email_confirmed_at is not null
    ))
    order by (p.linked_user_id is not null) desc,p.id limit 1 for update of p;
    select * into member_record from public.network_memberships
    where network_id=worship_network and id=p_membership_id and user_id=linked_account for update;
    if not found then raise exception 'Integrante do Louvor não encontrado.'; end if;
  end if;

  if member_record.id is not null then
    if member_record.status not in ('active','revoked') then
      raise exception 'Trata o pedido de acesso antes de alterar o estado deste integrante.';
    end if;
    update public.network_memberships
    set status=case when p_active then 'active'::public.membership_status else 'revoked'::public.membership_status end,
        revoked_at=case when p_active then null else coalesce(revoked_at,now()) end,
        approved_at=case when p_active then coalesce(approved_at,now()) else approved_at end,
        approved_by=case when p_active then coalesce(approved_by,auth.uid()) else approved_by end,
        updated_at=now()
    where id=member_record.id;
    insert into public.worship_member_profiles(membership_id,active,updated_at)
    values(member_record.id,p_active,now())
    on conflict (membership_id) do update set active=excluded.active,updated_at=now();
  end if;

  if directory_person is not null then
    update public.ministry_person_assignments set active=p_active, updated_at=now()
    where person_id=directory_person and network_id=worship_network;
  end if;
end;
$$;

revoke all on function public.set_worship_member_access(boolean,uuid,uuid) from public,anon;
grant execute on function public.set_worship_member_access(boolean,uuid,uuid) to authenticated;

-- Keep the same rule for existing administration RPCs and direct table updates.
-- Initial pending requests still follow the existing approval workflow.
create function public.guard_worship_membership_access() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if auth.uid() is not null and not public.is_admin() and exists (
    select 1 from public.networks where id in (old.network_id,new.network_id) and slug='worship'
  ) and (
    new.user_id is distinct from old.user_id or new.network_id is distinct from old.network_id
    or (new.status is distinct from old.status and (old.status in ('active','revoked') or new.status='revoked'))
  ) then
    raise exception 'Só o Administrador Geral pode ativar ou desativar integrantes.';
  end if;
  return new;
end;
$$;

create function public.guard_worship_directory_access() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if new.active is distinct from old.active and auth.uid() is not null and not public.is_admin()
    and exists (select 1 from public.networks where id in (old.network_id,new.network_id) and slug='worship')
  then
    raise exception 'Só o Administrador Geral pode ativar ou desativar integrantes.';
  end if;
  return new;
end;
$$;

create function public.guard_worship_profile_access() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if new.active is distinct from old.active and auth.uid() is not null and not public.is_admin() then
    raise exception 'Só o Administrador Geral pode ativar ou desativar integrantes.';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_worship_membership_access(),public.guard_worship_directory_access(),
  public.guard_worship_profile_access() from public,anon,authenticated;

create trigger guard_worship_membership_access before update of status,network_id,user_id on public.network_memberships
for each row execute function public.guard_worship_membership_access();
create trigger guard_worship_directory_access before update of active on public.ministry_person_assignments
for each row execute function public.guard_worship_directory_access();
create trigger guard_worship_profile_access before update of active on public.worship_member_profiles
for each row execute function public.guard_worship_profile_access();

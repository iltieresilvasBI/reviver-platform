-- Cancel only a request owned by the active worship member. Keep the audit trail
-- and expire pending offers; no schedule or attendance rows are modified.
create function reviver_private.cancel_worship_backup_request(p_request_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_member uuid;
  v_request public.worship_substitution_requests%rowtype;
begin
  if v_uid is null then
    raise exception 'Inicia sessão para cancelar o pedido.';
  end if;

  select m.id into v_member
  from public.network_memberships m
  join public.networks n on n.id=m.network_id and n.slug='worship' and n.active
  where m.user_id=v_uid and m.status='active';
  if v_member is null then
    raise exception 'Acesso ativo ao Louvor necessário.';
  end if;

  -- Check ownership before attempting locks to avoid exposing or locking other requests.
  if not exists (
    select 1 from public.worship_substitution_requests r
    where r.id=p_request_id and r.requested_by_membership_id=v_member and r.status='requested'
  ) then
    raise exception 'O pedido não está pendente ou não pertence à tua conta.';
  end if;

  -- Existing accept/decline functions lock offers before the request.
  -- NOWAIT means concurrent responses cannot deadlock with cancellation.
  perform 1 from public.worship_substitution_offers o
    where o.request_id=p_request_id and o.status='pending'
    order by o.id for update of o nowait;

  select r.* into v_request from public.worship_substitution_requests r
    where r.id=p_request_id and r.requested_by_membership_id=v_member and r.status='requested'
    for update of r nowait;
  if not found then
    raise exception 'O pedido já deixou de estar pendente.';
  end if;

  update public.worship_substitution_requests
    set status='cancelled', decided_at=now(), decided_by=v_uid, updated_at=now()
    where id=v_request.id and status='requested';

  update public.worship_substitution_offers
    set status='expired'
    where request_id=v_request.id and status='pending';

  insert into public.worship_substitution_events
    (request_id,event_type,actor_membership_id,from_membership_id,to_membership_id,details)
    values (v_request.id,'request_cancelled',v_member,v_member,
      v_request.proposed_membership_id,jsonb_build_object('reason','requester_cancelled'));
exception when lock_not_available then
  raise exception 'O pedido está a ser atualizado. Atualiza a página e tenta novamente.';
end;
$$;

revoke all on function reviver_private.cancel_worship_backup_request(uuid) from public, anon, authenticated;
grant execute on function reviver_private.cancel_worship_backup_request(uuid) to authenticated;

create function public.cancel_worship_backup_request(p_request_id uuid)
returns void
language sql security invoker set search_path = '' as $$
  select reviver_private.cancel_worship_backup_request(p_request_id);
$$;
revoke all on function public.cancel_worship_backup_request(uuid) from public, anon, authenticated;
grant execute on function public.cancel_worship_backup_request(uuid) to authenticated;
comment on function public.cancel_worship_backup_request(uuid) is 'Cancel only the authenticated active worship member own pending request; preserve audit, expire offers, leave the schedule unchanged.';

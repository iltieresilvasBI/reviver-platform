-- Fixed instrumental groups; separate from instrumental templates and vocal A/B/C/D.
create table if not exists public.worship_instrument_groups (
 id uuid primary key default gen_random_uuid(),
 name text not null unique check (length(trim(name)) between 2 and 80),
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists public.worship_instrument_group_members (
 group_id uuid not null references public.worship_instrument_groups(id) on delete cascade,
 membership_id uuid not null references public.network_memberships(id) on delete cascade,
 instrument text not null check (instrument in ('violao','guitarra','baixo','bateria','teclado')),
 primary key (group_id,membership_id,instrument)
);
alter table public.worship_schedules add column if not exists instrumental_group_id uuid references public.worship_instrument_groups(id) on delete set null;
create index if not exists worship_instrument_group_members_member_idx on public.worship_instrument_group_members(membership_id);
create index if not exists worship_schedules_instrumental_group_idx on public.worship_schedules(instrumental_group_id);
alter table public.worship_instrument_groups enable row level security;
alter table public.worship_instrument_group_members enable row level security;
create policy "instrument groups leaders manage" on public.worship_instrument_groups for all to authenticated
 using ((select is_admin()) or (select has_network_role((select auth.uid()),'worship','leader'::network_role)))
 with check ((select is_admin()) or (select has_network_role((select auth.uid()),'worship','leader'::network_role)));
create policy "instrument groups members read" on public.worship_instrument_groups for select to authenticated
 using ((select is_admin()) or (select has_network_role((select auth.uid()),'worship','member'::network_role)));
create policy "instrument group assignments leaders manage" on public.worship_instrument_group_members for all to authenticated
 using ((select is_admin()) or (select has_network_role((select auth.uid()),'worship','leader'::network_role)))
 with check ((select is_admin()) or (select has_network_role((select auth.uid()),'worship','leader'::network_role)));
create policy "instrument group assignments members read" on public.worship_instrument_group_members for select to authenticated
 using ((select is_admin()) or (select has_network_role((select auth.uid()),'worship','member'::network_role)));
grant select,insert,update,delete on public.worship_instrument_groups,public.worship_instrument_group_members to authenticated;

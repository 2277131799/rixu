create table if not exists public.rixu_workspace (
  owner uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object')
);

alter table public.rixu_workspace enable row level security;
revoke all on public.rixu_workspace from public, anon, authenticated;
grant select, insert, update on public.rixu_workspace to authenticated;

drop policy if exists rixu_read_own on public.rixu_workspace;
create policy rixu_read_own on public.rixu_workspace for select to authenticated
  using (owner = (select auth.uid()));

drop policy if exists rixu_insert_own on public.rixu_workspace;
create policy rixu_insert_own on public.rixu_workspace for insert to authenticated
  with check (owner = (select auth.uid()));

drop policy if exists rixu_update_own on public.rixu_workspace;
create policy rixu_update_own on public.rixu_workspace for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

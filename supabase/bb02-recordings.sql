create table public.bb02_recordings (
 slot int primary key check(slot between 1 and 21), owner_id uuid not null default auth.uid(),
 result jsonb, created_at timestamptz default now());
alter table public.bb02_recordings enable row level security;
revoke all on public.bb02_recordings from public,anon,authenticated;
grant select,insert(slot),update(result) on public.bb02_recordings to authenticated;
create policy read_cast on public.bb02_recordings for select to authenticated using(owner_id=auth.uid());
create policy reserve_cast on public.bb02_recordings for insert to authenticated with check(owner_id=auth.uid() and exists(select 1 from public.studio_productions where id='e04ee569-f6b8-4ec5-a28f-39ebdb382ae9' and owner_id=auth.uid() and revision=4 and mode='approval' and budget_cents=2000));
create policy finish_cast on public.bb02_recordings for update to authenticated using(owner_id=auth.uid() and result is null) with check(owner_id=auth.uid() and result is not null);
notify pgrst,'reload schema';

create table public.bb02_voice_trials(
 role text primary key check(role in ('Xy','Mimi','Tully','Lumi')),
 owner_id uuid not null default auth.uid(), previews jsonb, created_at timestamptz not null default now());
alter table public.bb02_voice_trials enable row level security;
revoke all on public.bb02_voice_trials from public,anon,authenticated;
grant select,insert(role),update(previews) on public.bb02_voice_trials to authenticated;
create policy bb02_owner on public.bb02_voice_trials for select to authenticated using(owner_id=auth.uid());
create policy bb02_once on public.bb02_voice_trials for insert to authenticated with check(owner_id=auth.uid() and exists(select 1 from public.studio_productions where id='e04ee569-f6b8-4ec5-a28f-39ebdb382ae9' and owner_id=auth.uid() and budget_cents=2000 and mode='approval'));
create policy bb02_finish on public.bb02_voice_trials for update to authenticated using(owner_id=auth.uid() and previews is null) with check(owner_id=auth.uid() and jsonb_typeof(previews)='array');
notify pgrst,'reload schema';

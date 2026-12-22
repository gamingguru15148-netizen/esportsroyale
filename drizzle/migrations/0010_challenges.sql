create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete cascade,
  mode text not null check (mode in ('cs', 'lw')),
  format text not null check (format in ('1v1', '2v2')),
  headshot_only boolean not null,
  entry_fee integer not null check (entry_fee >= 5 and entry_fee <= 100000),
  prize integer not null check (prize = entry_fee * 2),
  status text not null default 'open' check (status in ('open', 'accepted', 'completed', 'cancelled')),
  created_at timestamptz not null default now()
);

create index challenges_status_created_idx on public.challenges (status, created_at desc);

alter table public.challenges enable row level security;

create policy "Challenges are readable by signed-in players"
  on public.challenges for select
  to authenticated
  using (true);

grant select on public.challenges to authenticated;

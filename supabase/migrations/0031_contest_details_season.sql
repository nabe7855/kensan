-- What a contest was aimed at and how it went, and the phases of a year around the contests.
-- Only adds: existing contests keep everything they have, with the new fields empty.

alter table public.contests
  add column if not exists goal text check (char_length(goal) <= 300),
  add column if not exists target_weight_kg numeric(5, 2)
    check (target_weight_kg between 20 and 300),
  add column if not exists result text check (char_length(result) <= 100),
  add column if not exists stage_weight_kg numeric(5, 2)
    check (stage_weight_kg between 20 and 300),
  add column if not exists reflection text check (char_length(reflection) <= 2000);

create table if not exists public.season_phases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('bulk', 'maintain', 'cut', 'peak', 'recover')),
  start_date date not null,
  end_date date not null,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create index if not exists season_phases_user_start_idx
  on public.season_phases (user_id, start_date);

drop trigger if exists set_updated_at on public.season_phases;
create trigger set_updated_at before update on public.season_phases
  for each row execute function public.set_updated_at();

alter table public.season_phases enable row level security;

drop policy if exists "owner_all" on public.season_phases;
create policy "owner_all" on public.season_phases for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.season_phases to authenticated;

-- Gyms, so machine and cable records are only compared within the same gym, and how the
-- weight of a set was written (both hands together or one hand). Past rows stay null (unset).
create table if not exists public.gyms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

drop trigger if exists set_updated_at on public.gyms;
create trigger set_updated_at before update on public.gyms
  for each row execute function public.set_updated_at();

alter table public.gyms enable row level security;
drop policy if exists "owner_all" on public.gyms;
create policy "owner_all" on public.gyms for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.gyms to authenticated;

alter table public.workouts add column if not exists gym_id uuid;
alter table public.workouts drop constraint if exists workouts_gym_fkey;
alter table public.workouts add constraint workouts_gym_fkey
  foreign key (gym_id, user_id) references public.gyms (id, user_id) on delete set null (gym_id);
create index if not exists workouts_gym_idx on public.workouts (gym_id) where gym_id is not null;

alter table public.workout_sets add column if not exists load_mode text;
alter table public.workout_sets drop constraint if exists workout_sets_load_mode_known;
alter table public.workout_sets add constraint workout_sets_load_mode_known
  check (load_mode in ('total', 'per_hand'));

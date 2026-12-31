-- Detailed muscles per exercise (prime movers and assists, counted apart) and the person's
-- own weekly set ranges. Adds only; muscle_groups and every logged set stay as they are.

alter table public.exercises
  add column if not exists prime_muscles text[] not null default '{}',
  add column if not exists assist_muscles text[] not null default '{}';

alter table public.exercises drop constraint if exists exercises_detail_muscles_known;
alter table public.exercises add constraint exercises_detail_muscles_known check (
  (prime_muscles || assist_muscles) <@ array[
    'chest_upper', 'chest_mid', 'chest_lower', 'lats', 'traps', 'erectors',
    'delt_front', 'delt_mid', 'delt_rear', 'biceps', 'triceps', 'forearms',
    'quads', 'hamstrings', 'glutes', 'calves', 'abs'
  ]::text[]
);

-- System exercises only, and only where nothing is set yet.
update public.exercises e
set prime_muscles = v.prime, assist_muscles = v.assist
from (values
  ('Bench Press', array['chest_mid'], array['triceps','delt_front']),
  ('Incline Bench Press', array['chest_upper'], array['delt_front','triceps']),
  ('Decline Bench Press', array['chest_lower'], array['triceps']),
  ('Dumbbell Press', array['chest_mid'], array['triceps','delt_front']),
  ('Incline Dumbbell Press', array['chest_upper'], array['delt_front','triceps']),
  ('Dumbbell Fly', array['chest_mid'], array['delt_front']),
  ('Incline Dumbbell Fly', array['chest_upper'], array['delt_front']),
  ('Machine Chest Press', array['chest_mid'], array['triceps','delt_front']),
  ('Pec Deck', array['chest_mid'], array[]::text[]),
  ('Cable Crossover', array['chest_lower'], array['chest_mid']),
  ('Dips', array['chest_lower'], array['triceps','delt_front']),
  ('Push-up', array['chest_mid'], array['triceps','delt_front']),
  ('Deadlift', array['erectors'], array['hamstrings','glutes','traps','lats']),
  ('Barbell Row', array['lats'], array['traps','delt_rear','biceps']),
  ('One-arm Dumbbell Row', array['lats'], array['traps','delt_rear','biceps']),
  ('Pull-up', array['lats'], array['biceps']),
  ('Lat Pulldown', array['lats'], array['biceps']),
  ('Close-grip Lat Pulldown', array['lats'], array['biceps']),
  ('Seated Cable Row', array['lats'], array['traps','delt_rear','biceps']),
  ('T-bar Row', array['lats'], array['traps','delt_rear','biceps']),
  ('Machine Row', array['lats'], array['traps','delt_rear','biceps']),
  ('Straight-arm Pulldown', array['lats'], array[]::text[]),
  ('Back Extension', array['erectors'], array['glutes','hamstrings']),
  ('Shrug', array['traps'], array[]::text[]),
  ('Overhead Press', array['delt_front'], array['delt_mid','triceps']),
  ('Dumbbell Shoulder Press', array['delt_front'], array['delt_mid','triceps']),
  ('Machine Shoulder Press', array['delt_front'], array['delt_mid','triceps']),
  ('Lateral Raise', array['delt_mid'], array[]::text[]),
  ('Cable Lateral Raise', array['delt_mid'], array[]::text[]),
  ('Front Raise', array['delt_front'], array[]::text[]),
  ('Rear Delt Fly', array['delt_rear'], array['traps']),
  ('Face Pull', array['delt_rear'], array['traps']),
  ('Upright Row', array['delt_mid'], array['traps']),
  ('Barbell Curl', array['biceps'], array[]::text[]),
  ('Dumbbell Curl', array['biceps'], array[]::text[]),
  ('Incline Dumbbell Curl', array['biceps'], array[]::text[]),
  ('Hammer Curl', array['biceps'], array['forearms']),
  ('Preacher Curl', array['biceps'], array[]::text[]),
  ('Cable Curl', array['biceps'], array[]::text[]),
  ('Triceps Pushdown', array['triceps'], array[]::text[]),
  ('Overhead Triceps Extension', array['triceps'], array[]::text[]),
  ('Skull Crusher', array['triceps'], array[]::text[]),
  ('Close-grip Bench Press', array['triceps'], array['chest_mid','delt_front']),
  ('Wrist Curl', array['forearms'], array[]::text[]),
  ('Back Squat', array['quads'], array['glutes','hamstrings','erectors']),
  ('Front Squat', array['quads'], array['glutes']),
  ('Hack Squat', array['quads'], array['glutes']),
  ('Leg Press', array['quads'], array['glutes']),
  ('Bulgarian Split Squat', array['quads'], array['glutes']),
  ('Lunge', array['quads'], array['glutes']),
  ('Leg Extension', array['quads'], array[]::text[]),
  ('Romanian Deadlift', array['hamstrings'], array['glutes','erectors']),
  ('Lying Leg Curl', array['hamstrings'], array[]::text[]),
  ('Seated Leg Curl', array['hamstrings'], array[]::text[]),
  ('Hip Thrust', array['glutes'], array['hamstrings']),
  ('Hip Abduction', array['glutes'], array[]::text[]),
  ('Standing Calf Raise', array['calves'], array[]::text[]),
  ('Seated Calf Raise', array['calves'], array[]::text[]),
  ('Crunch', array['abs'], array[]::text[]),
  ('Cable Crunch', array['abs'], array[]::text[]),
  ('Hanging Leg Raise', array['abs'], array[]::text[]),
  ('Ab Wheel Rollout', array['abs'], array[]::text[]),
  ('Plank', array['abs'], array[]::text[])
) as v(name_en, prime, assist)
where e.user_id is null and e.name_en = v.name_en and e.prime_muscles = '{}';

create table if not exists public.muscle_set_targets (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  key text not null check (char_length(key) between 1 and 40),
  min_sets smallint not null check (min_sets between 0 and 40),
  max_sets smallint not null check (max_sets between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, key),
  check (min_sets <= max_sets)
);

drop trigger if exists set_updated_at on public.muscle_set_targets;
create trigger set_updated_at before update on public.muscle_set_targets
  for each row execute function public.set_updated_at();

alter table public.muscle_set_targets enable row level security;
drop policy if exists "owner_all" on public.muscle_set_targets;
create policy "owner_all" on public.muscle_set_targets for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.muscle_set_targets to authenticated;

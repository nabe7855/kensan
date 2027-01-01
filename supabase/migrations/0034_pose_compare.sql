-- Comparing two posing photos with the AI. Sending photos of one's body has its own consent,
-- apart from the general AI switch, and can be withdrawn at any time.

alter table public.profiles add column if not exists pose_ai_consented_at timestamptz;

alter table public.ai_usage drop constraint if exists ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('label', 'checkin', 'chat', 'peak', 'meal_photo', 'pose_compare'));

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pose_photos_id_user_id_key') then
    alter table public.pose_photos add constraint pose_photos_id_user_id_key unique (id, user_id);
  end if;
end $$;

-- Kept so that opening the same pair again costs nothing. Deleting either photo deletes it.
create table if not exists public.pose_comparisons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  before_id uuid not null,
  after_id uuid not null,
  result jsonb not null check (pg_column_size(result) <= 16000),
  created_at timestamptz not null default now(),
  unique (user_id, before_id, after_id),
  check (before_id <> after_id),
  constraint pose_comparisons_before_fkey foreign key (before_id, user_id)
    references public.pose_photos (id, user_id) on delete cascade,
  constraint pose_comparisons_after_fkey foreign key (after_id, user_id)
    references public.pose_photos (id, user_id) on delete cascade
);
create index if not exists pose_comparisons_before_idx on public.pose_comparisons (before_id);
create index if not exists pose_comparisons_after_idx on public.pose_comparisons (after_id);

alter table public.pose_comparisons enable row level security;
drop policy if exists "owner_all" on public.pose_comparisons;
create policy "owner_all" on public.pose_comparisons for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, delete on public.pose_comparisons to authenticated;

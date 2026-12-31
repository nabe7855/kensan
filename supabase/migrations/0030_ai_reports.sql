-- Reports for a week, a month or any period. Every generation is kept, so a report made again
-- after records were corrected does not replace the earlier one.

create table if not exists public.ai_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('week', 'month', 'custom')),
  period_start date not null,
  period_end date not null,
  -- Made before the period was over.
  is_partial boolean not null default false,
  facts jsonb not null,
  result jsonb not null,
  kcal_delta integer not null default 0,
  model text not null,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create index if not exists ai_reports_user_period_idx
  on public.ai_reports (user_id, period_start desc, created_at desc);

alter table public.ai_reports enable row level security;

drop policy if exists "owner_read" on public.ai_reports;
create policy "owner_read" on public.ai_reports for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "owner_insert" on public.ai_reports;
create policy "owner_insert" on public.ai_reports for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "owner_update" on public.ai_reports;
create policy "owner_update" on public.ai_reports for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update on public.ai_reports to authenticated;

-- The weekly check-ins made so far carry over. ai_checkins itself is left as it is.
insert into public.ai_reports
  (id, user_id, kind, period_start, period_end, is_partial, facts, result, kcal_delta, model, applied_at, created_at)
select id, user_id, 'week', week_start, week_start + 6, false, facts, result, kcal_delta, model, applied_at, created_at
from public.ai_checkins
on conflict (id) do nothing;

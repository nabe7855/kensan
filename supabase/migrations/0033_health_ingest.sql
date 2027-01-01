-- Data sent from the person's own phone (an iPhone Shortcut reading Apple Health), without a
-- browser session: the request carries a key the person made in settings. Only its hash is kept.

create table if not exists public.device_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists device_keys_user_idx on public.device_keys (user_id);

alter table public.device_keys enable row level security;
drop policy if exists "owner_all" on public.device_keys;
create policy "owner_all" on public.device_keys for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, delete on public.device_keys to authenticated;

-- What the phone measured, one row a day. Kept apart from what the person entered themselves.
create table if not exists public.health_days (
  user_id uuid not null references auth.users on delete cascade,
  date date not null,
  steps integer check (steps between 0 and 200000),
  sleep_min integer check (sleep_min between 0 and 1440),
  active_kcal integer check (active_kcal between 0 and 20000),
  rhr smallint check (rhr between 20 and 200),
  weight_kg numeric(5, 2) check (weight_kg between 20 and 300),
  received_at timestamptz not null default now(),
  primary key (user_id, date)
);

alter table public.health_days enable row level security;
drop policy if exists "owner_read" on public.health_days;
create policy "owner_read" on public.health_days for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "owner_delete" on public.health_days;
create policy "owner_delete" on public.health_days for delete to authenticated
  using ((select auth.uid()) = user_id);
-- Rows are written only by ingest_health below.
grant select, delete on public.health_days to authenticated;

-- Stores one day's values for the owner of the key. Values the person typed in the app are
-- never replaced: weight and resting heart rate go into the day's check-in only where it has
-- none, unless the person typed the weight into the shortcut themselves (manual).
create or replace function public.ingest_health(p_key text, p_date date, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key uuid;
  v_user uuid;
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_weight numeric(5, 2) := (p_data ->> 'weight_kg')::numeric(5, 2);
  v_rhr smallint := (p_data ->> 'rhr')::smallint;
  v_manual boolean := coalesce((p_data ->> 'manual')::boolean, false);
begin
  if p_key is null or char_length(p_key) < 32 or char_length(p_key) > 200 then
    return jsonb_build_object('ok', false, 'error', 'key');
  end if;
  select id, user_id into v_key, v_user
  from public.device_keys
  where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
  if v_user is null then
    return jsonb_build_object('ok', false, 'error', 'key');
  end if;
  if p_date is null or p_date > v_today + 1 or p_date < v_today - 7 then
    return jsonb_build_object('ok', false, 'error', 'date');
  end if;

  insert into public.health_days as h (user_id, date, steps, sleep_min, active_kcal, rhr, weight_kg)
  values (
    v_user,
    p_date,
    (p_data ->> 'steps')::integer,
    (p_data ->> 'sleep_min')::integer,
    (p_data ->> 'active_kcal')::integer,
    v_rhr,
    case when v_manual then null else v_weight end
  )
  on conflict (user_id, date) do update set
    steps = coalesce(excluded.steps, h.steps),
    sleep_min = coalesce(excluded.sleep_min, h.sleep_min),
    active_kcal = coalesce(excluded.active_kcal, h.active_kcal),
    rhr = coalesce(excluded.rhr, h.rhr),
    weight_kg = coalesce(excluded.weight_kg, h.weight_kg),
    received_at = now();

  if v_weight is not null then
    insert into public.daily_checkins as c (user_id, date, weight_kg, weighed_at)
    values (v_user, p_date, v_weight, case when v_manual then now() end)
    on conflict (user_id, date) do update set
      weight_kg = excluded.weight_kg,
      weighed_at = coalesce(excluded.weighed_at, c.weighed_at)
    where v_manual or c.weight_kg is null;
  end if;
  if v_rhr is not null then
    insert into public.daily_checkins as c (user_id, date, rhr)
    values (v_user, p_date, v_rhr)
    on conflict (user_id, date) do update set rhr = excluded.rhr
    where c.rhr is null;
  end if;

  update public.device_keys set last_used_at = now() where id = v_key;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.ingest_health(text, date, jsonb) from public;
grant execute on function public.ingest_health(text, date, jsonb) to anon, authenticated;

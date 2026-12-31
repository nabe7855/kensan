-- What the coach remembers between conversations. Rows are written only when the person saves
-- them: the AI can suggest, never store. Kept apart from ai_messages, so clearing the chat
-- leaves these alone.

create table public.ai_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  category text not null check (category in (
    'discipline', 'contest', 'goal_long', 'goal_now', 'strength', 'weakness', 'policy',
    'like', 'avoid', 'equipment', 'pain', 'life', 'consult', 'improve'
  )),
  content text not null check (char_length(content) between 1 and 200),
  source text not null default 'user' check (source in ('user', 'coach')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ai_memories_user_created on public.ai_memories (user_id, created_at);

create trigger set_updated_at before update on public.ai_memories
  for each row execute function public.set_updated_at();

alter table public.ai_memories enable row level security;
create policy "owner_all" on public.ai_memories for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.ai_memories to authenticated;

-- Whether the coach may suggest things to remember without being asked.
alter table public.profiles
  add column if not exists ai_memory_suggest boolean not null default true;

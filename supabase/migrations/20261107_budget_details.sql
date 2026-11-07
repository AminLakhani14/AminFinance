-- 2026-11-07: sync the detail behind each budget row.
--
-- Run once in the Supabase SQL editor (Dashboard -> SQL -> New query).
-- Safe to run again: every statement is idempotent.
--
-- Until this runs, the app keeps syncing everything it synced before and
-- simply holds the budget details on each device, queued for upload.

-- ------------------------------------------------------- budget detail rows
--
-- The `budget` table holds one total per sheet row per month. These two hold
-- the detail behind that total: the dated payments logged against a row, and
-- the dated changes to a typed amount. Without them in the cloud, a month
-- opened on a second device shows every total but none of what made it up.

create table if not exists public.budget_logs (
  id         text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  item_id    text not null,
  month      text not null check (month ~ '^\d{4}-\d{2}$'),
  amount     numeric not null check (amount >= 0),
  currency   text not null,
  timestamp  bigint not null,
  note       text,
  created_at timestamptz not null default now()
);

create index if not exists budget_logs_user_month_idx
  on public.budget_logs (user_id, month);

create table if not exists public.budget_changes (
  id         text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  item_id    text not null,
  month      text not null check (month ~ '^\d{4}-\d{2}$'),
  -- Signed: a correction downwards is a negative change.
  delta      numeric not null,
  currency   text not null,
  -- Null when the day is unknown (typed into a past month, copied forward).
  timestamp  bigint,
  note       text,
  created_at timestamptz not null default now()
);

create index if not exists budget_changes_user_month_idx
  on public.budget_changes (user_id, month);

alter table public.budget_logs    enable row level security;
alter table public.budget_changes enable row level security;

drop policy if exists "own budget logs" on public.budget_logs;
create policy "own budget logs" on public.budget_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own budget changes" on public.budget_changes;
create policy "own budget changes" on public.budget_changes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Make the new tables visible to the API immediately.
notify pgrst, 'reload schema';

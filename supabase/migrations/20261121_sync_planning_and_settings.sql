-- 2026-11-21: sync everything, instantly.
--
-- Run once in the Supabase SQL editor (Dashboard -> SQL -> New query).
-- Safe to run again: every statement is idempotent.
--
-- Two changes:
--
--  1. Cash accounts, debts, goals and the user's settings get tables. Until
--     now they lived only on the device they were typed on, so a bank balance
--     added on the web never reached the phone — and each device recorded a
--     different net worth for the same day.
--
--  2. Every synced table joins the `supabase_realtime` publication, so an
--     entry made on one device reaches the others within a second instead of
--     waiting for the next periodic pull.
--
-- Until this runs, the app keeps syncing what it synced before and holds the
-- new rows on each device, queued for upload.

-- -------------------------------------------------------------- cash accounts

create table if not exists public.cash_accounts (
  id                 text primary key,
  user_id            uuid not null references auth.users (id) on delete cascade,
  label              text not null,
  kind               text not null,
  balance            numeric not null,
  currency           text not null,
  as_of              bigint not null,
  liquid             boolean not null default true,
  exclude_from_zakat boolean not null default false,
  note               text,
  created_at         timestamptz not null default now()
);

create index if not exists cash_accounts_user_idx on public.cash_accounts (user_id);

-- ---------------------------------------------------------------- liabilities

create table if not exists public.liabilities (
  id                    text primary key,
  user_id               uuid not null references auth.users (id) on delete cascade,
  label                 text not null,
  balance               numeric not null check (balance >= 0),
  currency              text not null,
  as_of                 bigint not null,
  linked_item_id        text,
  annual_rate_percent   numeric,
  original_balance      numeric,
  deductible_from_zakat boolean not null default true,
  note                  text,
  created_at            timestamptz not null default now()
);

create index if not exists liabilities_user_idx on public.liabilities (user_id);

-- ---------------------------------------------------------------------- goals

create table if not exists public.goals (
  id            text primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  label         text not null,
  target_amount numeric not null check (target_amount >= 0),
  currency      text not null,
  target_date   bigint,
  saved         numeric not null default 0,
  -- Epoch ms, as the client stores it. `created_at` is the row's own stamp.
  created_ms    bigint not null,
  note          text,
  created_at    timestamptz not null default now()
);

create index if not exists goals_user_idx on public.goals (user_id);

-- ---------------------------------------------------------------- settings
--
-- One row per user. A JSON document rather than a column per field: the
-- settings shape grows with the app, and the client already merges a stored
-- object over its defaults, so an added field needs no migration.

create table if not exists public.user_settings (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null,
  updated_at bigint not null
);

-- ------------------------------------------------------- row-level security

alter table public.cash_accounts enable row level security;
alter table public.liabilities   enable row level security;
alter table public.goals         enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "own cash accounts" on public.cash_accounts;
create policy "own cash accounts" on public.cash_accounts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own liabilities" on public.liabilities;
create policy "own liabilities" on public.liabilities
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own goals" on public.goals;
create policy "own goals" on public.goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own settings" on public.user_settings;
create policy "own settings" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ------------------------------------------------------------------ realtime
--
-- Realtime still applies each table's RLS policy per subscriber, so joining
-- the publication exposes no row to anyone but its owner.

do $$
declare
  t text;
begin
  foreach t in array array[
    'transactions', 'snapshots', 'budget', 'budget_logs', 'budget_changes',
    'cash_accounts', 'liabilities', 'goals', 'user_settings'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Make the new tables visible to the API immediately.
notify pgrst, 'reload schema';

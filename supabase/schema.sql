-- AminFinance — Supabase schema
--
-- Mirrors the Dexie stores in client/src/lib/db/index.ts. Every table is
-- scoped by user_id and locked behind row-level security, so a user's rows
-- are unreachable from any session but their own.
--
-- Money is numeric, never float: 0.1 + 0.2 must equal 0.3 in a ledger.
-- Timestamps stay epoch-ms bigint to match the client types exactly, so no
-- conversion layer can drift between the browser and the database.

-- ---------------------------------------------------------------- transactions

create table if not exists public.transactions (
  id            text primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  symbol        text not null,
  asset_class   text not null check (asset_class in ('stock', 'crypto', 'commodity')),
  type          text not null check (type in ('buy', 'sell')),
  quantity      numeric not null check (quantity > 0),
  price         numeric not null check (price >= 0),
  fee           numeric not null default 0 check (fee >= 0),
  currency      text not null,
  timestamp     bigint not null,
  source        text not null check (source in ('manual', 'binance', 'csv')),
  external_id   text,
  notes         text,
  created_at    timestamptz not null default now()
);

-- The portfolio view loads one user's trades newest-first; this index is what
-- keeps that from scanning every row in the table.
create index if not exists transactions_user_time_idx
  on public.transactions (user_id, timestamp desc);

-- A Binance re-sync must not double-post fills it already imported. Partial,
-- because manual and CSV rows have no external id and would collide on null.
create unique index if not exists transactions_external_id_idx
  on public.transactions (user_id, external_id)
  where external_id is not null;

-- ------------------------------------------------------------------ snapshots

create table if not exists public.snapshots (
  user_id          uuid not null references auth.users (id) on delete cascade,
  timestamp        bigint not null,
  total_value      numeric not null,
  total_cost_basis numeric not null,
  primary key (user_id, timestamp)
);

-- --------------------------------------------------------------------- budget

create table if not exists public.budget (
  id         text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('income', 'expense', 'deduction')),
  category   text not null,
  amount     numeric not null check (amount >= 0),
  currency   text not null,
  timestamp  bigint not null,
  month      text not null check (month ~ '^\d{4}-\d{2}$'),
  recurring  boolean not null default false,
  item_id    text,
  label      text,
  note       text,
  created_at timestamptz not null default now()
);

-- The month view is the primary query, and it always filters by kind on top
-- of the month. One composite index serves both without either scanning.
create index if not exists budget_user_month_kind_idx
  on public.budget (user_id, month, kind);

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

-- ---------------------------------------------------------------- psx quotes
--
-- PSX prices the Android app reads from the exchange's public company pages,
-- which the hosted backend cannot reach. One row per user and symbol, the
-- newest price; every device values the portfolio from it.

create table if not exists public.psx_quotes (
  user_id        uuid not null references auth.users (id) on delete cascade,
  symbol         text not null,
  price          numeric not null check (price > 0),
  change         numeric not null default 0,
  change_percent numeric not null default 0,
  previous_close numeric,
  day_open       numeric,
  day_high       numeric,
  day_low        numeric,
  volume         numeric,
  currency       text not null default 'PKR',
  quoted_at      bigint not null,
  fetched_at     bigint not null,
  primary key (user_id, symbol)
);

-- ------------------------------------------------------- row-level security
--
-- Without these policies the anon key would read every user's rows. RLS is
-- the only thing standing between a browser-held key and the whole table.

alter table public.transactions enable row level security;
alter table public.snapshots    enable row level security;
alter table public.budget         enable row level security;
alter table public.budget_logs    enable row level security;
alter table public.budget_changes enable row level security;
alter table public.cash_accounts  enable row level security;
alter table public.liabilities    enable row level security;
alter table public.goals          enable row level security;
alter table public.user_settings  enable row level security;
alter table public.psx_quotes     enable row level security;

create policy "own transactions" on public.transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own snapshots" on public.snapshots
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own budget" on public.budget
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own budget logs" on public.budget_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own budget changes" on public.budget_changes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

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

drop policy if exists "own psx quotes" on public.psx_quotes;
create policy "own psx quotes" on public.psx_quotes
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
    'cash_accounts', 'liabilities', 'goals', 'user_settings', 'psx_quotes'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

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
    'cash_accounts', 'liabilities', 'goals', 'user_settings', 'psx_quotes'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

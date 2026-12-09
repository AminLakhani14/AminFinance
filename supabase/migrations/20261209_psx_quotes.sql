-- 2026-12-09: PSX prices collected by the phone.
--
-- Run once in the Supabase SQL editor (Dashboard -> SQL -> New query).
-- Safe to run again: every statement is idempotent.
--
-- The hosted backend can no longer price PSX stocks: TradingView answers it
-- with HTTP 403 and the exchange's own site does not answer hosted servers.
-- The Android app can read the exchange's public company pages from the
-- phone, so it saves each stock's latest price here, and every device — the
-- web app included — values the portfolio from the newest price it has.
--
-- One row per user and symbol, overwritten by each newer price.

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
  -- Epoch ms: when PSX says the price is from ("As of ...").
  quoted_at      bigint not null,
  -- Epoch ms: when the phone read it.
  fetched_at     bigint not null,
  primary key (user_id, symbol)
);

alter table public.psx_quotes enable row level security;

drop policy if exists "own psx quotes" on public.psx_quotes;
create policy "own psx quotes" on public.psx_quotes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- A price the phone saves reaches an open web page within a second.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'psx_quotes'
  ) then
    alter publication supabase_realtime add table public.psx_quotes;
  end if;
end $$;

notify pgrst, 'reload schema';

/**
 * The cloud half of persistence.
 *
 * Dexie stays the read path — `useLiveQuery` drives every view, and routing
 * reads through Postgres would trade instant local renders for a network
 * round trip on each one. This module is the write mirror and the puller:
 * local writes are echoed up, and a sign-in brings the cloud back down.
 *
 * Every function here is a no-op when the user is signed out, so the app runs
 * unchanged on local-only storage. That is what keeps cloud sync an addition
 * rather than a dependency — the failure mode of an expired token or a dead
 * network is a stale backup, never a blocked write.
 */
import type {
  Transaction,
  PortfolioSnapshot,
  BudgetEntry,
  BudgetLog,
  BudgetChange,
  CashAccount,
  Liability,
  Goal,
  Quote,
} from '@aminfinance/shared';
import { supabase } from './client';
import {
  fromTransaction,
  fromSnapshot,
  fromBudgetEntry,
  fromBudgetLog,
  fromBudgetChange,
  fromCashAccount,
  fromLiability,
  fromGoal,
  toTransaction,
  toSnapshot,
  toBudgetEntry,
  toBudgetLog,
  toBudgetChange,
  toCashAccount,
  toLiability,
  toGoal,
  fromPsxQuote,
  toPsxQuote,
  type PsxQuoteRow,
  type TransactionRow,
  type SnapshotRow,
  type BudgetRow,
  type BudgetLogRow,
  type BudgetChangeRow,
  type CashAccountRow,
  type LiabilityRow,
  type GoalRow,
  type UserSettingsRow,
} from './types';

/** Postgres refuses inserts past ~65k parameters; 500 rows stays well clear. */
const CHUNK = 500;

/**
 * The signed-in user's id, or null when signed out.
 *
 * Read from the in-memory session rather than `getUser()`, which makes a
 * network call — a mirrored write must not wait on one before touching the
 * local database.
 */
async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/**
 * A table the app knows about but the project's database does not have yet —
 * the migration in `supabase/migrations` has not been run.
 *
 * Thrown as its own type so sync can skip just that table and carry on with
 * the rest. Failing the whole reconcile would stop transactions and budget
 * totals syncing too, over a table they do not depend on.
 */
export class MissingTableError extends Error {
  constructor(readonly table: string) {
    super(`Table "${table}" does not exist yet — run the latest Supabase migration.`);
    this.name = 'MissingTableError';
  }
}

/** PostgREST's "not in the schema cache" and Postgres's "undefined table". */
function raise(table: string, error: { code?: string }): never {
  if (error.code === 'PGRST205' || error.code === '42P01') throw new MissingTableError(table);
  throw error;
}

async function* chunked<T>(rows: T[]) {
  for (let i = 0; i < rows.length; i += CHUNK) yield rows.slice(i, i + CHUNK);
}

// ------------------------------------------------------------------- push
//
// All upserts, never inserts. A mirror that failed mid-write and retried
// would hit duplicate keys on insert; upsert makes every push idempotent, so
// a retry costs nothing and a partial failure heals on the next one.

export async function pushTransactions(txs: Transaction[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || txs.length === 0) return;

  for await (const batch of chunked(txs.map((t) => fromTransaction(t, userId)))) {
    const { error } = await supabase.from('transactions').upsert(batch);
    if (error) throw error;
  }
}

export async function deleteTransactionsRemote(ids: string[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || ids.length === 0) return;

  for await (const batch of chunked(ids)) {
    const { error } = await supabase.from('transactions').delete().in('id', batch);
    if (error) throw error;
  }
}

export async function pushSnapshots(snapshots: PortfolioSnapshot[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || snapshots.length === 0) return;

  for await (const batch of chunked(snapshots.map((s) => fromSnapshot(s, userId)))) {
    const { error } = await supabase.from('snapshots').upsert(batch);
    if (error) throw error;
  }
}

export async function pushBudgetEntries(entries: BudgetEntry[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || entries.length === 0) return;

  for await (const batch of chunked(entries.map((e) => fromBudgetEntry(e, userId)))) {
    const { error } = await supabase.from('budget').upsert(batch);
    if (error) throw error;
  }
}

export async function deleteBudgetEntriesRemote(ids: string[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || ids.length === 0) return;

  for await (const batch of chunked(ids)) {
    const { error } = await supabase.from('budget').delete().in('id', batch);
    if (error) throw error;
  }
}

export async function pushBudgetLogs(logs: BudgetLog[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || logs.length === 0) return;

  for await (const batch of chunked(logs.map((l) => fromBudgetLog(l, userId)))) {
    const { error } = await supabase.from('budget_logs').upsert(batch);
    if (error) raise('budget_logs', error);
  }
}

export async function deleteBudgetLogsRemote(ids: string[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || ids.length === 0) return;

  for await (const batch of chunked(ids)) {
    const { error } = await supabase.from('budget_logs').delete().in('id', batch);
    if (error) raise('budget_logs', error);
  }
}

export async function pushBudgetChanges(changes: BudgetChange[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || changes.length === 0) return;

  for await (const batch of chunked(changes.map((c) => fromBudgetChange(c, userId)))) {
    const { error } = await supabase.from('budget_changes').upsert(batch);
    if (error) raise('budget_changes', error);
  }
}

export async function deleteBudgetChangesRemote(ids: string[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || ids.length === 0) return;

  for await (const batch of chunked(ids)) {
    const { error } = await supabase.from('budget_changes').delete().in('id', batch);
    if (error) raise('budget_changes', error);
  }
}

// Cash accounts, debts and goals: a handful of rows each, pushed and deleted
// by id exactly like the budget detail tables, and tolerant of a database
// that has not had their migration run yet.

type PlanningTable = 'cash_accounts' | 'liabilities' | 'goals';

async function upsertPlanning<T>(
  table: PlanningTable,
  items: T[],
  toRow: (item: T, userId: string) => CashAccountRow | LiabilityRow | GoalRow,
): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || items.length === 0) return;

  for await (const batch of chunked(items.map((item) => toRow(item, userId)))) {
    // The union of row types is narrowed per table by the caller; the client's
    // overloads cannot follow a table name held in a variable.
    const { error } = await supabase.from(table).upsert(batch as never);
    if (error) raise(table, error);
  }
}

async function deletePlanning(table: PlanningTable, ids: string[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || ids.length === 0) return;

  for await (const batch of chunked(ids)) {
    const { error } = await supabase.from(table).delete().in('id', batch);
    if (error) raise(table, error);
  }
}

export const pushCashAccounts = (rows: CashAccount[]) =>
  upsertPlanning('cash_accounts', rows, fromCashAccount);
export const deleteCashAccountsRemote = (ids: string[]) => deletePlanning('cash_accounts', ids);

export const pushLiabilities = (rows: Liability[]) =>
  upsertPlanning('liabilities', rows, fromLiability);
export const deleteLiabilitiesRemote = (ids: string[]) => deletePlanning('liabilities', ids);

export const pushGoals = (rows: Goal[]) => upsertPlanning('goals', rows, fromGoal);
export const deleteGoalsRemote = (ids: string[]) => deletePlanning('goals', ids);

/** Replace this user's settings document. */
export async function pushSettings(data: Record<string, unknown>, updatedAt: number): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase) return;

  const row: UserSettingsRow = { user_id: userId, data, updated_at: updatedAt };
  const { error } = await supabase.from('user_settings').upsert(row);
  if (error) raise('user_settings', error);
}

// ------------------------------------------------------------------- pull
//
// Paged explicitly. PostgREST caps a response at 1000 rows by default and
// returns the first page without complaint, so an unpaged read looks like a
// success while silently truncating years of history.

const PAGE = 1000;

async function fetchAll<Row>(
  table: 'transactions' | 'snapshots' | 'budget' | 'budget_logs' | 'budget_changes' | PlanningTable,
  // A stable order is what makes paging safe; tables without a `timestamp`
  // page by primary key instead.
  orderBy: 'timestamp' | 'id' = 'timestamp',
): Promise<Row[]> {
  if (!supabase) return [];

  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order(orderBy, { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) raise(table, error);
    if (!data || data.length === 0) break;

    rows.push(...(data as Row[]));
    if (data.length < PAGE) break;
  }
  return rows;
}

export async function pullTransactions(): Promise<Transaction[]> {
  return (await fetchAll<TransactionRow>('transactions')).map(toTransaction);
}

export async function pullSnapshots(): Promise<Array<PortfolioSnapshot & { id: number }>> {
  return (await fetchAll<SnapshotRow>('snapshots')).map(toSnapshot);
}

export async function pullBudgetEntries(): Promise<BudgetEntry[]> {
  return (await fetchAll<BudgetRow>('budget')).map(toBudgetEntry);
}

export async function pullBudgetLogs(): Promise<BudgetLog[]> {
  return (await fetchAll<BudgetLogRow>('budget_logs')).map(toBudgetLog);
}

export async function pullBudgetChanges(): Promise<BudgetChange[]> {
  return (await fetchAll<BudgetChangeRow>('budget_changes')).map(toBudgetChange);
}

export async function pullCashAccounts(): Promise<CashAccount[]> {
  return (await fetchAll<CashAccountRow>('cash_accounts', 'id')).map(toCashAccount);
}

export async function pullLiabilities(): Promise<Liability[]> {
  return (await fetchAll<LiabilityRow>('liabilities', 'id')).map(toLiability);
}

export async function pullGoals(): Promise<Goal[]> {
  return (await fetchAll<GoalRow>('goals', 'id')).map(toGoal);
}

// ------------------------------------------------------------- psx quotes
//
// Not part of sync: these are prices, not the user's entries. The phone
// writes the newest one per symbol; every device reads them (lib/quotes).

/** Every PSX price saved for this user, newest per symbol. */
export async function pullPsxQuotes(): Promise<Quote[]> {
  if (!supabase || !(await currentUserId())) return [];
  const { data, error } = await supabase.from('psx_quotes').select('*');
  if (error) raise('psx_quotes', error);
  return ((data ?? []) as PsxQuoteRow[]).map(toPsxQuote).filter((q) => q.price > 0);
}

/** Save the phone's latest PSX prices, one row per symbol. */
export async function pushPsxQuotes(quotes: Quote[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId || !supabase || quotes.length === 0) return;
  const fetchedAt = Date.now();
  const rows = quotes.map((q) => fromPsxQuote(q, userId, fetchedAt));
  const { error } = await supabase.from('psx_quotes').upsert(rows, { onConflict: 'user_id,symbol' });
  if (error) raise('psx_quotes', error);
}

/** This user's settings document, or null when none has been saved yet. */
export async function pullSettings(): Promise<{ data: Record<string, unknown>; updatedAt: number } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('user_settings').select('*').maybeSingle();
  if (error) raise('user_settings', error);
  if (!data) return null;
  const row = data as UserSettingsRow;
  return { data: row.data, updatedAt: Number(row.updated_at) };
}

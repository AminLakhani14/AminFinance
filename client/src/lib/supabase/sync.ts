/**
 * Keeping every device and the cloud in agreement, automatically.
 *
 * Three jobs, all running in the background once the user is signed in:
 *
 *  - **Flush**: local edits are pushed within a moment of being made (the
 *    outbox triggers it), and retried until the cloud confirms them.
 *  - **Live**: a Supabase Realtime subscription hears every change another
 *    device makes and pulls it within a second — a trade added on the phone
 *    appears on the open web page without anyone touching it.
 *  - **Pull**: the whole book is also reconciled on sign-in, whenever the app
 *    comes back to the foreground, and periodically while it is open. That is
 *    the safety net for anything Realtime missed while the socket was down.
 *
 * Everything the user enters is synced: trades, daily valuations, the budget
 * and its detail rows, cash accounts, debts, goals, and the settings that
 * change a number (see `SYNCED_SETTING_KEYS`).
 *
 * The merge is last-write-wins by row id, the right rule for one person on
 * several devices. Rows still waiting in this device's outbox are this
 * device's newest edits, so they are pushed first and never overwritten by
 * the pull. Everything else follows the cloud: a local row the cloud lacks
 * and the outbox does not hold was deleted elsewhere, and is dropped here.
 *
 * Tabs of the same app share one database, so only one of them syncs at a
 * time (see `withSyncLock`).
 */
import { useSyncExternalStore } from 'react';
import type { BudgetChange, BudgetLog, CashAccount, Goal, Liability } from '@aminfinance/shared';
import { db, syncLinkedDebts } from '@/lib/db';
import {
  dirtyEntries,
  dirtyIds,
  markDirty,
  pendingCount,
  settle,
  subscribeOutbox,
  type SyncedTable,
} from '@/lib/db/outbox';
import { store } from '@/app/store';
import {
  DEFAULT_SYNCED_SETTINGS,
  SYNCED_SETTING_KEYS,
  applySyncedSettings,
  syncedSettingsOf,
  type SyncedSettings,
} from '@/features/settings/settingsSlice';
import {
  pullTransactions,
  pullSnapshots,
  pullBudgetEntries,
  pushTransactions,
  pushBudgetEntries,
  pushSnapshots,
  deleteTransactionsRemote,
  deleteBudgetEntriesRemote,
  pullBudgetLogs,
  pullBudgetChanges,
  pushBudgetLogs,
  pushBudgetChanges,
  deleteBudgetLogsRemote,
  deleteBudgetChangesRemote,
  pullCashAccounts,
  pushCashAccounts,
  deleteCashAccountsRemote,
  pullLiabilities,
  pushLiabilities,
  deleteLiabilitiesRemote,
  pullGoals,
  pushGoals,
  deleteGoalsRemote,
  pullSettings,
  pushSettings,
  MissingTableError,
} from './cloud';
import { supabase } from './client';

interface SyncCounts {
  transactions: number;
  snapshots: number;
  budget: number;
  /** Logged payments and recorded changes — the detail behind budget totals. */
  budgetDetails: number;
  /** Cash accounts, debts and goals. */
  planning: number;
}

export interface SyncResult {
  pulled: SyncCounts;
  pushed: SyncCounts;
}

async function signedInUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

// ------------------------------------------------------------ echo filter
//
// Every push this device makes comes straight back over Realtime. Pulling
// the whole book in answer to our own write would be pure waste — and while
// typing into the budget sheet it would happen every second — so the keys of
// rows we just wrote are remembered briefly and their events ignored.

const ECHO_TTL_MS = 15_000;
const recentWrites = new Map<string, number>();

function noteWrites(cloudTable: string, keys: Array<string | number>): void {
  const until = Date.now() + ECHO_TTL_MS;
  for (const key of keys) recentWrites.set(`${cloudTable}:${key}`, until);
}

function isOwnEcho(cloudTable: string, key: string): boolean {
  const now = Date.now();
  for (const [k, until] of recentWrites) if (until < now) recentWrites.delete(k);
  return recentWrites.has(`${cloudTable}:${key}`);
}

// ------------------------------------------------------- id-keyed tables
//
// Budget detail rows, cash accounts, debts and goals all follow the same
// rules — outbox first, last-write-wins by id, a local row the cloud lacks
// kept only while the outbox holds it — through one shared path, because they
// differ only in their row type.

interface RowTable<T extends { id: string }> {
  name: Extract<SyncedTable, 'budgetLogs' | 'budgetChanges' | 'cash' | 'liabilities' | 'goals'>;
  cloud: string;
  bulkGet: (ids: string[]) => Promise<Array<T | undefined>>;
  all: () => Promise<T[]>;
  bulkPut: (rows: T[]) => Promise<unknown>;
  bulkDelete: (ids: string[]) => Promise<unknown>;
  push: (rows: T[]) => Promise<void>;
  remove: (ids: string[]) => Promise<void>;
  pull: () => Promise<T[]>;
}

const BUDGET_LOGS: RowTable<BudgetLog> = {
  name: 'budgetLogs',
  cloud: 'budget_logs',
  bulkGet: (ids) => db.budgetLogs.bulkGet(ids),
  all: () => db.budgetLogs.toArray(),
  bulkPut: (rows) => db.budgetLogs.bulkPut(rows),
  bulkDelete: (ids) => db.budgetLogs.bulkDelete(ids),
  push: pushBudgetLogs,
  remove: deleteBudgetLogsRemote,
  pull: pullBudgetLogs,
};

const BUDGET_CHANGES: RowTable<BudgetChange> = {
  name: 'budgetChanges',
  cloud: 'budget_changes',
  bulkGet: (ids) => db.budgetChanges.bulkGet(ids),
  all: () => db.budgetChanges.toArray(),
  bulkPut: (rows) => db.budgetChanges.bulkPut(rows),
  bulkDelete: (ids) => db.budgetChanges.bulkDelete(ids),
  push: pushBudgetChanges,
  remove: deleteBudgetChangesRemote,
  pull: pullBudgetChanges,
};

const CASH: RowTable<CashAccount> = {
  name: 'cash',
  cloud: 'cash_accounts',
  bulkGet: (ids) => db.cash.bulkGet(ids),
  all: () => db.cash.toArray(),
  bulkPut: (rows) => db.cash.bulkPut(rows),
  bulkDelete: (ids) => db.cash.bulkDelete(ids),
  push: pushCashAccounts,
  remove: deleteCashAccountsRemote,
  pull: pullCashAccounts,
};

const LIABILITIES: RowTable<Liability> = {
  name: 'liabilities',
  cloud: 'liabilities',
  bulkGet: (ids) => db.liabilities.bulkGet(ids),
  all: () => db.liabilities.toArray(),
  bulkPut: (rows) => db.liabilities.bulkPut(rows),
  bulkDelete: (ids) => db.liabilities.bulkDelete(ids),
  push: pushLiabilities,
  remove: deleteLiabilitiesRemote,
  pull: pullLiabilities,
};

const GOALS: RowTable<Goal> = {
  name: 'goals',
  cloud: 'goals',
  bulkGet: (ids) => db.goals.bulkGet(ids),
  all: () => db.goals.toArray(),
  bulkPut: (rows) => db.goals.bulkPut(rows),
  bulkDelete: (ids) => db.goals.bulkDelete(ids),
  push: pushGoals,
  remove: deleteGoalsRemote,
  pull: pullGoals,
};

const warnedMissing = new Set<string>();

/**
 * Run a step against a newer table, tolerating a database that predates it.
 *
 * Until the migration is applied the step is skipped — its rows stay in the
 * outbox, queued — and every other table keeps syncing. Returns null when
 * skipped.
 */
async function ifTableExists<R>(step: () => Promise<R>): Promise<R | null> {
  try {
    return await step();
  } catch (error) {
    if (!(error instanceof MissingTableError)) throw error;
    if (!warnedMissing.has(error.table)) {
      warnedMissing.add(error.table);
      console.warn(`[sync] ${error.message} Its rows stay on this device until then.`);
    }
    return null;
  }
}

async function flushRows<T extends { id: string }>(table: RowTable<T>): Promise<void> {
  const pending = dirtyEntries(table.name);
  if (pending.length === 0) return;

  const rows = await table.bulkGet(pending.map(([id]) => id));
  const present = rows.filter((row): row is T => row !== undefined);
  const gone = pending.filter((_, i) => rows[i] === undefined).map(([id]) => id);

  noteWrites(table.cloud, pending.map(([id]) => id));
  const done = await ifTableExists(async () => {
    await table.push(present);
    await table.remove(gone);
    return true;
  });
  if (!done) return;

  settle(table.name, pending);
}

/** Pull, merge and backfill one id-keyed table. Returns [pulled, pushed]. */
async function reconcileRows<T extends { id: string }>(table: RowTable<T>): Promise<[number, number]> {
  const cloud = await ifTableExists(table.pull);
  if (cloud === null) return [0, 0];

  const local = await table.all();
  const cloudIds = new Set(cloud.map((r) => r.id));
  const { deletedElsewhere, toPush } = partitionLocalOnly(local, cloudIds, dirtyIds(table.name));

  noteWrites(table.cloud, toPush.map((r) => r.id));
  await table.push(toPush);

  // Re-read the outbox: an edit made while the pull was in flight, in this
  // tab or another, must neither be deleted nor overwritten by the cloud copy.
  const dirty = dirtyIds(table.name);
  const toDelete = deletedElsewhere.filter((id) => !dirty.has(id));
  if (toDelete.length > 0) await table.bulkDelete(toDelete);
  await table.bulkPut(cloud.filter((r) => !dirty.has(r.id)));

  return [cloud.length, toPush.length];
}

// --------------------------------------------------------------- settings
//
// One document per user. Local edits mark it dirty (see `trackSettings`);
// the flusher pushes the whole synced subset; a pull adopts the cloud copy
// unless this device has an edit still waiting to go up.

const SETTINGS_ID = 'me';
const settingsAdoptedKey = (userId: string) => `aminfinance:settings-adopted:${userId}:v1`;

/** Set while a cloud copy is being applied, so it is not echoed back as a local edit. */
let applyingRemote = false;

/** JSON with sorted keys, so two equal settings objects always compare equal. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

function localSettings(): SyncedSettings {
  return syncedSettingsOf(store.getState().settings);
}

function applySettings(data: Record<string, unknown>): void {
  applyingRemote = true;
  try {
    store.dispatch(applySyncedSettings(data));
  } finally {
    applyingRemote = false;
  }
}

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Without storage the merge below just runs again next time — harmless.
  }
}

/**
 * The first time this device meets the cloud copy, merge instead of adopting.
 *
 * Settings were device-only until now, so the web may hold the real zakat and
 * tax choices while the phone holds defaults — or the other way round. Taking
 * the cloud copy wholesale would let whichever device synced first erase the
 * other's choices. Per setting, the cloud wins unless it is still at the
 * default and this device is not; starred markets are combined.
 */
function mergeFirstContact(cloud: Record<string, unknown>, local: SyncedSettings): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  for (const key of SYNCED_SETTING_KEYS) {
    const cloudValue = key in cloud ? cloud[key] : DEFAULT_SYNCED_SETTINGS[key];
    const cloudIsDefault = stableJson(cloudValue) === stableJson(DEFAULT_SYNCED_SETTINGS[key]);
    const localIsDefault = stableJson(local[key]) === stableJson(DEFAULT_SYNCED_SETTINGS[key]);
    merged[key] = cloudIsDefault && !localIsDefault ? local[key] : cloudValue;
  }
  const cloudFavorites = Array.isArray(cloud.marketFavorites) ? (cloud.marketFavorites as string[]) : [];
  merged.marketFavorites = [...new Set([...cloudFavorites, ...local.marketFavorites])].sort();
  return merged;
}

async function flushSettings(): Promise<void> {
  const pending = dirtyEntries('settings');
  if (pending.length === 0) return;

  noteWrites('user_settings', [SETTINGS_ID]);
  const done = await ifTableExists(async () => {
    await pushSettings(localSettings() as unknown as Record<string, unknown>, Date.now());
    return true;
  });
  if (done) settle('settings', pending);
}

async function reconcileSettings(userId: string): Promise<void> {
  const cloud = await ifTableExists(async () => ({ doc: await pullSettings() }));
  if (cloud === null) return;

  // An edit made here is newer than whatever the cloud holds; the next flush
  // sends it.
  if (dirtyIds('settings').size > 0) return;

  const local = localSettings();
  const adopted = readFlag(settingsAdoptedKey(userId));

  if (!cloud.doc) {
    // Nothing saved yet. Seed the cloud from this device, unless it holds
    // only defaults — then another device's real choices should win.
    // The first-contact flag is left unset: if another device seeds the cloud
    // first, this one should still merge with it rather than adopt it.
    if (stableJson(local) !== stableJson(DEFAULT_SYNCED_SETTINGS)) {
      markDirty('settings', [SETTINGS_ID]);
    }
    return;
  }

  const incoming = adopted ? cloud.doc.data : mergeFirstContact(cloud.doc.data, local);
  if (stableJson({ ...local, ...incoming }) !== stableJson(local)) applySettings(incoming);

  // The merge kept something the cloud lacked; send the combined copy up.
  if (!adopted && stableJson(incoming) !== stableJson(cloud.doc.data)) {
    markDirty('settings', [SETTINGS_ID]);
  }
  writeFlag(settingsAdoptedKey(userId));
}

/** Mark the settings document dirty whenever a synced setting changes locally. */
function trackSettings(): () => void {
  let previous = localSettings();
  return store.subscribe(() => {
    const next = localSettings();
    if (SYNCED_SETTING_KEYS.every((key) => next[key] === previous[key])) return;
    previous = next;
    if (!applyingRemote) markDirty('settings', [SETTINGS_ID]);
  });
}

// ------------------------------------------------------------------- flush

/**
 * Run every step, even when one fails, then report the first failure.
 *
 * Without this, one row the cloud refuses would stop every table behind it
 * from uploading — and, because a reconcile flushes before it pulls, stop
 * this device from ever seeing another device's changes again.
 */
async function runAll(steps: Array<() => Promise<unknown>>): Promise<void> {
  let firstError: unknown = null;
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      console.warn('[sync] step failed', error);
      firstError ??= error;
    }
  }
  if (firstError !== null) throw firstError;
}

/**
 * Push every row waiting in the outbox.
 *
 * Reads each row as it is *now*: a row edited three times is pushed once, and
 * a row that no longer exists locally is deleted from the cloud.
 */
async function flushOutbox(): Promise<void> {
  await runAll([
    async () => {
      const tx = dirtyEntries('transactions');
      if (tx.length === 0) return;
      const rows = await db.transactions.bulkGet(tx.map(([id]) => id));
      const present = rows.filter((row) => row !== undefined);
      const gone = tx.filter((_, i) => rows[i] === undefined).map(([id]) => id);
      noteWrites('transactions', tx.map(([id]) => id));
      await pushTransactions(present);
      await deleteTransactionsRemote(gone);
      settle('transactions', tx);
    },
    async () => {
      const budget = dirtyEntries('budget');
      if (budget.length === 0) return;
      const rows = await db.budget.bulkGet(budget.map(([id]) => id));
      const present = rows.filter((row) => row !== undefined);
      const gone = budget.filter((_, i) => rows[i] === undefined).map(([id]) => id);
      noteWrites('budget', budget.map(([id]) => id));
      await pushBudgetEntries(present);
      await deleteBudgetEntriesRemote(gone);
      settle('budget', budget);
    },
    async () => {
      const snaps = dirtyEntries('snapshots');
      if (snaps.length === 0) return;
      const rows = await db.snapshots.bulkGet(snaps.map(([id]) => Number(id)));
      noteWrites('snapshots', snaps.map(([id]) => id));
      await pushSnapshots(rows.filter((row) => row !== undefined));
      settle('snapshots', snaps);
    },
    () => flushRows(BUDGET_LOGS),
    () => flushRows(BUDGET_CHANGES),
    () => flushRows(CASH),
    () => flushRows(LIABILITIES),
    () => flushRows(GOALS),
    flushSettings,
  ]);
}

// -------------------------------------------------------------------- pull

/**
 * Split local rows the cloud lacks into "deleted elsewhere" and "new here".
 *
 * Every local write marks its row in the outbox before it can reach the
 * cloud, so a local-only row the outbox does not hold is not a pending edit:
 * it was deleted on another device or in another tab, and is dropped. Only
 * an outbox row is this device's to upload.
 *
 * This used to upload any local-only row the device did not remember the
 * cloud holding. A device with a stale or empty memory — a second tab, a
 * phone opened after weeks — then pushed back cash accounts and trades that
 * had been deleted or replaced, and the totals were counted twice.
 */
function partitionLocalOnly<T extends { id: string }>(
  local: T[],
  cloudIds: Set<string>,
  dirty: Set<string>,
) {
  const deletedElsewhere: string[] = [];
  const toPush: T[] = [];
  for (const row of local) {
    if (cloudIds.has(row.id)) continue;
    if (dirty.has(row.id)) toPush.push(row);
    else deletedElsewhere.push(row.id);
  }
  return { deletedElsewhere, toPush };
}

async function reconcile(userId: string): Promise<SyncResult> {
  // This device's pending edits go first, so the pull below sees them. A
  // failure here does not stop the pull: rows still in the outbox are
  // protected from being overwritten, and the error is reported afterwards
  // so the runner retries the upload.
  let flushError: unknown = null;
  await flushOutbox().catch((error: unknown) => {
    flushError = error;
  });

  const [cloudTxs, cloudSnaps, cloudBudget] = await Promise.all([
    pullTransactions(),
    pullSnapshots(),
    pullBudgetEntries(),
  ]);
  const [localTxs, localSnaps, localBudget] = await Promise.all([
    db.transactions.toArray(),
    db.snapshots.toArray(),
    db.budget.toArray(),
  ]);

  // Edits made while the pull was in flight: local wins, the flusher sends them.
  const dirtyTx = dirtyIds('transactions');
  const dirtyBudget = dirtyIds('budget');
  const dirtySnaps = dirtyIds('snapshots');

  const cloudTxIds = new Set(cloudTxs.map((t) => t.id));
  const cloudBudgetIds = new Set(cloudBudget.map((e) => e.id));
  const cloudSnapTimes = new Set(cloudSnaps.map((s) => s.timestamp));

  const txs = partitionLocalOnly(localTxs, cloudTxIds, dirtyTx);
  const budget = partitionLocalOnly(localBudget, cloudBudgetIds, dirtyBudget);
  const snapsToPush = localSnaps.filter((s) => !cloudSnapTimes.has(s.timestamp));

  noteWrites('transactions', txs.toPush.map((t) => t.id));
  noteWrites('budget', budget.toPush.map((e) => e.id));
  noteWrites('snapshots', snapsToPush.map((s) => s.timestamp));
  await Promise.all([
    pushTransactions(txs.toPush),
    pushBudgetEntries(budget.toPush),
    pushSnapshots(snapsToPush),
  ]);

  // `bulkPut`, not `bulkAdd`: a row present in both stores is overwritten by
  // the cloud copy, unless this device has a newer edit still in its outbox.
  await db.transaction('rw', db.transactions, db.snapshots, db.budget, async () => {
    // Re-read the outbox: an edit made in any tab while the pull was in
    // flight must neither be deleted nor overwritten by the cloud copy.
    const nowDirtyTx = dirtyIds('transactions');
    const nowDirtyBudget = dirtyIds('budget');
    const nowDirtySnaps = dirtyIds('snapshots');
    const txGone = txs.deletedElsewhere.filter((id) => !nowDirtyTx.has(id));
    const budgetGone = budget.deletedElsewhere.filter((id) => !nowDirtyBudget.has(id));
    if (txGone.length > 0) await db.transactions.bulkDelete(txGone);
    if (budgetGone.length > 0) await db.budget.bulkDelete(budgetGone);
    await db.transactions.bulkPut(cloudTxs.filter((t) => !nowDirtyTx.has(t.id)));
    await db.budget.bulkPut(cloudBudget.filter((e) => !nowDirtyBudget.has(e.id)));
    await db.snapshots.bulkPut(cloudSnaps.filter((s) => !nowDirtySnaps.has(String(s.timestamp))));
  });

  const [details, planning] = await Promise.all([
    Promise.all([reconcileRows(BUDGET_LOGS), reconcileRows(BUDGET_CHANGES)]),
    Promise.all([reconcileRows(CASH), reconcileRows(LIABILITIES), reconcileRows(GOALS)]),
    reconcileSettings(userId),
  ]);

  // Debt repayments are derived, not synced: a pulled debt or budget row is
  // re-applied here so every device lands on the same balance.
  await syncLinkedDebts().catch(() => undefined);

  if (flushError !== null) throw flushError;

  const sum = (pairs: Array<[number, number]>, i: 0 | 1) => pairs.reduce((n, p) => n + p[i], 0);
  return {
    pulled: {
      transactions: cloudTxs.length,
      snapshots: cloudSnaps.length,
      budget: cloudBudget.length,
      budgetDetails: sum(details, 0),
      planning: sum(planning, 0),
    },
    pushed: {
      transactions: txs.toPush.length,
      snapshots: snapsToPush.length,
      budget: budget.toPush.length,
      budgetDetails: sum(details, 1),
      planning: sum(planning, 1),
    },
  };
}

// ------------------------------------------------------------ status store

export interface SyncStatus {
  /** A pull or flush is running right now. */
  syncing: boolean;
  /** When the last full reconcile finished, or null if none has this session. */
  lastSyncedAt: number | null;
  /** The last failure, cleared by the next success. */
  lastError: string | null;
  /** Local changes not yet confirmed by the cloud. */
  pending: number;
  /** Whether the Realtime channel is connected, so changes arrive instantly. */
  live: boolean;
}

let status: SyncStatus = {
  syncing: false,
  lastSyncedAt: null,
  lastError: null,
  pending: pendingCount(),
  live: false,
};
const statusListeners = new Set<() => void>();

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  statusListeners.forEach((listener) => listener());
}

function subscribeStatus(listener: () => void) {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeStatus, () => status);
}

subscribeOutbox(() => setStatus({ pending: pendingCount() }));

// -------------------------------------------------------------- the runner
//
// One job at a time. A request that arrives while a job runs is remembered and
// run afterwards, so a burst of edits during a pull costs one extra flush, not
// one per edit, and two jobs never interleave their reads and writes.

type Job = 'flush' | 'full';

let running: Promise<unknown> | null = null;
let queued: Job | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
const RETRY_MS = 15_000;

function describe(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Run sync work while holding a lock every tab of the app respects.
 *
 * Tabs share one IndexedDB. Two of them reconciling at once interleave their
 * reads and writes the way two jobs in one tab never do: one tab pulls,
 * another deletes and pushes, and the first then writes its stale cloud copy
 * back over the delete. Browsers without the Web Locks API just run the work.
 */
function withSyncLock<T>(work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) return work();
  return locks.request('aminfinance:sync', work) as Promise<T>;
}

async function runJob(job: Job): Promise<SyncResult | null> {
  const userId = await signedInUserId();
  if (!userId) return null;

  setStatus({ syncing: true });
  try {
    const result = await withSyncLock(async () =>
      job === 'full' ? await reconcile(userId) : (await flushOutbox(), null),
    );
    setStatus(job === 'full' ? { lastSyncedAt: Date.now(), lastError: null } : { lastError: null });
    return result;
  } catch (error) {
    setStatus({ lastError: describe(error) });
    throw error;
  } finally {
    setStatus({ syncing: false });
  }
}

/** Run a job once nothing else is running, then start whatever queued up. */
async function exclusive(job: Job): Promise<SyncResult | null> {
  while (running) await running.catch(() => undefined);
  clearTimeout(retryTimer);
  const work = runJob(job);
  running = work;
  try {
    return await work;
  } finally {
    running = null;
    const next = queued;
    queued = null;
    if (next) schedule(next);
  }
}

/** Fire-and-forget: run now, or once the current job finishes. Retries on failure. */
function schedule(job: Job): void {
  if (running) {
    if (queued !== 'full') queued = job;
    return;
  }
  exclusive(job).catch((error: unknown) => {
    // Offline or the cloud hiccupped: try again on our own.
    console.warn(`[sync] ${job} failed; retrying shortly`, error);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => schedule(job), RETRY_MS);
  });
}

/**
 * Reconcile now and report what moved. Used for the first sync on a device
 * with no local data, where the app waits for it before rendering.
 */
export async function syncAll(): Promise<SyncResult> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const result = await exclusive('full');
  if (!result) throw new Error('Not signed in.');
  return result;
}

// ------------------------------------------------------------ auto-sync

/** Fallback pull while the app is open and visible, for anything Realtime missed. */
const PULL_INTERVAL_MS = 45_000;
/** Don't re-pull on every quick app switch. */
const FOCUS_MIN_GAP_MS = 5_000;
/** Let a burst of keystrokes settle into one push. */
const FLUSH_DEBOUNCE_MS = 600;
/** Collapse a burst of remote changes (a bulk import elsewhere) into one pull. */
const REMOTE_DEBOUNCE_MS = 500;

const REALTIME_TABLES = [
  'transactions',
  'snapshots',
  'budget',
  'budget_logs',
  'budget_changes',
  'cash_accounts',
  'liabilities',
  'goals',
  'user_settings',
] as const;

/** The key a Realtime event's row is identified by, matching `noteWrites`. */
function eventKey(table: string, row: Record<string, unknown> | undefined): string | null {
  if (!row) return null;
  if (table === 'user_settings') return SETTINGS_ID;
  if (table === 'snapshots') return row.timestamp == null ? null : String(row.timestamp);
  return row.id == null ? null : String(row.id);
}

/**
 * Listen for changes made on other devices.
 *
 * Realtime applies each table's RLS policy per subscriber, so only this
 * user's rows arrive. The event itself is only a doorbell — the pull it
 * triggers goes through the same merge as every other sync, so the outbox
 * and delete rules hold no matter what the event carried.
 */
function subscribeRealtime(onRemoteChange: () => void): () => void {
  if (!supabase) return () => undefined;
  const client = supabase;

  const channel = client.channel(`sync-${crypto.randomUUID()}`);
  for (const table of REALTIME_TABLES) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
      const row =
        payload.new && Object.keys(payload.new).length > 0
          ? (payload.new as Record<string, unknown>)
          : (payload.old as Record<string, unknown> | undefined);
      const key = eventKey(table, row);
      if (key !== null && isOwnEcho(table, key)) return;
      onRemoteChange();
    });
  }
  channel.subscribe((state) => {
    const live = state === 'SUBSCRIBED';
    setStatus({ live });
    // (Re)connected: catch up on anything that changed while the socket was
    // down — the phone was asleep, the laptop lost Wi-Fi.
    if (live) onRemoteChange();
  });

  return () => {
    setStatus({ live: false });
    void client.removeChannel(channel);
  };
}

/**
 * Start syncing in the background for the signed-in user. Returns a stop
 * function, called on sign-out.
 */
export function startAutoSync(options: { initialPull: boolean }): () => void {
  if (!supabase) return () => undefined;

  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let remoteTimer: ReturnType<typeof setTimeout> | undefined;
  const visible = () => document.visibilityState === 'visible';

  const pullIfStale = () => {
    if (!visible()) return;
    const last = status.lastSyncedAt ?? 0;
    if (Date.now() - last >= FOCUS_MIN_GAP_MS) schedule('full');
  };

  const stopSettings = trackSettings();

  const stopOutbox = subscribeOutbox(() => {
    clearTimeout(flushTimer);
    if (pendingCount() > 0) flushTimer = setTimeout(() => schedule('flush'), FLUSH_DEBOUNCE_MS);
  });

  const stopRealtime = subscribeRealtime(() => {
    clearTimeout(remoteTimer);
    remoteTimer = setTimeout(() => schedule('full'), REMOTE_DEBOUNCE_MS);
  });

  const interval = setInterval(() => {
    if (visible()) schedule('full');
  }, PULL_INTERVAL_MS);

  const onVisibility = () => pullIfStale();
  const onOnline = () => schedule('full');
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onVisibility);
  window.addEventListener('online', onOnline);

  if (options.initialPull) schedule('full');
  else if (pendingCount() > 0) schedule('flush');

  return () => {
    stopSettings();
    stopOutbox();
    stopRealtime();
    clearTimeout(flushTimer);
    clearTimeout(remoteTimer);
    clearTimeout(retryTimer);
    clearInterval(interval);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', onVisibility);
    window.removeEventListener('online', onOnline);
  };
}

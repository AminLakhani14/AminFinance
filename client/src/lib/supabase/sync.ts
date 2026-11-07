/**
 * Keeping this device and the cloud in agreement, automatically.
 *
 * Two jobs, both running in the background once the user is signed in:
 *
 *  - **Flush**: local edits are pushed within a moment of being made (the
 *    outbox triggers it), and retried until the cloud confirms them.
 *  - **Pull**: the whole book is reconciled on sign-in, whenever the app comes
 *    back to the foreground, and every minute while it is open â€” so an entry
 *    typed on the laptop shows up on the phone without anyone pressing "Sync".
 *
 * The merge is last-write-wins by row id, the right rule for one person on
 * several devices. Rows still waiting in this device's outbox are this
 * device's newest edits, so they are pushed first and never overwritten by
 * the pull.
 */
import { useSyncExternalStore } from 'react';
import type { BudgetChange, BudgetLog } from '@aminfinance/shared';
import { db } from '@/lib/db';
import {
  dirtyEntries,
  dirtyIds,
  knownInCloud,
  pendingCount,
  setKnownInCloud,
  settle,
  subscribeOutbox,
  updateKnownInCloud,
  type SyncedTable,
} from '@/lib/db/outbox';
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
  MissingTableError,
} from './cloud';
import { supabase } from './client';

interface SyncCounts {
  transactions: number;
  snapshots: number;
  budget: number;
  /** Logged payments and recorded changes — the detail behind budget totals. */
  budgetDetails: number;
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

// ---------------------------------------------------------- detail tables
//
// The rows behind each budget total: payments logged against a sheet row,
// and dated changes to a typed amount. They follow the same rules as the
// tables above — outbox first, last-write-wins by id, "known in cloud" to
// tell a remote delete from a local add — through one shared path, because
// the two tables differ only in their row type.

interface DetailTable<T extends { id: string }> {
  name: Extract<SyncedTable, 'budgetLogs' | 'budgetChanges'>;
  bulkGet: (ids: string[]) => Promise<Array<T | undefined>>;
  all: () => Promise<T[]>;
  bulkPut: (rows: T[]) => Promise<unknown>;
  bulkDelete: (ids: string[]) => Promise<unknown>;
  push: (rows: T[]) => Promise<void>;
  remove: (ids: string[]) => Promise<void>;
  pull: () => Promise<T[]>;
}

const BUDGET_LOGS: DetailTable<BudgetLog> = {
  name: 'budgetLogs',
  bulkGet: (ids) => db.budgetLogs.bulkGet(ids),
  all: () => db.budgetLogs.toArray(),
  bulkPut: (rows) => db.budgetLogs.bulkPut(rows),
  bulkDelete: (ids) => db.budgetLogs.bulkDelete(ids),
  push: pushBudgetLogs,
  remove: deleteBudgetLogsRemote,
  pull: pullBudgetLogs,
};

const BUDGET_CHANGES: DetailTable<BudgetChange> = {
  name: 'budgetChanges',
  bulkGet: (ids) => db.budgetChanges.bulkGet(ids),
  all: () => db.budgetChanges.toArray(),
  bulkPut: (rows) => db.budgetChanges.bulkPut(rows),
  bulkDelete: (ids) => db.budgetChanges.bulkDelete(ids),
  push: pushBudgetChanges,
  remove: deleteBudgetChangesRemote,
  pull: pullBudgetChanges,
};

const warnedMissing = new Set<string>();

/**
 * Run a detail-table step, tolerating a database that predates the table.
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

async function flushDetail<T extends { id: string }>(userId: string, table: DetailTable<T>): Promise<void> {
  const pending = dirtyEntries(table.name);
  if (pending.length === 0) return;

  const rows = await table.bulkGet(pending.map(([id]) => id));
  const present = rows.filter((row): row is T => row !== undefined);
  const gone = pending.filter((_, i) => rows[i] === undefined).map(([id]) => id);

  const done = await ifTableExists(async () => {
    await table.push(present);
    await table.remove(gone);
    return true;
  });
  if (!done) return;

  updateKnownInCloud(userId, table.name, present.map((r) => r.id), gone);
  settle(table.name, pending);
}

/** Pull, merge and backfill one detail table. Returns [pulled, pushed]. */
async function reconcileDetail<T extends { id: string }>(
  userId: string,
  table: DetailTable<T>,
): Promise<[number, number]> {
  const cloud = await ifTableExists(table.pull);
  if (cloud === null) return [0, 0];

  const local = await table.all();
  const dirty = dirtyIds(table.name);
  const cloudIds = new Set(cloud.map((r) => r.id));

  // First run after the migration: nothing is "known in cloud" yet, so every
  // local row counts as new here and is uploaded. That backfill is what
  // recovers details that so far lived only on the device they were typed on.
  const { deletedElsewhere, toPush } = partitionLocalOnly(
    local,
    cloudIds,
    knownInCloud(userId, table.name),
    dirty,
  );

  await table.push(toPush);
  if (deletedElsewhere.length > 0) await table.bulkDelete(deletedElsewhere);
  await table.bulkPut(cloud.filter((r) => !dirty.has(r.id)));

  setKnownInCloud(userId, table.name, [...cloudIds, ...toPush.map((r) => r.id)]);
  return [cloud.length, toPush.length];
}

// ------------------------------------------------------------------- flush

/**
 * Push every row waiting in the outbox.
 *
 * Reads each row as it is *now*: a row edited three times is pushed once, and
 * a row that no longer exists locally is deleted from the cloud.
 */
async function flushOutbox(userId: string): Promise<void> {
  const tx = dirtyEntries('transactions');
  if (tx.length > 0) {
    const rows = await db.transactions.bulkGet(tx.map(([id]) => id));
    const present = rows.filter((row) => row !== undefined);
    const gone = tx.filter((_, i) => rows[i] === undefined).map(([id]) => id);
    await pushTransactions(present);
    await deleteTransactionsRemote(gone);
    updateKnownInCloud(userId, 'transactions', present.map((t) => t.id), gone);
    settle('transactions', tx);
  }

  const budget = dirtyEntries('budget');
  if (budget.length > 0) {
    const rows = await db.budget.bulkGet(budget.map(([id]) => id));
    const present = rows.filter((row) => row !== undefined);
    const gone = budget.filter((_, i) => rows[i] === undefined).map(([id]) => id);
    await pushBudgetEntries(present);
    await deleteBudgetEntriesRemote(gone);
    updateKnownInCloud(userId, 'budget', present.map((e) => e.id), gone);
    settle('budget', budget);
  }

  const snaps = dirtyEntries('snapshots');
  if (snaps.length > 0) {
    const rows = await db.snapshots.bulkGet(snaps.map(([id]) => Number(id)));
    await pushSnapshots(rows.filter((row) => row !== undefined));
    settle('snapshots', snaps);
  }

  await flushDetail(userId, BUDGET_LOGS);
  await flushDetail(userId, BUDGET_CHANGES);
}

// -------------------------------------------------------------------- pull

/**
 * Split local rows the cloud lacks into "deleted elsewhere" and "new here".
 *
 * A row the cloud once held and no longer does was deleted on another
 * device. A row it never held is this device's to upload.
 */
function partitionLocalOnly<T extends { id: string }>(
  local: T[],
  cloudIds: Set<string>,
  known: Set<string>,
  dirty: Set<string>,
) {
  const deletedElsewhere: string[] = [];
  const toPush: T[] = [];
  for (const row of local) {
    if (cloudIds.has(row.id)) continue;
    if (known.has(row.id) && !dirty.has(row.id)) deletedElsewhere.push(row.id);
    else toPush.push(row);
  }
  return { deletedElsewhere, toPush };
}

async function reconcile(userId: string): Promise<SyncResult> {
  // This device's pending edits go first, so the pull below sees them.
  await flushOutbox(userId);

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

  const txs = partitionLocalOnly(
    localTxs,
    cloudTxIds,
    knownInCloud(userId, 'transactions'),
    dirtyTx,
  );
  const budget = partitionLocalOnly(
    localBudget,
    cloudBudgetIds,
    knownInCloud(userId, 'budget'),
    dirtyBudget,
  );
  const snapsToPush = localSnaps.filter((s) => !cloudSnapTimes.has(s.timestamp));

  await Promise.all([
    pushTransactions(txs.toPush),
    pushBudgetEntries(budget.toPush),
    pushSnapshots(snapsToPush),
  ]);

  // `bulkPut`, not `bulkAdd`: a row present in both stores is overwritten by
  // the cloud copy, unless this device has a newer edit still in its outbox.
  await db.transaction('rw', db.transactions, db.snapshots, db.budget, async () => {
    if (txs.deletedElsewhere.length > 0) await db.transactions.bulkDelete(txs.deletedElsewhere);
    if (budget.deletedElsewhere.length > 0) await db.budget.bulkDelete(budget.deletedElsewhere);
    await db.transactions.bulkPut(cloudTxs.filter((t) => !dirtyTx.has(t.id)));
    await db.budget.bulkPut(cloudBudget.filter((e) => !dirtyBudget.has(e.id)));
    await db.snapshots.bulkPut(cloudSnaps.filter((s) => !dirtySnaps.has(String(s.timestamp))));
  });

  setKnownInCloud(userId, 'transactions', [...cloudTxIds, ...txs.toPush.map((t) => t.id)]);
  setKnownInCloud(userId, 'budget', [...cloudBudgetIds, ...budget.toPush.map((e) => e.id)]);

  const [[logsPulled, logsPushed], [changesPulled, changesPushed]] = await Promise.all([
    reconcileDetail(userId, BUDGET_LOGS),
    reconcileDetail(userId, BUDGET_CHANGES),
  ]);

  return {
    pulled: {
      transactions: cloudTxs.length,
      snapshots: cloudSnaps.length,
      budget: cloudBudget.length,
      budgetDetails: logsPulled + changesPulled,
    },
    pushed: {
      transactions: txs.toPush.length,
      snapshots: snapsToPush.length,
      budget: budget.toPush.length,
      budgetDetails: logsPushed + changesPushed,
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
}

let status: SyncStatus = {
  syncing: false,
  lastSyncedAt: null,
  lastError: null,
  pending: pendingCount(),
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
const RETRY_MS = 30_000;

function describe(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function runJob(job: Job): Promise<SyncResult | null> {
  const userId = await signedInUserId();
  if (!userId) return null;

  setStatus({ syncing: true });
  try {
    const result = job === 'full' ? await reconcile(userId) : (await flushOutbox(userId), null);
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
 * Reconcile now and report what moved. Used by the first sync on a new
 * device, and by the manual button kept in Settings as a fallback.
 */
export async function syncAll(): Promise<SyncResult> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const result = await exclusive('full');
  if (!result) throw new Error('Not signed in.');
  return result;
}

// ------------------------------------------------------------ auto-sync

/** How often to pull while the app is open and visible. */
const PULL_INTERVAL_MS = 60_000;
/** Don't re-pull on every quick app switch. */
const FOCUS_MIN_GAP_MS = 15_000;
/** Let a burst of keystrokes settle into one push. */
const FLUSH_DEBOUNCE_MS = 800;

/**
 * Start syncing in the background for the signed-in user. Returns a stop
 * function, called on sign-out.
 */
export function startAutoSync(options: { initialPull: boolean }): () => void {
  if (!supabase) return () => undefined;

  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const visible = () => document.visibilityState === 'visible';

  const pullIfStale = () => {
    if (!visible()) return;
    const last = status.lastSyncedAt ?? 0;
    if (Date.now() - last >= FOCUS_MIN_GAP_MS) schedule('full');
  };

  const stopOutbox = subscribeOutbox(() => {
    clearTimeout(flushTimer);
    if (pendingCount() > 0) flushTimer = setTimeout(() => schedule('flush'), FLUSH_DEBOUNCE_MS);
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
    stopOutbox();
    clearTimeout(flushTimer);
    clearTimeout(retryTimer);
    clearInterval(interval);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', onVisibility);
    window.removeEventListener('online', onOnline);
  };
}

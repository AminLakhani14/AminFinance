/**
 * Bookkeeping that lets sync run on its own, without a "Sync now" button.
 *
 * The **outbox** lives in localStorage so it survives the app closing, and is
 * shared by every tab: ids of rows changed locally that the cloud has not
 * confirmed yet. A write marks its id here first, then the flusher pushes
 * whatever the local row looks like *at flush time* — or deletes it remotely
 * if the row is gone. A failed push just leaves the id in place for the next
 * attempt, so nothing typed while offline is ever lost.
 *
 * It is also what lets the cloud win everywhere else: a local row the cloud
 * lacks is kept only while its id is here (see `partitionLocalOnly` in
 * lib/supabase/sync.ts).
 *
 * Each outbox entry carries a generation so a push that started before a
 * second edit cannot clear the second edit's mark when it finishes.
 */
export type SyncedTable =
  | 'transactions'
  | 'budget'
  | 'snapshots'
  | 'budgetLogs'
  | 'budgetChanges'
  | 'cash'
  | 'liabilities'
  | 'goals'
  /** One id, `me`: the user's synced settings document. */
  | 'settings';

const OUTBOX_KEY = 'aminfinance:outbox:v1';

type Outbox = Record<SyncedTable, Record<string, number>>;

function emptyOutbox(): Outbox {
  return {
    transactions: {},
    budget: {},
    snapshots: {},
    budgetLogs: {},
    budgetChanges: {},
    cash: {},
    liabilities: {},
    goals: {},
    settings: {},
  };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the outbox lives in memory for this session.
  }
}

// Every tab of the app shares one IndexedDB and one localStorage, so the
// outbox must be shared too. Each tab once held its own in-memory copy and
// wrote it back whole: a second tab could not see the first tab's pending
// delete, pulled the stale cloud row straight back into the shared database,
// and the deleted cash account or trade was counted again next to its
// replacement. So localStorage is the source of truth, re-read on every
// access; the in-memory copy only covers a browser that blocks storage.
let outbox: Outbox = emptyOutbox();

function load(): Outbox {
  const stored = readJson<Partial<Outbox> | null>(OUTBOX_KEY, null);
  if (stored) outbox = { ...emptyOutbox(), ...stored };
  return outbox;
}

load();

/**
 * A generation no other tab will hand out. A per-tab counter could collide
 * with another tab's, and then one tab's settle would clear the other tab's
 * newer edit.
 */
let lastGeneration = 0;
function nextGeneration(): number {
  lastGeneration = Math.max(lastGeneration + 1, Date.now() * 1000 + Math.floor(Math.random() * 1000));
  return lastGeneration;
}

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((listener) => listener());
}
function changed() {
  writeJson(OUTBOX_KEY, outbox);
  notify();
}

// Another tab changed the outbox: refresh the pending count shown here, and
// let this tab's flusher pick the rows up if that tab closes first.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== OUTBOX_KEY) return;
    load();
    notify();
  });
}

export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Record that these rows changed locally and still need to reach the cloud. */
export function markDirty(table: SyncedTable, ids: Array<string | number>): void {
  if (ids.length === 0) return;
  const current = load();
  for (const id of ids) current[table][String(id)] = nextGeneration();
  changed();
}

/** The pending ids for a table, with the generation each was marked at. */
export function dirtyEntries(table: SyncedTable): Array<[string, number]> {
  return Object.entries(load()[table]);
}

export function dirtyIds(table: SyncedTable): Set<string> {
  return new Set(Object.keys(load()[table]));
}

export function pendingCount(): number {
  const current = load();
  return (Object.keys(current) as SyncedTable[]).reduce(
    (sum, table) => sum + Object.keys(current[table]).length,
    0,
  );
}

/** Clear the entries a flush delivered, unless they were edited again since. */
export function settle(table: SyncedTable, delivered: Array<[string, number]>): void {
  if (delivered.length === 0) return;
  const current = load();
  for (const [id, gen] of delivered) {
    if (current[table][id] === gen) delete current[table][id];
  }
  changed();
}

/** Forget everything — for tests and for a full re-push. */
export function resetOutbox(): void {
  outbox = emptyOutbox();
  changed();
}

/**
 * Bookkeeping that lets sync run on its own, without a "Sync now" button.
 *
 * Two lists, both in localStorage so they survive the app closing:
 *
 *  - **Outbox**: ids of rows changed locally that the cloud has not confirmed
 *    yet. A write marks its id here first, then the flusher pushes whatever the
 *    local row looks like *at flush time* — or deletes it remotely if the row
 *    is gone. A failed push just leaves the id in place for the next attempt,
 *    so nothing typed while offline is ever lost.
 *
 *  - **Known in cloud**: ids the cloud is known to hold. This is what tells a
 *    row deleted on another device apart from a row created here and never
 *    uploaded. Both are "local but not in the cloud"; only the first was ever
 *    known to the cloud, so only the first is deleted locally. Without it the
 *    sync would re-upload every row deleted elsewhere.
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
const knownKey = (userId: string, table: SyncedTable) => `aminfinance:known:${userId}:${table}:v1`;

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

let outbox: Outbox = { ...emptyOutbox(), ...readJson<Partial<Outbox>>(OUTBOX_KEY, {}) };
let generation = Date.now();

const listeners = new Set<() => void>();
function changed() {
  writeJson(OUTBOX_KEY, outbox);
  listeners.forEach((listener) => listener());
}

export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Record that these rows changed locally and still need to reach the cloud. */
export function markDirty(table: SyncedTable, ids: Array<string | number>): void {
  if (ids.length === 0) return;
  for (const id of ids) outbox[table][String(id)] = ++generation;
  changed();
}

/** The pending ids for a table, with the generation each was marked at. */
export function dirtyEntries(table: SyncedTable): Array<[string, number]> {
  return Object.entries(outbox[table]);
}

export function dirtyIds(table: SyncedTable): Set<string> {
  return new Set(Object.keys(outbox[table]));
}

export function pendingCount(): number {
  return (Object.keys(outbox) as SyncedTable[]).reduce(
    (sum, table) => sum + Object.keys(outbox[table]).length,
    0,
  );
}

/** Clear the entries a flush delivered, unless they were edited again since. */
export function settle(table: SyncedTable, delivered: Array<[string, number]>): void {
  if (delivered.length === 0) return;
  for (const [id, gen] of delivered) {
    if (outbox[table][id] === gen) delete outbox[table][id];
  }
  changed();
}

// ------------------------------------------------------------ known in cloud

export function knownInCloud(userId: string, table: SyncedTable): Set<string> {
  return new Set(readJson<string[]>(knownKey(userId, table), []));
}

export function setKnownInCloud(userId: string, table: SyncedTable, ids: Iterable<string>): void {
  writeJson(knownKey(userId, table), [...ids]);
}

export function updateKnownInCloud(
  userId: string,
  table: SyncedTable,
  added: string[],
  removed: string[],
): void {
  if (added.length === 0 && removed.length === 0) return;
  const known = knownInCloud(userId, table);
  added.forEach((id) => known.add(id));
  removed.forEach((id) => known.delete(id));
  setKnownInCloud(userId, table, known);
}

/** Forget everything — for tests and for a full re-push. */
export function resetOutbox(): void {
  outbox = emptyOutbox();
  changed();
}

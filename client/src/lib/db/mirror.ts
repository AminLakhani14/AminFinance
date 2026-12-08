/**
 * Echo of local writes to the cloud.
 *
 * Every function here returns void, and that is the point: the local write
 * has already committed by the time the mirror is called, and the UI renders
 * from Dexie. Awaiting the network would put a round trip in front of a
 * render that does not depend on it.
 *
 * A write only marks its rows in the outbox. The auto-sync flusher (see
 * lib/supabase/sync.ts) is subscribed to the outbox and pushes the marked rows
 * moments later, retrying until the cloud confirms them. A dead network or a
 * signed-out session therefore delays the upload; it never loses it, and the
 * user never has to press anything.
 */
import type { Transaction, PortfolioSnapshot, BudgetEntry } from '@aminfinance/shared';
import { markDirty } from './outbox';

export const mirror = {
  pushTransactions(txs: Transaction[]): void {
    markDirty('transactions', txs.map((t) => t.id));
  },
  deleteTransactions(ids: string[]): void {
    markDirty('transactions', ids);
  },
  pushSnapshot(snapshot: PortfolioSnapshot): void {
    markDirty('snapshots', [snapshot.timestamp]);
  },
  pushBudgetEntries(entries: BudgetEntry[]): void {
    markDirty('budget', entries.map((e) => e.id));
  },
  deleteBudgetEntries(ids: string[]): void {
    markDirty('budget', ids);
  },
  /**
   * The detail rows behind a budget total — logged payments and recorded
   * changes. Marked by id whether the row was added, edited or removed: the
   * flusher reads each one at flush time and pushes it, or deletes it
   * remotely when it no longer exists locally.
   */
  touchBudgetLogs(ids: string[]): void {
    markDirty('budgetLogs', ids);
  },
  touchBudgetChanges(ids: string[]): void {
    markDirty('budgetChanges', ids);
  },
  /** Cash accounts, debts and goals — same contract as the detail rows. */
  touchCash(ids: string[]): void {
    markDirty('cash', ids);
  },
  touchLiabilities(ids: string[]): void {
    markDirty('liabilities', ids);
  },
  touchGoals(ids: string[]): void {
    markDirty('goals', ids);
  },
};

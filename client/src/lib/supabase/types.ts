/**
 * Row shapes for the Postgres tables, and the mappers to domain types.
 *
 * Postgres columns are snake_case and the domain types are camelCase, so the
 * translation has to live somewhere. Putting it here — in one file, typed both
 * ways — means a renamed column breaks the build instead of silently reading
 * `undefined` into a money field at runtime.
 *
 * `user_id` never appears in a domain type. It is a storage concern: the
 * client sets it on write and RLS enforces it on read, so nothing above this
 * layer needs to know a row belongs to anyone.
 */
import type {
  Transaction,
  PortfolioSnapshot,
  BudgetEntry,
  BudgetLog,
  BudgetChange,
  AssetClass,
  CashAccount,
  Liability,
  Goal,
  Quote,
} from '@aminfinance/shared';

// Type aliases, not interfaces. The client validates rows with a mapped
// conditional type, and that requires the implicit index signature an alias
// has and an interface does not — declared as interfaces, every row resolves
// to `never` and valid writes fail to compile.
export type TransactionRow = {
  id: string;
  user_id: string;
  symbol: string;
  asset_class: AssetClass;
  type: Transaction['type'];
  quantity: number;
  price: number;
  fee: number;
  currency: string;
  timestamp: number;
  source: Transaction['source'];
  external_id: string | null;
  notes: string | null;
}

export type SnapshotRow = {
  user_id: string;
  timestamp: number;
  total_value: number;
  total_cost_basis: number;
}

export type BudgetRow = {
  id: string;
  user_id: string;
  kind: BudgetEntry['kind'];
  category: BudgetEntry['category'];
  amount: number;
  currency: string;
  timestamp: number;
  month: string;
  recurring: boolean;
  item_id: string | null;
  label: string | null;
  note: string | null;
}

export type BudgetLogRow = {
  id: string;
  user_id: string;
  item_id: string;
  month: string;
  amount: number;
  currency: string;
  timestamp: number;
  note: string | null;
}

export type BudgetChangeRow = {
  id: string;
  user_id: string;
  item_id: string;
  month: string;
  delta: number;
  currency: string;
  timestamp: number | null;
  note: string | null;
}

export type CashAccountRow = {
  id: string;
  user_id: string;
  label: string;
  kind: CashAccount['kind'];
  balance: number;
  currency: string;
  as_of: number;
  liquid: boolean;
  exclude_from_zakat: boolean;
  note: string | null;
}

export type LiabilityRow = {
  id: string;
  user_id: string;
  label: string;
  balance: number;
  currency: string;
  as_of: number;
  linked_item_id: string | null;
  annual_rate_percent: number | null;
  original_balance: number | null;
  deductible_from_zakat: boolean;
  note: string | null;
}

export type GoalRow = {
  id: string;
  user_id: string;
  label: string;
  target_amount: number;
  currency: string;
  target_date: number | null;
  saved: number;
  created_ms: number;
  note: string | null;
}

/** One row per user: the settings that should follow them across devices. */
export type UserSettingsRow = {
  user_id: string;
  data: Record<string, unknown>;
  updated_at: number;
}

/** The newest PSX price for one symbol, as the phone read it. */
export type PsxQuoteRow = {
  user_id: string;
  symbol: string;
  price: number;
  change: number;
  change_percent: number;
  previous_close: number | null;
  day_open: number | null;
  day_high: number | null;
  day_low: number | null;
  volume: number | null;
  currency: string;
  quoted_at: number;
  fetched_at: number;
}

const numOrNull = (value: unknown): number | null =>
  value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);

export function fromPsxQuote(quote: Quote, userId: string, fetchedAt: number): PsxQuoteRow {
  return {
    user_id: userId,
    symbol: quote.symbol,
    price: quote.price,
    change: quote.change,
    change_percent: quote.changePercent,
    previous_close: quote.previousClose,
    day_open: quote.dayOpen,
    day_high: quote.dayHigh,
    day_low: quote.dayLow,
    volume: quote.volume,
    currency: quote.currency,
    quoted_at: quote.timestamp,
    fetched_at: fetchedAt,
  };
}

/** Numeric columns can arrive as strings; every one is coerced here. */
export function toPsxQuote(row: PsxQuoteRow): Quote {
  return {
    symbol: row.symbol,
    assetClass: 'stock',
    price: Number(row.price),
    change: Number(row.change) || 0,
    changePercent: Number(row.change_percent) || 0,
    previousClose: numOrNull(row.previous_close),
    dayOpen: numOrNull(row.day_open),
    dayHigh: numOrNull(row.day_high),
    dayLow: numOrNull(row.day_low),
    volume: numOrNull(row.volume),
    currency: row.currency,
    timestamp: Number(row.quoted_at),
  };
}

/**
 * Shaped the way `supabase-js` expects its generated types.
 *
 * The empty `Relationships`, `Views`, `Functions`, `Enums` and
 * `CompositeTypes` members are not decoration: the client's generics walk
 * every one of them, and a table missing `Relationships` resolves its insert
 * parameter to `never`, which rejects perfectly valid rows at compile time.
 */
export type Database = {
  public: {
    Tables: {
      transactions: {
        Row: TransactionRow;
        Insert: TransactionRow;
        Update: Partial<TransactionRow>;
        Relationships: [];
      };
      snapshots: {
        Row: SnapshotRow;
        Insert: SnapshotRow;
        Update: Partial<SnapshotRow>;
        Relationships: [];
      };
      budget: {
        Row: BudgetRow;
        Insert: BudgetRow;
        Update: Partial<BudgetRow>;
        Relationships: [];
      };
      budget_logs: {
        Row: BudgetLogRow;
        Insert: BudgetLogRow;
        Update: Partial<BudgetLogRow>;
        Relationships: [];
      };
      budget_changes: {
        Row: BudgetChangeRow;
        Insert: BudgetChangeRow;
        Update: Partial<BudgetChangeRow>;
        Relationships: [];
      };
      cash_accounts: {
        Row: CashAccountRow;
        Insert: CashAccountRow;
        Update: Partial<CashAccountRow>;
        Relationships: [];
      };
      liabilities: {
        Row: LiabilityRow;
        Insert: LiabilityRow;
        Update: Partial<LiabilityRow>;
        Relationships: [];
      };
      goals: {
        Row: GoalRow;
        Insert: GoalRow;
        Update: Partial<GoalRow>;
        Relationships: [];
      };
      user_settings: {
        Row: UserSettingsRow;
        Insert: UserSettingsRow;
        Update: Partial<UserSettingsRow>;
        Relationships: [];
      };
      psx_quotes: {
        Row: PsxQuoteRow;
        Insert: PsxQuoteRow;
        Update: Partial<PsxQuoteRow>;
        Relationships: [];
      };
    };
    // Unused, but present: the client's generics walk all five members, and
    // omitting one resolves the schema to `never`.
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

// ------------------------------------------------------------------ mappers
//
// Nullable columns become absent properties, not `null`. The domain types use
// optional fields, and letting a `null` through would make `entry.note ?? ''`
// behave one way for a local row and another for a fetched one.

export function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    symbol: row.symbol,
    assetClass: row.asset_class,
    type: row.type,
    // Postgres `numeric` arrives as a string when the value exceeds what the
    // driver will coerce, so every money column is parsed rather than cast.
    quantity: Number(row.quantity),
    price: Number(row.price),
    fee: Number(row.fee),
    currency: row.currency,
    timestamp: Number(row.timestamp),
    source: row.source,
    ...(row.external_id !== null && { externalId: row.external_id }),
    ...(row.notes !== null && { notes: row.notes }),
  };
}

export function fromTransaction(tx: Transaction, userId: string): TransactionRow {
  return {
    id: tx.id,
    user_id: userId,
    symbol: tx.symbol,
    asset_class: tx.assetClass,
    type: tx.type,
    quantity: tx.quantity,
    price: tx.price,
    fee: tx.fee,
    currency: tx.currency,
    timestamp: tx.timestamp,
    source: tx.source,
    external_id: tx.externalId ?? null,
    notes: tx.notes ?? null,
  };
}

export function toSnapshot(row: SnapshotRow): PortfolioSnapshot & { id: number } {
  const timestamp = Number(row.timestamp);
  return {
    // Dexie keyed snapshots by timestamp and the UI still reads `id`; keeping
    // the alias here means the swap does not ripple into the chart code.
    id: timestamp,
    timestamp,
    totalValue: Number(row.total_value),
    totalCostBasis: Number(row.total_cost_basis),
  };
}

export function fromSnapshot(s: PortfolioSnapshot, userId: string): SnapshotRow {
  return {
    user_id: userId,
    timestamp: s.timestamp,
    total_value: s.totalValue,
    total_cost_basis: s.totalCostBasis,
  };
}

export function toBudgetEntry(row: BudgetRow): BudgetEntry {
  return {
    id: row.id,
    kind: row.kind,
    category: row.category,
    amount: Number(row.amount),
    currency: row.currency,
    timestamp: Number(row.timestamp),
    month: row.month,
    recurring: row.recurring,
    ...(row.item_id !== null && { itemId: row.item_id }),
    ...(row.label !== null && { label: row.label }),
    ...(row.note !== null && { note: row.note }),
  };
}

export function fromBudgetEntry(entry: BudgetEntry, userId: string): BudgetRow {
  return {
    id: entry.id,
    user_id: userId,
    kind: entry.kind,
    category: entry.category,
    amount: entry.amount,
    currency: entry.currency,
    timestamp: entry.timestamp,
    month: entry.month,
    recurring: entry.recurring,
    item_id: entry.itemId ?? null,
    label: entry.label ?? null,
    note: entry.note ?? null,
  };
}

export function toBudgetLog(row: BudgetLogRow): BudgetLog {
  return {
    id: row.id,
    itemId: row.item_id,
    month: row.month,
    amount: Number(row.amount),
    currency: row.currency,
    timestamp: Number(row.timestamp),
    ...(row.note !== null && { note: row.note }),
  };
}

export function fromBudgetLog(log: BudgetLog, userId: string): BudgetLogRow {
  return {
    id: log.id,
    user_id: userId,
    item_id: log.itemId,
    month: log.month,
    amount: log.amount,
    currency: log.currency,
    timestamp: log.timestamp,
    note: log.note ?? null,
  };
}

export function toBudgetChange(row: BudgetChangeRow): BudgetChange {
  return {
    id: row.id,
    itemId: row.item_id,
    month: row.month,
    delta: Number(row.delta),
    currency: row.currency,
    // Null is meaningful here — "the day is unknown" — so it survives as null.
    timestamp: row.timestamp === null ? null : Number(row.timestamp),
    ...(row.note !== null && { note: row.note }),
  };
}

export function fromBudgetChange(change: BudgetChange, userId: string): BudgetChangeRow {
  return {
    id: change.id,
    user_id: userId,
    item_id: change.itemId,
    month: change.month,
    delta: change.delta,
    currency: change.currency,
    timestamp: change.timestamp,
    note: change.note ?? null,
  };
}

export function toCashAccount(row: CashAccountRow): CashAccount {
  return {
    id: row.id,
    label: row.label,
    kind: row.kind,
    balance: Number(row.balance),
    currency: row.currency,
    asOf: Number(row.as_of),
    liquid: row.liquid,
    ...(row.exclude_from_zakat && { excludeFromZakat: true }),
    ...(row.note !== null && { note: row.note }),
  };
}

export function fromCashAccount(account: CashAccount, userId: string): CashAccountRow {
  return {
    id: account.id,
    user_id: userId,
    label: account.label,
    kind: account.kind,
    balance: account.balance,
    currency: account.currency,
    as_of: account.asOf,
    liquid: account.liquid,
    exclude_from_zakat: account.excludeFromZakat ?? false,
    note: account.note ?? null,
  };
}

export function toLiability(row: LiabilityRow): Liability {
  return {
    id: row.id,
    label: row.label,
    balance: Number(row.balance),
    currency: row.currency,
    asOf: Number(row.as_of),
    deductibleFromZakat: row.deductible_from_zakat,
    ...(row.linked_item_id !== null && { linkedItemId: row.linked_item_id }),
    ...(row.annual_rate_percent !== null && {
      annualRatePercent: Number(row.annual_rate_percent),
    }),
    ...(row.original_balance !== null && { originalBalance: Number(row.original_balance) }),
    ...(row.note !== null && { note: row.note }),
  };
}

export function fromLiability(liability: Liability, userId: string): LiabilityRow {
  return {
    id: liability.id,
    user_id: userId,
    label: liability.label,
    balance: liability.balance,
    currency: liability.currency,
    as_of: liability.asOf,
    linked_item_id: liability.linkedItemId ?? null,
    annual_rate_percent: liability.annualRatePercent ?? null,
    original_balance: liability.originalBalance ?? null,
    deductible_from_zakat: liability.deductibleFromZakat,
    note: liability.note ?? null,
  };
}

export function toGoal(row: GoalRow): Goal {
  return {
    id: row.id,
    label: row.label,
    targetAmount: Number(row.target_amount),
    currency: row.currency,
    targetDate: row.target_date === null ? null : Number(row.target_date),
    saved: Number(row.saved),
    createdAt: Number(row.created_ms),
    ...(row.note !== null && { note: row.note }),
  };
}

export function fromGoal(goal: Goal, userId: string): GoalRow {
  return {
    id: goal.id,
    user_id: userId,
    label: goal.label,
    target_amount: goal.targetAmount,
    currency: goal.currency,
    target_date: goal.targetDate,
    saved: goal.saved,
    created_ms: goal.createdAt,
    note: goal.note ?? null,
  };
}

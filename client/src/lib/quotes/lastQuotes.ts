/**
 * The newest price this device has seen for each symbol, kept between visits.
 *
 * The portfolio used to price only from the server's latest answer, so the
 * moment a provider failed — TradingView refusing the hosted backend — every
 * affected row fell back to cost and its P/L vanished. Remembering the last
 * good price, wherever it came from, means a failed fetch shows a price with
 * its date instead of nothing.
 *
 * Sources, newest wins per symbol:
 *  - the server's quotes, whenever they arrive;
 *  - PSX prices the Android app read from the exchange (see priceSync.ts),
 *    shared to every device through Supabase.
 */
import { useSyncExternalStore } from 'react';
import type { Quote } from '@aminfinance/shared';

const STORAGE_KEY = 'aminfinance:last-quotes:v1';

function isQuote(value: unknown): value is Quote {
  const q = value as Partial<Quote> | null;
  return (
    !!q &&
    typeof q.symbol === 'string' &&
    typeof q.price === 'number' &&
    Number.isFinite(q.price) &&
    q.price > 0 &&
    typeof q.timestamp === 'number' &&
    typeof q.currency === 'string'
  );
}

function load(): ReadonlyMap<string, Quote> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return new Map(Object.values(parsed).filter(isQuote).map((q) => [q.symbol, q]));
  } catch {
    return new Map();
  }
}

// Replaced, never mutated, so React sees each change as a new snapshot.
let quotes: ReadonlyMap<string, Quote> = typeof window === 'undefined' ? new Map() : load();
const listeners = new Set<() => void>();

function publish(next: ReadonlyMap<string, Quote>): void {
  quotes = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(next)));
  } catch {
    // Storage full or blocked: the prices still serve this session.
  }
  listeners.forEach((listener) => listener());
}

/** Keep each quote that is newer than the one already held for its symbol. */
export function rememberQuotes(incoming: readonly Quote[]): void {
  let next: Map<string, Quote> | null = null;
  for (const quote of incoming) {
    if (!isQuote(quote)) continue;
    const held = (next ?? quotes).get(quote.symbol);
    if (held && held.timestamp > quote.timestamp) continue;
    if (held && held.timestamp === quote.timestamp && held.price === quote.price) continue;
    next ??= new Map(quotes);
    next.set(quote.symbol, quote);
  }
  if (next) publish(next);
}

export function getLastQuotes(): ReadonlyMap<string, Quote> {
  return quotes;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Another tab learned a newer price.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    quotes = load();
    listeners.forEach((listener) => listener());
  });
}

export function useLastQuotes(): ReadonlyMap<string, Quote> {
  return useSyncExternalStore(subscribe, getLastQuotes);
}

/**
 * PSX prices without the backend: collected by the phone, shared to every device.
 *
 * The hosted backend cannot price PSX stocks any more (TradingView answers it
 * with HTTP 403; the exchange's site does not answer hosted servers). The
 * Android app can read the exchange's public company pages over the phone's
 * own connection, so while it is open and in front it:
 *
 *   1. fetches the page of every PSX stock held, at most every few minutes;
 *   2. reads the price off it (`parsePsxCompanyPage`);
 *   3. saves it to Supabase, one row per symbol.
 *
 * Every device — the web app included — pulls those rows, on start, on a
 * timer and the moment the phone saves (Realtime), and keeps the newest price
 * per symbol in `lastQuotes`, which the portfolio values from.
 */
import { parsePsxCompanyPage, type Quote } from '@aminfinance/shared';
import { db } from '@/lib/db';
import { buildPositions } from '@/lib/calc/costBasis';
import { supabase } from '@/lib/supabase/client';
import { MissingTableError, pullPsxQuotes, pushPsxQuotes } from '@/lib/supabase/cloud';
import { fetchPsxPages, isNativeApp } from './native';
import { rememberQuotes } from './lastQuotes';

/** How often the phone re-reads PSX pages while the app is open. */
const COLLECT_EVERY_MS = 5 * 60_000;
/** How often every device re-reads the saved prices, besides Realtime. */
const PULL_EVERY_MS = 2 * 60_000;
const LAST_COLLECT_KEY = 'aminfinance:psx-collected-at:v1';

let warnedMissingTable = false;
function warnOnce(error: unknown): void {
  if (error instanceof MissingTableError) {
    if (!warnedMissingTable) {
      warnedMissingTable = true;
      console.warn(`[prices] ${error.message} PSX prices stay on this device until then.`);
    }
    return;
  }
  console.warn('[prices]', error);
}

/** PSX stocks with shares still held. */
async function heldPsxSymbols(): Promise<string[]> {
  const positions = buildPositions(await db.transactions.toArray());
  return [...positions.values()]
    .filter((p) => p.assetClass === 'stock' && p.quantity > 0)
    .map((p) => p.symbol.toUpperCase())
    .sort();
}

function lastCollectedAt(): number {
  try {
    return Number(window.localStorage.getItem(LAST_COLLECT_KEY)) || 0;
  } catch {
    return 0;
  }
}

function markCollected(at: number): void {
  try {
    window.localStorage.setItem(LAST_COLLECT_KEY, String(at));
  } catch {
    // Without storage the next open just collects again — harmless.
  }
}

/** Phone only: read PSX pages, remember the prices, and share them. */
async function collect(): Promise<void> {
  const now = Date.now();
  if (now - lastCollectedAt() < COLLECT_EVERY_MS) return;
  const symbols = await heldPsxSymbols();
  if (symbols.length === 0) return;
  markCollected(now);

  const pages = await fetchPsxPages(symbols);
  const quotes = Object.entries(pages)
    .map(([symbol, html]) => parsePsxCompanyPage(html, symbol))
    .filter((q): q is Quote => q !== null);
  if (quotes.length === 0) return;

  rememberQuotes(quotes);
  await pushPsxQuotes(quotes).catch(warnOnce);
}

async function pull(): Promise<void> {
  try {
    rememberQuotes(await pullPsxQuotes());
  } catch (error) {
    warnOnce(error);
  }
}

/** Start for the signed-in user. Returns a stop function, called on sign-out. */
export function startPriceSync(): () => void {
  const native = isNativeApp();
  const visible = () => document.visibilityState === 'visible';

  const tick = () => {
    if (!visible()) return;
    void pull();
    if (native) void collect();
  };

  tick();
  const pullTimer = setInterval(() => visible() && void pull(), PULL_EVERY_MS);
  const collectTimer = native ? setInterval(() => visible() && void collect(), COLLECT_EVERY_MS) : undefined;
  document.addEventListener('visibilitychange', tick);

  // A price saved by the phone reaches an open page straight away.
  const client = supabase;
  const channel = client
    ?.channel(`psx-quotes-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'psx_quotes' }, () => void pull())
    .subscribe();

  return () => {
    clearInterval(pullTimer);
    clearInterval(collectTimer);
    document.removeEventListener('visibilitychange', tick);
    if (client && channel) void client.removeChannel(channel);
  };
}

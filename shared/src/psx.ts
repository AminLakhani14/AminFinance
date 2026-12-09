/**
 * Reading a quote off a PSX Data Portal company page.
 *
 * `dps.psx.com.pk/company/{SYM}` is the exchange's own public page for an
 * issuer, rendered server-side. It answers ordinary visitors in Pakistan but
 * not hosted servers, so the Android app fetches it from the phone and the
 * web app reads what the phone saved (see client/src/lib/quotes).
 *
 * Not a documented API, so everything is parsed defensively: a page whose
 * markup has changed yields null, never a wrong number.
 */
import type { Quote } from './market.js';

/** PSX publishes times in Pakistan Standard Time, UTC+5 with no daylight saving. */
const PKT_OFFSET_HOURS = 5;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim();
}

/** The first number in the text: "Rs.580.40" → 580.4, "518,125" → 518125. */
function parseNumber(raw: string | undefined | null): number | null {
  const match = raw ? /-?\d[\d,]*(?:\.\d+)?/.exec(raw) : null;
  if (!match) return null;
  const n = Number(match[0].replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** "As of Wed, Dec 9, 2026 1:40 PM" (PKT) → epoch ms, or null. */
export function parsePsxAsOf(text: string): number | null {
  const m = /As of\s+\w{3},\s+(\w{3})\w*\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(text);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1]!.toLowerCase());
  if (month < 0) return null;
  let hour = Number(m[4]) % 12;
  if (m[6]!.toUpperCase() === 'PM') hour += 12;
  return Date.UTC(Number(m[3]), month, Number(m[2]), hour - PKT_OFFSET_HOURS, Number(m[5]));
}

/**
 * The quote on a company page, or null when the page has no usable price.
 *
 * The page carries the regular market's figures first and the futures
 * contracts' after them, so each stat is the *first* one with its label.
 *
 * `now` stands in for the timestamp only when the page states no "As of" time.
 */
export function parsePsxCompanyPage(html: string, rawSymbol: string, now = Date.now()): Quote | null {
  const flat = html.replace(/\r?\n/g, '');
  const symbol = rawSymbol.trim().toUpperCase();

  const price = parseNumber(stripTags(/class="quote__close"[^>]*>([\s\S]*?)<\/div>/.exec(flat)?.[1] ?? ''));
  if (price === null || price <= 0) return null;

  const stats = new Map<string, string>();
  for (const m of flat.matchAll(/<div class="stats_label">([\s\S]*?)<\/div>\s*<div class="stats_value[^"]*">([\s\S]*?)<\/div>/g)) {
    const label = stripTags(m[1] ?? '').toLowerCase();
    if (!stats.has(label)) stats.set(label, stripTags(m[2] ?? ''));
  }

  const previousClose = parseNumber(stats.get('ldcp'));

  // The headline change block: an unsigned value whose direction is a class.
  const changeBlock = /class="quote__change([^"]*)"[^>]*>([\s\S]*?)<\/div><\/div>/.exec(flat);
  const sign = changeBlock?.[1]?.includes('--neg') ? -1 : 1;
  const changeValue = parseNumber(stripTags(/class="change__value"[^>]*>([\s\S]*?)<\/div>/.exec(flat)?.[1] ?? ''));
  const change =
    previousClose !== null ? price - previousClose : changeValue !== null ? sign * Math.abs(changeValue) : 0;
  const base = previousClose ?? price - change;

  const asOf = parsePsxAsOf(stripTags(/class="quote__date"[^>]*>([\s\S]*?)<\/div>/.exec(flat)?.[1] ?? ''));

  return {
    symbol,
    assetClass: 'stock',
    price,
    change,
    changePercent: base > 0 ? (change / base) * 100 : 0,
    dayHigh: parseNumber(stats.get('high')),
    dayLow: parseNumber(stats.get('low')),
    dayOpen: parseNumber(stats.get('open')),
    previousClose,
    volume: parseNumber(stats.get('volume')),
    currency: 'PKR',
    timestamp: asOf ?? now,
  };
}

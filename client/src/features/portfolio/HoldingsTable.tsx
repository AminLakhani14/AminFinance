/**
 * Holdings table — the portfolio's primary view, and the table view that
 * satisfies the charts' relief rule.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import type { HoldingWithFlags } from '@/lib/calc/costBasis';
import { Sparkline } from '@/components/charts/Sparkline';
import { LivePrice } from '@/components/ui/LivePrice';
import { useLiveTick } from '@/features/market/useLivePrice';
import { InstrumentLogo } from '@/components/ui/InstrumentLogo';
import { useIssuerLogos } from '@/features/market/useIssuerLogos';
import { formatCurrency, formatPercent, directionClass } from '@/lib/format';
import { formatHoldingQuantity } from '@/lib/units';
import { useAppSelector } from '@/app/hooks';
import { cn } from '@/lib/utils';

interface HoldingsTableProps {
  holdings: HoldingWithFlags[];
  /** Recent closes per symbol, for the trend column. */
  sparklines?: Map<string, number[]>;
  convert: (amount: number, currency: string) => number;
  displayCurrency: string;
}

export function HoldingsTable({
  holdings,
  sparklines,
  convert,
  displayCurrency,
}: HoldingsTableProps) {
  const privacyMode = useAppSelector((s) => s.settings.privacyMode);
  // Above the early return: hooks cannot be called conditionally, and an empty
  // book simply asks for no symbols.
  const logoSymbols = useMemo(
    () => holdings.filter((h) => h.assetClass === 'stock').map((h) => h.symbol),
    [holdings],
  );
  const logos = useIssuerLogos(logoSymbols);

  if (holdings.length === 0) {
    return (
      <p className="px-5 py-10 text-center text-sm text-text-muted">
        No open positions. Add a transaction or sync from Binance to get started.
      </p>
    );
  }

  const hide = (text: string) => (privacyMode ? '••••••' : text);
  const shared = { convert, displayCurrency, hide };

  return (
    <>
      {/* Phones get a stacked list. An eight-column table on a phone screen
          scrolls sideways, and P/L (the column people open this for) ends up
          off-screen behind Qty and Avg cost. */}
      <ul className="divide-y divide-border/60 md:hidden">
        {holdings.map((h) => (
          <HoldingCard key={h.symbol} holding={h} logoUrl={logos.get(h.symbol)} {...shared} />
        ))}
      </ul>

      {/* With the sidebar open, md–xl leaves too little width for all eight
          columns. Avg cost, Alloc and Trend drop out there so P/L stays in
          view without scrolling. */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm xl:min-w-[820px]">
          <thead>
            <tr className="border-b border-border text-left text-xs text-text-muted">
              <th className="px-5 py-2.5 font-medium">Symbol</th>
              <th className="px-3 py-2.5 text-right font-medium">Qty</th>
              <th className="hidden px-3 py-2.5 text-right font-medium lg:table-cell">Avg cost</th>
              <th className="px-3 py-2.5 text-right font-medium">Price</th>
              <th className="px-3 py-2.5 text-right font-medium">Value</th>
              <th className="px-3 py-2.5 text-right font-medium">P/L</th>
              <th className="hidden px-3 py-2.5 text-right font-medium xl:table-cell">Alloc</th>
              <th className="hidden px-3 py-2.5 text-right font-medium xl:table-cell">Trend</th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h) => (
              <HoldingRow
                key={h.symbol}
                holding={h}
                logoUrl={logos.get(h.symbol)}
                sparkline={sparklines?.get(h.symbol) ?? []}
                {...shared}
              />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

interface RowProps {
  holding: HoldingWithFlags;
  logoUrl: string | null | undefined;
  convert: (amount: number, currency: string) => number;
  displayCurrency: string;
  hide: (text: string) => string;
}

const NO_COST_TITLE =
  'Cost basis unknown — P/L cannot be calculated. Edit the transaction to add what you paid.';
const NO_PRICE_TITLE = 'No market price yet — P/L appears once the quote loads.';

/**
 * Value and all-time P/L at the freshest price available.
 *
 * Crypto ticks arrive over the stream well before (and between) the polled
 * quotes, so the streamed price wins. With neither, `currentPrice` is only the
 * average-cost stand-in, and P/L is reported as unknown (null) rather than
 * as a flat 0.00 that looks like a real result. This happens when the backend
 * is cold-starting, which is most visible on a phone opening the app fresh.
 */
function useLivePosition(h: HoldingWithFlags) {
  const tick = useLiveTick(h.symbol);
  const price = tick?.price ?? (h.priced ? h.currentPrice : null);
  const marketValue = price !== null ? h.quantity * price : h.marketValue;
  const pnl = price !== null && h.costBasisKnown ? marketValue - h.costBasis : null;
  const pnlPercent = pnl !== null && h.costBasis > 0 ? (pnl / h.costBasis) * 100 : null;
  return { marketValue, pnl, pnlPercent, priced: price !== null };
}

function HoldingRow({
  holding: h,
  logoUrl,
  sparkline,
  convert,
  displayCurrency,
  hide,
}: RowProps & { sparkline: number[] }) {
  const { marketValue, pnl, pnlPercent, priced } = useLivePosition(h);
  const direction = pnl === null || pnl === 0 ? 'flat' : pnl > 0 ? 'up' : 'down';
  // Silver is quoted per troy oz but held by the tola, so the stored oz figure
  // is shown converted, with the raw unit in the tooltip.
  const qty = formatHoldingQuantity(h.quantity, h.assetClass);
  const metalUnits = h.assetClass === 'commodity';

  return (
    <tr className="border-b border-border/60 transition-colors last:border-0 hover:bg-surface-raised">
      <td className="px-5 py-3">
        <div className="flex items-center gap-2.5">
          <InstrumentLogo
            symbol={h.symbol}
            assetClass={h.assetClass}
            currency={h.currency}
            logoUrl={logoUrl}
          />
          <div>
            <Link
              to={`/asset/${encodeURIComponent(h.symbol)}`}
              className="font-medium text-text hover:text-accent"
            >
              {h.symbol}
            </Link>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="text-[11px] uppercase tracking-wide text-text-subtle">
                {h.assetClass}
              </span>
              {h.hasUnknownCost ? (
                <span
                  className="inline-flex items-center gap-1 text-[11px] text-warning"
                  title="Part of this position has no recorded purchase price — P/L is incomplete, not zero."
                >
                  <AlertTriangle className="size-3" />
                  cost unknown
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </td>

      <td className="px-3 py-3 text-right nums text-text-muted">
        <span title={qty.title}>{qty.text}</span>
      </td>
      <td className="hidden px-3 py-3 text-right nums text-text-muted lg:table-cell">
        {h.costBasisKnown ? (
          <>
            {hide(formatCurrency(h.averageCost, h.currency))}
            {/* Qty reads in tola but cost and price are per troy ounce —
                without the suffix the two look like the same unit and the row
                appears to not multiply out. */}
            {metalUnits ? <span className="text-text-subtle">/oz</span> : null}
          </>
        ) : (
          <span title="No purchase price recorded for this position.">—</span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-right text-text">
        {priced ? (
          <>
            <LivePrice symbol={h.symbol} fallbackPrice={h.currentPrice} currency={h.currency} />
            {metalUnits ? <span className="text-text-subtle nums">/oz</span> : null}
          </>
        ) : (
          <span className="nums text-text-subtle" title={NO_PRICE_TITLE}>
            —
          </span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-right nums font-medium text-text">
        {hide(formatCurrency(convert(marketValue, h.currency), displayCurrency))}
      </td>

      {pnl !== null ? (
        <td
          className={cn(
            'whitespace-nowrap px-3 py-3 text-right nums font-medium',
            directionClass(pnl),
          )}
        >
          <div>{hide(formatCurrency(convert(pnl, h.currency), displayCurrency))}</div>
          <div className="text-xs font-normal">{formatPercent(pnlPercent ?? 0)}</div>
        </td>
      ) : (
        // No cost basis, or no price yet: either way P/L is unknown. Showing
        // marketValue − 0 would report the whole position as profit, and
        // average cost − average cost would report a fake break-even.
        <td className="px-3 py-3 text-right">
          <span
            className="nums text-text-subtle"
            title={h.costBasisKnown ? NO_PRICE_TITLE : NO_COST_TITLE}
          >
            —
          </span>
        </td>
      )}

      <td className="hidden px-3 py-3 text-right nums text-text-muted xl:table-cell">
        {h.allocationPercent.toFixed(1)}%
      </td>

      <td className="hidden px-3 py-3 xl:table-cell">
        <div className="flex justify-end">
          <Sparkline values={sparkline} direction={direction} />
        </div>
      </td>
    </tr>
  );
}

/** One holding as a phone row: what it is on the left, value and P/L on the right. */
function HoldingCard({ holding: h, logoUrl, convert, displayCurrency, hide }: RowProps) {
  const { marketValue, pnl, pnlPercent, priced } = useLivePosition(h);
  const qty = formatHoldingQuantity(h.quantity, h.assetClass);
  const perOz = h.assetClass === 'commodity' ? '/oz' : '';

  return (
    <li>
      <Link
        to={`/asset/${encodeURIComponent(h.symbol)}`}
        className="flex items-center gap-3 px-4 py-3 transition-colors active:bg-surface-raised"
      >
        <InstrumentLogo
          symbol={h.symbol}
          assetClass={h.assetClass}
          currency={h.currency}
          logoUrl={logoUrl}
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate font-medium text-text">{h.symbol}</span>
            <span className="nums shrink-0 text-sm font-medium text-text">
              {hide(formatCurrency(convert(marketValue, h.currency), displayCurrency))}
            </span>
          </div>

          <div className="mt-0.5 flex items-baseline justify-between gap-3 text-xs">
            <span className="nums truncate text-text-subtle" title={qty.title}>
              {qty.text}
              {h.costBasisKnown
                ? ` · avg ${hide(formatCurrency(h.averageCost, h.currency))}${perOz}`
                : null}
            </span>
            {pnl !== null ? (
              <span className={cn('nums shrink-0 font-medium', directionClass(pnl))}>
                {hide(formatCurrency(convert(pnl, h.currency), displayCurrency))}{' '}
                <span className="font-normal">({formatPercent(pnlPercent ?? 0)})</span>
              </span>
            ) : !h.costBasisKnown ? (
              <span
                className="inline-flex shrink-0 items-center gap-1 text-warning"
                title={NO_COST_TITLE}
              >
                <AlertTriangle className="size-3" />
                cost unknown
              </span>
            ) : (
              <span className="shrink-0 text-text-subtle" title={NO_PRICE_TITLE}>
                P/L loading…
              </span>
            )}
          </div>

          <div className="mt-0.5 flex items-baseline justify-between gap-3 text-[11px] text-text-subtle">
            <span className="uppercase tracking-wide">{h.assetClass}</span>
            <span className="nums shrink-0">
              {priced ? (
                <>
                  <LivePrice
                    symbol={h.symbol}
                    fallbackPrice={h.currentPrice}
                    currency={h.currency}
                    className="px-0"
                  />
                  {perOz} ·{' '}
                </>
              ) : null}
              {h.allocationPercent.toFixed(1)}%
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}

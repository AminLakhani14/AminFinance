/**
 * The market around you: PSX breadth, the day's biggest movers, and the
 * three macro numbers that move a rupee portfolio — USD/PKR, inflation, and
 * reserves.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Globe } from 'lucide-react';
import type { MarketRow } from '@aminfinance/shared';
import { useGetEconomyQuery, useGetMarketListingQuery } from '@/services/endpoints';
import { formatIndicator } from '@/features/market/EconomyPanel';
import { formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Panel, PanelSkeleton } from './Panel';

const MACRO_IDS = ['fx.usdpkr', 'prices.cpi', 'reserves.total'] as const;
/** Ignore near-untraded tickers, whose ±10% days are noise, not news. */
const MIN_VOLUME = 100_000;

export function MarketPulsePanel({ className }: { className?: string }) {
  const listing = useGetMarketListingQuery({ assetClass: 'stock' });
  const economy = useGetEconomyQuery();

  const pulse = useMemo(() => {
    const rows = listing.data?.rows ?? [];
    let advancers = 0;
    let decliners = 0;
    let unchanged = 0;
    for (const r of rows) {
      if (r.changePercent > 0) advancers++;
      else if (r.changePercent < 0) decliners++;
      else unchanged++;
    }
    const liquid = rows.filter((r) => (r.volume ?? 0) >= MIN_VOLUME);
    const pool = liquid.length >= 6 ? liquid : rows;
    const sorted = [...pool].sort((a, b) => b.changePercent - a.changePercent);
    return {
      total: rows.length,
      advancers,
      decliners,
      unchanged,
      gainers: sorted.slice(0, 3),
      losers: sorted.slice(-3).reverse(),
    };
  }, [listing.data]);

  const macro = useMemo(
    () =>
      MACRO_IDS.map((id) => economy.data?.indicators.find((i) => i.id === id)).filter(
        (i): i is NonNullable<typeof i> => Boolean(i),
      ),
    [economy.data],
  );

  const mood =
    pulse.total === 0
      ? null
      : pulse.advancers > pulse.decliners * 1.3
        ? 'Broadly higher'
        : pulse.decliners > pulse.advancers * 1.3
          ? 'Broadly lower'
          : 'Mixed';

  return (
    <Panel icon={Globe} title="Market pulse" subtitle="Pakistan Stock Exchange & economy" to="/market" accent="var(--viz-2)" className={className}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          {listing.isLoading ? (
            <PanelSkeleton rows={3} />
          ) : pulse.total === 0 ? (
            <p className="text-sm text-text-muted">PSX listing unavailable right now.</p>
          ) : (
            <>
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-text">{mood}</p>
                  <p className="text-[11px] text-text-subtle nums">{pulse.total} stocks</p>
                </div>
                <div className="mt-2 flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-surface-sunken">
                  <div className="dash-grow h-full rounded-l-full bg-positive" style={{ width: `${(pulse.advancers / pulse.total) * 100}%` }} />
                  <div className="dash-grow h-full bg-text-subtle/50" style={{ width: `${(pulse.unchanged / pulse.total) * 100}%` }} />
                  <div className="dash-grow h-full rounded-r-full bg-negative" style={{ width: `${(pulse.decliners / pulse.total) * 100}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[11px] nums">
                  <span className="text-positive">▲ {pulse.advancers} up</span>
                  <span className="text-text-subtle">{pulse.unchanged} flat</span>
                  <span className="text-negative">▼ {pulse.decliners} down</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <MoverList title="Top gainers" rows={pulse.gainers} />
                <MoverList title="Top losers" rows={pulse.losers} />
              </div>
            </>
          )}
        </div>

        <div className="min-w-0">
          <p className="mb-2 text-xs font-medium text-text-muted">Economy</p>
          {economy.isLoading ? (
            <PanelSkeleton rows={3} />
          ) : macro.length === 0 ? (
            <p className="text-sm text-text-muted">Economic data unavailable right now.</p>
          ) : (
            <ul className="space-y-2">
              {macro.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-sunken/50 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs text-text">{m.label}</p>
                    <p className="text-[10px] text-text-subtle">{m.periodLabel}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-text nums">
                      {m.value === null ? '—' : formatIndicator(m.value, m.unit)}
                    </p>
                    {m.changePercent !== null ? (
                      // Neutral ink on purpose: rising CPI or a weaker rupee is
                      // not "good", so green/red would mislead here.
                      <p className="text-[10px] text-text-muted nums">
                        {formatPercent(m.changePercent, 1)} {m.changeBasis}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  );
}

function MoverList({ title, rows }: { title: string; rows: MarketRow[] }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[11px] text-text-muted">{title}</p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.symbol}>
            <Link
              to={`/asset/${encodeURIComponent(r.symbol)}`}
              className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-xs transition-colors hover:bg-surface-raised/70"
            >
              <span className="truncate font-medium text-text">{r.symbol}</span>
              <span className={cn('shrink-0 font-semibold nums', r.changePercent >= 0 ? 'text-positive' : 'text-negative')}>
                {formatPercent(r.changePercent, 1)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Passive income: what the book pays a year, and the next payouts — with the
 * one thing that is actionable called out, whether an ex-date is still ahead.
 */
import { Coins, CalendarDays } from 'lucide-react';
import { useDividendCalendar } from '@/features/planning/useDividendCalendar';
import { usePortfolio } from '@/features/portfolio/usePortfolio';
import { cn } from '@/lib/utils';
import { Panel, PanelEmpty, PanelSkeleton } from './Panel';
import { useMoney } from './useMoney';

export function DividendsPanel({ className }: { className?: string }) {
  const calendar = useDividendCalendar();
  const { convert, holdings } = usePortfolio();
  const { money } = useMoney();

  const hasEquities = holdings.some((h) => h.assetClass === 'stock');
  const upcoming = calendar.upcoming.filter((u) => u.daysToExDate >= -14).slice(0, 3);

  return (
    <Panel icon={Coins} title="Dividends" subtitle="Income your holdings pay" to="/planning" accent="var(--viz-4)" className={className}>
      {!hasEquities ? (
        <PanelEmpty
          icon={Coins}
          title="No dividend payers"
          body="Hold PSX equities to see projected income and upcoming book closures here."
          to="/market"
          cta="Browse the market"
        />
      ) : calendar.isLoading ? (
        <PanelSkeleton rows={3} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[11px] text-text-muted">Projected a year</p>
              <p className="mt-0.5 text-lg font-semibold text-text nums">
                {money(calendar.projectedAnnualTotal, { compact: true })}
              </p>
              <p className="text-[11px] text-text-subtle nums">
                ≈ {money(calendar.projectedAnnualTotal / 12, { compact: true })} / month
              </p>
            </div>
            <div>
              <p className="text-[11px] text-text-muted">Yield on cost</p>
              <p className="mt-0.5 text-lg font-semibold text-text nums">
                {calendar.portfolioYieldOnCost !== null ? `${calendar.portfolioYieldOnCost.toFixed(1)}%` : '—'}
              </p>
              <p className="text-[11px] text-text-subtle">On what you paid</p>
            </div>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-text-muted">
              <CalendarDays className="size-3.5" aria-hidden />
              Upcoming
            </p>
            {upcoming.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-3 py-3 text-center text-xs text-text-muted">
                No announced book closures on your holdings.
              </p>
            ) : (
              <ul className="space-y-2">
                {upcoming.map((u) => (
                  <li
                    key={`${u.symbol}-${u.exDate}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-sunken/50 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text">{u.symbol}</p>
                      <p className="text-[11px] text-text-subtle">Ex-date {u.exDate}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium text-text nums">{money(convert(u.total, u.currency), { compact: true })}</p>
                      <span
                        className={cn(
                          'text-[10px] font-medium',
                          u.stillCapturable ? (u.daysToExDate <= 3 ? 'text-warning' : 'text-positive') : 'text-text-subtle',
                        )}
                      >
                        {u.stillCapturable
                          ? u.daysToExDate === 0
                            ? 'Ex-date today'
                            : `In ${u.daysToExDate} day${u.daysToExDate === 1 ? '' : 's'}`
                          : 'Ex-date passed'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

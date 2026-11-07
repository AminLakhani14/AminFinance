/**
 * Which of your holdings moved most today — the first thing people look for
 * after the total, and otherwise buried in a sortable table.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Activity } from 'lucide-react';
import { usePortfolio } from '@/features/portfolio/usePortfolio';
import { useIssuerLogos } from '@/features/market/useIssuerLogos';
import { InstrumentLogo } from '@/components/ui/InstrumentLogo';
import { formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Panel, PanelSkeleton } from './Panel';
import { useMoney } from './useMoney';

export function MoversPanel({ className }: { className?: string }) {
  const { holdings, convert, isLoading } = usePortfolio();
  const { money } = useMoney();

  const movers = useMemo(() => {
    const priced = holdings.filter((h) => h.currentPrice > 0);
    const sorted = [...priced].sort((a, b) => b.dayChangePercent - a.dayChangePercent);
    if (sorted.length <= 6) return sorted;
    return [...sorted.slice(0, 3), ...sorted.slice(-3)];
  }, [holdings]);

  const logoSymbols = useMemo(
    () => movers.filter((h) => h.assetClass === 'stock').map((h) => h.symbol),
    [movers],
  );
  const logos = useIssuerLogos(logoSymbols);

  const up = holdings.filter((h) => h.dayChangePercent > 0).length;
  const down = holdings.filter((h) => h.dayChangePercent < 0).length;

  return (
    <Panel
      icon={Activity}
      title="Today's movers"
      subtitle={`${up} up · ${down} down in your portfolio`}
      to="/portfolio"
      accent="var(--viz-5)"
      className={className}
    >
      {isLoading && movers.length === 0 ? (
        <PanelSkeleton rows={5} />
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {movers.map((h) => {
            const positive = h.dayChangePercent > 0;
            const negative = h.dayChangePercent < 0;
            return (
              <li key={h.symbol}>
                <Link
                  to={`/asset/${encodeURIComponent(h.symbol)}`}
                  className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-surface-raised/70"
                >
                  <InstrumentLogo
                    symbol={h.symbol}
                    assetClass={h.assetClass}
                    currency={h.currency}
                    logoUrl={logos.get(h.symbol)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">{h.symbol}</p>
                    <p className="text-[11px] text-text-subtle nums">
                      {money(convert(h.dayChange, h.currency), { compact: true, signed: true })}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-semibold nums',
                      positive ? 'bg-positive/12 text-positive' : negative ? 'bg-negative/12 text-negative' : 'bg-surface-sunken text-text-muted',
                    )}
                  >
                    {positive ? <ArrowUp className="size-3" aria-hidden /> : negative ? <ArrowDown className="size-3" aria-hidden /> : null}
                    {formatPercent(h.dayChangePercent)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

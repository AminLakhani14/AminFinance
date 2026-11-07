/**
 * Portfolio value over time, and what it is made of.
 */
import { useMemo } from 'react';
import { ChartLine, PieChart } from 'lucide-react';
import type { AssetClass } from '@aminfinance/shared';
import { AreaChart, type AreaPoint } from '@/components/charts/AreaChart';
import { DonutChart } from '@/components/charts/DonutChart';
import { usePortfolio } from '@/features/portfolio/usePortfolio';
import { useGetCandlesQuery } from '@/services/endpoints';
import { Panel } from './Panel';

const CLASS_LABEL: Record<AssetClass, string> = {
  stock: 'PSX stocks',
  crypto: 'Crypto',
  commodity: 'Metals',
};

/**
 * Value history.
 *
 * Built from the largest holding's price series with quantities held constant,
 * so it shows how the *current* book would have moved — not actual past
 * performance, since we don't have per-day historical positions. The subtitle
 * says so; presenting it as realised history would be a lie. The recorded
 * series lives in the hero sparkline and on Planning.
 */
export function PortfolioValuePanel({ className }: { className?: string }) {
  const { holdings, convert, displayCurrency, summary } = usePortfolio();
  const anchor = holdings[0];
  const { data } = useGetCandlesQuery(
    { symbol: anchor?.symbol ?? '', interval: '1d', limit: 180 },
    { skip: !anchor },
  );

  const points = useMemo((): AreaPoint[] => {
    if (!data || !anchor) return [];
    const latest = data.candles[data.candles.length - 1]?.close ?? 1;
    const totalToday = holdings.reduce((sum, h) => sum + convert(h.marketValue, h.currency), 0);
    return data.candles.map((c) => ({
      timestamp: c.time * 1000,
      value: (c.close / latest) * totalToday,
    }));
  }, [data, anchor, holdings, convert]);

  return (
    <Panel
      icon={ChartLine}
      title="Portfolio value"
      subtitle="Today's holdings replayed over 6 months · dashed line is what you paid"
      to="/analytics"
      linkLabel="Analytics"
      accent="var(--viz-1)"
      className={className}
    >
      <AreaChart
        data={points}
        currency={displayCurrency}
        baseline={summary.totalCostBasis > 0 ? summary.totalCostBasis : null}
      />
    </Panel>
  );
}

export function AllocationPanel({ className }: { className?: string }) {
  const { holdings, convert, displayCurrency } = usePortfolio();

  const allocation = useMemo(
    () => holdings.map((h) => ({ symbol: h.symbol, value: convert(h.marketValue, h.currency) })),
    [holdings, convert],
  );

  const byClass = useMemo(() => {
    const totals = new Map<AssetClass, number>();
    for (const h of holdings) {
      totals.set(h.assetClass, (totals.get(h.assetClass) ?? 0) + convert(h.marketValue, h.currency));
    }
    const sum = [...totals.values()].reduce((s, v) => s + v, 0);
    return [...totals.entries()]
      .map(([cls, value]) => ({ cls, share: sum > 0 ? (value / sum) * 100 : 0 }))
      .sort((a, b) => b.share - a.share);
  }, [holdings, convert]);

  return (
    <Panel icon={PieChart} title="Allocation" subtitle="Share of market value" to="/portfolio" accent="var(--viz-2)" className={className}>
      {byClass.length > 1 ? (
        // Asset-class split as text chips rather than a second chart: two or
        // three shares are a sentence, not a visual.
        <div className="mb-4 flex flex-wrap gap-2">
          {byClass.map(({ cls, share }) => (
            <span
              key={cls}
              className="rounded-full border border-border bg-surface-sunken/60 px-2.5 py-1 text-[11px] text-text-muted"
            >
              {CLASS_LABEL[cls]} <span className="font-semibold text-text nums">{share.toFixed(0)}%</span>
            </span>
          ))}
        </div>
      ) : null}
      <DonutChart data={allocation} currency={displayCurrency} size={180} />
    </Panel>
  );
}

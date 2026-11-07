/**
 * This month's money in and out, plus the six months before it.
 *
 * The figures are the budget page's own (`useBudget`), so a number here
 * always matches the sheet it links to.
 */
import { useState } from 'react';
import { Receipt, Wallet } from 'lucide-react';
import { useBudget } from '@/features/budget/useBudget';
import {
  categoryLabel,
  currentMonth,
  formatMonth,
  formatMonthShort,
  shiftMonth,
  type MonthlyPoint,
} from '@/lib/calc/budget';
import { formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Panel, PanelEmpty, PanelSkeleton, Takeaway } from './Panel';
import { Ring } from './Ring';
import { useMoney } from './useMoney';

const INCOME = 'var(--viz-3)';
const SPENT = 'var(--viz-4)';

export function CashFlowPanel({ className }: { className?: string }) {
  const month = currentMonth();
  const budget = useBudget(month, shiftMonth(month, -1));
  const { money } = useMoney();

  const { summary, previous } = budget;
  const rate = summary.savingsRate;
  const spendDelta =
    previous.expenses > 0 ? ((summary.expenses - previous.expenses) / previous.expenses) * 100 : null;

  return (
    <Panel
      icon={Receipt}
      title="Cash flow"
      subtitle={formatMonth(month)}
      to="/expenses"
      accent={INCOME}
      className={className}
    >
      {budget.isLoading ? (
        <PanelSkeleton rows={4} />
      ) : budget.isBookEmpty ? (
        <PanelEmpty
          icon={Wallet}
          title="No budget recorded yet"
          body="Fill in this month's income and spending to see where your money goes and how much you keep."
          to="/expenses"
          cta="Open the budget sheet"
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-6 md:grid-cols-[auto_minmax(0,1fr)]">
            {/* Headline figures */}
            <div className="flex items-center gap-5">
              <Ring
                value={rate !== null ? Math.max(0, rate) / 100 : 0}
                size={104}
                thickness={9}
                color={rate !== null && rate < 0 ? 'var(--negative)' : INCOME}
                label="Savings rate this month"
              >
                <div>
                  <p className="text-xl font-semibold text-text nums">
                    {rate !== null ? `${rate.toFixed(0)}%` : '—'}
                  </p>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-text-subtle">kept</p>
                </div>
              </Ring>
              <dl className="space-y-2 text-sm">
                <Figure swatch={INCOME} label="Income" value={money(summary.income)} />
                <Figure swatch={SPENT} label="Spent" value={money(summary.expenses)} />
                <Figure
                  label="Saved"
                  value={money(summary.saved, { signed: true })}
                  tone={summary.saved < 0 ? 'text-negative' : 'text-text'}
                />
              </dl>
            </div>

            <FlowBars points={budget.trend.slice(-6)} />
          </div>

          {budget.expenseCategories.length > 0 ? (
            <div>
              <p className="mb-2 text-xs font-medium text-text-muted">Where it went</p>
              <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                {budget.expenseCategories.slice(0, 6).map((c) => (
                  <li key={c.category} className="min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-text">{categoryLabel(c.category)}</span>
                      <span className="shrink-0 text-text-muted nums">
                        {money(c.amount, { compact: true })} · {(c.share * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                      <div
                        className="dash-grow h-full rounded-full"
                        style={{ width: `${Math.max(c.share * 100, 2)}%`, background: SPENT }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <Takeaway>
            {budget.isEmpty ? (
              <>Nothing recorded for {formatMonth(month)} yet — open the sheet to fill it in.</>
            ) : summary.saved < 0 ? (
              <>
                Spending is ahead of income by{' '}
                <span className="font-medium text-text">{money(-summary.saved)}</span> so far this month.
              </>
            ) : (
              <>
                So far you have kept <span className="font-medium text-text">{money(summary.saved)}</span>
                {rate !== null ? ` — ${rate.toFixed(0)}% of what came in` : ''}.
              </>
            )}
            {spendDelta !== null && !budget.isEmpty ? (
              <>
                {' '}Spending is {formatPercent(spendDelta, 0)} vs last month
                {spendDelta > 0 ? ' (month still in progress)' : ''}.
              </>
            ) : null}
          </Takeaway>
        </div>
      )}
    </Panel>
  );
}

function Figure({
  swatch,
  label,
  value,
  tone = 'text-text',
}: {
  swatch?: string;
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span
        className="size-2.5 shrink-0 rounded-sm"
        style={swatch ? { background: swatch } : { boxShadow: 'inset 0 0 0 1.5px var(--text-subtle)' }}
        aria-hidden
      />
      <dt className="w-14 text-xs text-text-muted">{label}</dt>
      <dd className={cn('font-semibold nums', tone)}>{value}</dd>
    </div>
  );
}

/**
 * Income vs spending, grouped by month. Two series on one axis (same unit),
 * so a legend sits above and hovering a month reads out both values.
 */
function FlowBars({ points }: { points: MonthlyPoint[] }) {
  const { money } = useMoney();
  const [active, setActive] = useState<number | null>(null);

  if (points.length === 0) return null;

  const max = Math.max(1, ...points.flatMap((p) => [p.income, p.expenses]));
  const shown = points[active ?? points.length - 1]!;

  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-3 text-text-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-sm" style={{ background: INCOME }} aria-hidden />
            Income
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-sm" style={{ background: SPENT }} aria-hidden />
            Spent
          </span>
        </div>
        <p className="text-text-subtle nums" aria-live="polite">
          <span className="text-text-muted">{formatMonthShort(shown.month)}:</span> {money(shown.income, { compact: true })}{' '}
          in · {money(shown.expenses, { compact: true })} out
        </p>
      </div>

      <div className="flex items-end gap-1.5 border-b border-viz-axis" onMouseLeave={() => setActive(null)}>
        {points.map((p, i) => {
          const isActive = (active ?? points.length - 1) === i;
          return (
            <button
              type="button"
              key={p.month}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              aria-label={`${formatMonth(p.month)}: income ${money(p.income)}, spent ${money(p.expenses)}`}
              className={cn(
                'flex h-28 flex-1 items-end justify-center gap-[2px] rounded-t-md px-1 transition-colors',
                isActive ? 'bg-surface-raised/60' : 'hover:bg-surface-raised/40',
              )}
            >
              <Bar value={p.income} max={max} color={INCOME} />
              <Bar value={p.expenses} max={max} color={SPENT} />
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1.5">
        {points.map((p, i) => (
          <span
            key={p.month}
            className={cn(
              'flex-1 text-center text-[10px]',
              (active ?? points.length - 1) === i ? 'text-text' : 'text-text-subtle',
            )}
          >
            {formatMonthShort(p.month)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = value > 0 ? Math.max((value / max) * 100, 2) : 0;
  return (
    <span
      className="dash-rise w-full max-w-3.5 rounded-t-[4px]"
      style={{ height: `${pct}%`, background: color }}
      aria-hidden
    />
  );
}

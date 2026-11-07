/**
 * Obligations and safety net: zakat, emergency runway, and debt.
 *
 * Grouped because each answers "what do I owe, and could I cover a bad
 * month" — the defensive half of the balance sheet.
 */
import { CalendarClock, HandCoins, LifeBuoy, Scale, ShieldCheck } from 'lucide-react';
import { useZakat } from '@/features/planning/useZakat';
import { useWealth, runwayMonths } from '@/features/planning/useWealth';
import { useSurplus } from '@/features/planning/useSurplus';
import { cn } from '@/lib/utils';
import { Panel, PanelSkeleton } from './Panel';
import { Ring } from './Ring';
import { useMoney } from './useMoney';

export function SafetyPanel({ className }: { className?: string }) {
  const zakat = useZakat();
  const wealth = useWealth();
  const surplus = useSurplus();
  const { money } = useMoney();

  const a = zakat.assessment;
  const nisabProgress = a && a.nisab > 0 ? a.netWealth / a.nisab : 0;
  const runway = runwayMonths(wealth.liquidCash, surplus.baselineExpenses);

  return (
    <Panel icon={Scale} title="Zakat & safety net" subtitle="What you owe and what protects you" to="/planning" accent="var(--viz-6)" className={className}>
      {zakat.isLoading && !a ? (
        <PanelSkeleton rows={4} />
      ) : (
        <div className="space-y-4">
          {/* Zakat */}
          <div className="flex items-center gap-4">
            <Ring
              value={Math.min(nisabProgress, 1)}
              size={92}
              thickness={8}
              color={a?.due ? 'var(--viz-6)' : 'var(--text-subtle)'}
              label="Zakatable wealth as a share of nisab"
            >
              <div>
                <p className="text-base font-semibold text-text nums">
                  {zakat.nisabUnavailable ? '—' : `${Math.min(999, nisabProgress * 100).toFixed(0)}%`}
                </p>
                <p className="text-[9px] uppercase tracking-[0.14em] text-text-subtle">of nisab</p>
              </div>
            </Ring>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs text-text-muted">
                <HandCoins className="size-3.5" aria-hidden />
                Zakat {a?.due ? 'due' : 'status'}
              </p>
              <p className="mt-0.5 text-lg font-semibold text-text nums">
                {zakat.nisabUnavailable
                  ? 'Nisab unavailable'
                  : a?.due
                    ? money(a.amount)
                    : 'Below nisab'}
              </p>
              <p className="text-[11px] text-text-subtle nums">
                {a && !zakat.nisabUnavailable
                  ? `Nisab ${money(a.nisab, { compact: true })} · ${a.basis} basis`
                  : 'Metal prices could not be fetched'}
              </p>
              {zakat.daysToAnniversary !== null ? (
                <p
                  className={cn(
                    'mt-1 inline-flex items-center gap-1 text-[11px]',
                    zakat.daysToAnniversary <= 30 ? 'text-warning' : 'text-text-muted',
                  )}
                >
                  <CalendarClock className="size-3" aria-hidden />
                  {zakat.daysToAnniversary === 0 ? 'Zakat date is today' : `${zakat.daysToAnniversary} days to your zakat date`}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <MiniStat
              icon={LifeBuoy}
              label="Emergency runway"
              value={runway !== null ? `${runway.toFixed(1)} months` : '—'}
              hint={
                runway === null
                  ? 'Needs cash + budget'
                  : runway >= 6
                    ? 'Comfortable cushion'
                    : runway >= 3
                      ? 'Aim for 6 months'
                      : 'Thin — build it up'
              }
              tone={runway === null ? undefined : runway >= 6 ? 'good' : runway >= 3 ? 'fair' : 'poor'}
            />
            <MiniStat
              icon={ShieldCheck}
              label="Debt outstanding"
              value={money(wealth.debts, { compact: true })}
              hint={
                wealth.liabilities.length === 0
                  ? 'Debt-free'
                  : `${wealth.liabilities.length} debt${wealth.liabilities.length === 1 ? '' : 's'}`
              }
              tone={wealth.debts <= 0 ? 'good' : undefined}
            />
          </div>
        </div>
      )}
    </Panel>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: typeof LifeBuoy;
  label: string;
  value: string;
  hint: string;
  tone?: 'good' | 'fair' | 'poor' | undefined;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-sunken/50 p-3">
      <p className="flex items-center gap-1.5 text-[11px] text-text-muted">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </p>
      <p className="mt-1 truncate text-sm font-semibold text-text nums">{value}</p>
      <p
        className={cn(
          'mt-0.5 text-[11px]',
          tone === 'good' ? 'text-positive' : tone === 'fair' ? 'text-warning' : tone === 'poor' ? 'text-negative' : 'text-text-subtle',
        )}
      >
        {hint}
      </p>
    </div>
  );
}

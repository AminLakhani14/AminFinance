/**
 * Savings goals at a glance: how far along, and whether the surplus gets
 * there in time. Projections come straight from `useGoals`, which funds goals
 * in priority order rather than pretending each gets the whole surplus.
 */
import { Target } from 'lucide-react';
import { useGoals } from '@/features/planning/useGoals';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Panel, PanelEmpty, PanelSkeleton, Takeaway } from './Panel';
import { useMoney } from './useMoney';

export function GoalsPanel({ className }: { className?: string }) {
  const goals = useGoals();
  const { money } = useMoney();

  return (
    <Panel icon={Target} title="Goals" subtitle="Progress and pace" to="/planning" accent="var(--viz-7)" className={className}>
      {goals.isLoading ? (
        <PanelSkeleton rows={3} />
      ) : goals.isEmpty ? (
        <PanelEmpty
          icon={Target}
          title="No goals yet"
          body="Hajj, a car, an emergency fund — set a target and see when your surplus gets you there."
          to="/planning"
          cta="Set a goal"
        />
      ) : (
        <div className="flex h-full flex-col gap-4">
          <ul className="space-y-4">
            {goals.rows.slice(0, 4).map(({ goal, projection }) => {
              const pct = goal.targetAmount > 0 ? Math.min(100, (goal.saved / goal.targetAmount) * 100) : 0;
              const status =
                projection.remaining <= 0
                  ? { label: 'Reached', tone: 'text-positive border-positive/30 bg-positive/10' }
                  : projection.onTrack === true
                    ? { label: 'On track', tone: 'text-positive border-positive/30 bg-positive/10' }
                    : projection.onTrack === false
                      ? {
                          label:
                            projection.monthsBehind !== null
                              ? `${Math.ceil(projection.monthsBehind)} mo behind`
                              : 'Behind',
                          tone: 'text-warning border-warning/30 bg-warning/10',
                        }
                      : projection.projectedDate
                        ? { label: `ETA ${formatDate(projection.projectedDate)}`, tone: 'text-text-muted border-border' }
                        : { label: 'Waiting for surplus', tone: 'text-text-muted border-border' };

              return (
                <li key={goal.id}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-text">{goal.label}</span>
                    <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium', status.tone)}>
                      {status.label}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-sunken">
                    <div className="dash-grow dash-goal-fill h-full rounded-full" style={{ width: `${Math.max(pct, 2)}%` }} />
                  </div>
                  <p className="mt-1.5 flex justify-between text-[11px] text-text-muted nums">
                    <span>
                      {money(goal.saved, { compact: true })} of {money(goal.targetAmount, { compact: true })}
                    </span>
                    <span>{pct.toFixed(0)}%</span>
                  </p>
                </li>
              );
            })}
          </ul>
          <Takeaway className="mt-auto">
            {goals.monthlyRate !== null && goals.monthlyRate > 0 ? (
              <>
                Your dependable surplus of <span className="font-medium text-text">{money(goals.monthlyRate)}</span> a
                month funds these in priority order.
              </>
            ) : (
              <>Record a few months of budget so goals can be projected from what you reliably save.</>
            )}
          </Takeaway>
        </div>
      )}
    </Panel>
  );
}

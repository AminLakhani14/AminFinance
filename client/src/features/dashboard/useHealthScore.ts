/**
 * Wires the health score to the app's existing hooks. No figure here is new —
 * each one is read from the hook that already owns it, so the score cannot
 * disagree with the page a factor links to.
 */
import { useMemo } from 'react';
import { usePortfolio } from '@/features/portfolio/usePortfolio';
import { useWealth, runwayMonths } from '@/features/planning/useWealth';
import { useSurplus } from '@/features/planning/useSurplus';
import { useGoals } from '@/features/planning/useGoals';
import { useBudget } from '@/features/budget/useBudget';
import { currentMonth, shiftMonth } from '@/lib/calc/budget';
import { computeHealth, type HealthScore } from './healthScore';

export function useHealthScore(): HealthScore & { isLoading: boolean } {
  const { holdings } = usePortfolio();
  const wealth = useWealth();
  const surplus = useSurplus();
  const goals = useGoals();

  const month = currentMonth();
  const budget = useBudget(month, shiftMonth(month, -1));

  return useMemo(() => {
    // The last *completed* month: the current one has its income booked on
    // day one and its spending trickling in, so it reads as a great month
    // every month until the 30th.
    const savingsRate =
      budget.previous.income > 0 ? budget.previous.savingsRate : budget.summary.savingsRate;

    const runway =
      wealth.accounts.length > 0 ? runwayMonths(wealth.liquidCash, surplus.baselineExpenses) : null;

    const assets = wealth.investments + wealth.cash;
    const debtRatio = assets > 0 ? wealth.debts / assets : null;

    const top = holdings[0];

    const dated = goals.rows.filter((r) => r.projection.onTrack !== null);
    const goalsInput =
      dated.length > 0
        ? { onTrack: dated.filter((r) => r.projection.onTrack).length, total: dated.length }
        : null;

    return {
      ...computeHealth({
        savingsRate,
        runwayMonths: runway,
        debtRatio,
        topHoldingShare: top ? top.allocationPercent : null,
        topHoldingSymbol: top ? top.symbol : null,
        goals: goalsInput,
      }),
      isLoading: wealth.isLoading || budget.isLoading || goals.isLoading,
    };
  }, [budget, wealth, surplus.baselineExpenses, holdings, goals]);
}

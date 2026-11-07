/**
 * A single 0–100 read on financial health, built from five signals the app
 * already measures.
 *
 * Deliberately transparent: the score is the plain average of the factors
 * that have data, and every factor is shown beside it with its own value and
 * target. A black-box number would invite trust it has not earned; a
 * breakdown tells the reader which lever to pull.
 *
 * A missing input is skipped, not scored as zero. Someone who has not
 * recorded a budget has an unknown savings rate, not a 0% one, and dragging
 * their score down for it would punish using fewer features.
 */

export type FactorStatus = 'good' | 'fair' | 'poor';
export type HealthBand = 'strong' | 'steady' | 'needs-work' | 'at-risk';

export interface HealthFactor {
  key: 'savings' | 'runway' | 'debt' | 'diversification' | 'goals';
  label: string;
  /** The measured value, formatted. */
  value: string;
  /** 0..100. */
  score: number;
  status: FactorStatus;
  /** The target, in words — what "good" looks like. */
  target: string;
}

export interface HealthInput {
  /** Percent of take-home saved, last completed month. */
  savingsRate: number | null;
  /** Months of median spending covered by liquid cash. */
  runwayMonths: number | null;
  /** Debts / (investments + cash), 0..1+. */
  debtRatio: number | null;
  /** Largest holding's share of the portfolio, 0..100. */
  topHoldingShare: number | null;
  topHoldingSymbol: string | null;
  goals: { onTrack: number; total: number } | null;
}

export interface HealthScore {
  score: number | null;
  band: HealthBand | null;
  factors: HealthFactor[];
  /** Signals with no data yet, each with what would unlock it. */
  missing: Array<{ label: string; unlock: string; to: string }>;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

export function computeHealth(input: HealthInput): HealthScore {
  const factors: HealthFactor[] = [];
  const missing: HealthScore['missing'] = [];

  if (input.savingsRate !== null && Number.isFinite(input.savingsRate)) {
    const r = input.savingsRate;
    factors.push({
      key: 'savings',
      // "Last month" because the cash-flow panel shows the month in progress,
      // and two different percentages under one name would read as a bug.
      label: 'Savings rate (last month)',
      value: `${r.toFixed(0)}%`,
      score: clamp((r / 20) * 100),
      status: r >= 15 ? 'good' : r >= 5 ? 'fair' : 'poor',
      target: 'Save 20% of take-home',
    });
  } else {
    missing.push({ label: 'Savings rate', unlock: 'Record a month of income and spending', to: '/expenses' });
  }

  if (input.runwayMonths !== null && Number.isFinite(input.runwayMonths)) {
    const m = input.runwayMonths;
    factors.push({
      key: 'runway',
      label: 'Emergency runway',
      value: `${m.toFixed(1)} mo`,
      score: clamp((m / 6) * 100),
      status: m >= 6 ? 'good' : m >= 3 ? 'fair' : 'poor',
      target: '6 months of spending in liquid cash',
    });
  } else {
    missing.push({ label: 'Emergency runway', unlock: 'Add a cash account and a month of spending', to: '/planning' });
  }

  if (input.debtRatio !== null && Number.isFinite(input.debtRatio)) {
    const d = input.debtRatio * 100;
    factors.push({
      key: 'debt',
      label: 'Debt load',
      value: `${d.toFixed(0)}%`,
      score: clamp(100 - (d / 40) * 100),
      status: d <= 10 ? 'good' : d <= 30 ? 'fair' : 'poor',
      target: 'Debt under 10% of what you own',
    });
  }

  if (input.topHoldingShare !== null && Number.isFinite(input.topHoldingShare)) {
    const s = input.topHoldingShare;
    factors.push({
      key: 'diversification',
      label: 'Diversification',
      value: input.topHoldingSymbol ? `${input.topHoldingSymbol} ${s.toFixed(0)}%` : `${s.toFixed(0)}%`,
      score: clamp(((60 - s) / 40) * 100),
      status: s <= 25 ? 'good' : s <= 40 ? 'fair' : 'poor',
      target: 'No single holding above 25%',
    });
  } else {
    missing.push({ label: 'Diversification', unlock: 'Add your first holding', to: '/portfolio' });
  }

  if (input.goals && input.goals.total > 0) {
    const pct = (input.goals.onTrack / input.goals.total) * 100;
    factors.push({
      key: 'goals',
      label: 'Goals on track',
      value: `${input.goals.onTrack} of ${input.goals.total}`,
      score: clamp(pct),
      status: pct >= 75 ? 'good' : pct >= 50 ? 'fair' : 'poor',
      target: 'Every dated goal funded in time',
    });
  } else {
    missing.push({ label: 'Goals', unlock: 'Set a savings goal with a target date', to: '/planning' });
  }

  if (factors.length === 0) return { score: null, band: null, factors, missing };

  const score = Math.round(factors.reduce((sum, f) => sum + f.score, 0) / factors.length);
  const band: HealthBand =
    score >= 75 ? 'strong' : score >= 50 ? 'steady' : score >= 25 ? 'needs-work' : 'at-risk';

  return { score, band, factors, missing };
}

export const BAND_LABEL: Record<HealthBand, string> = {
  strong: 'Strong',
  steady: 'Steady',
  'needs-work': 'Needs work',
  'at-risk': 'At risk',
};

/** Status tokens — reserved for state, never reused as a series colour. */
export function statusColor(status: FactorStatus): string {
  return status === 'good' ? 'var(--positive)' : status === 'fair' ? 'var(--warning)' : 'var(--negative)';
}

export function bandColor(band: HealthBand): string {
  switch (band) {
    case 'strong':
      return 'var(--positive)';
    case 'steady':
      return 'var(--accent)';
    case 'needs-work':
      return 'var(--warning)';
    case 'at-risk':
      return 'var(--negative)';
  }
}

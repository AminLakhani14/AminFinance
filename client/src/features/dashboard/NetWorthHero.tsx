/**
 * The top of the page: what you are worth, what it is made of, and how
 * healthy the whole picture is.
 *
 * Net worth leads rather than portfolio value, because it is the number the
 * rest of the app adds up to — investments plus cash minus debt. The
 * portfolio-only figures sit in the strip underneath.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CircleDashed,
  XCircle,
} from 'lucide-react';
import { db } from '@/lib/db';
import { useWealth } from '@/features/planning/useWealth';
import { usePortfolio } from '@/features/portfolio/usePortfolio';
import { HeroVisual } from '@/components/three/HeroVisual';
import { Sparkline } from '@/components/charts/Sparkline';
import { StatTile } from '@/components/ui/StatTile';
import { formatDate, formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Ring } from './Ring';
import { useMoney } from './useMoney';
import { useHealthScore } from './useHealthScore';
import { BAND_LABEL, bandColor, statusColor, type FactorStatus } from './healthScore';

export function NetWorthHero() {
  const wealth = useWealth();
  const { summary } = usePortfolio();
  const { money } = useMoney();

  const snapshots = useLiveQuery(() => db.snapshots.orderBy('timestamp').toArray(), []);
  const trend = useMemo(() => (snapshots ?? []).slice(-90).map((s) => s.totalValue), [snapshots]);
  const trendChange = useMemo(() => {
    const list = snapshots ?? [];
    // Compare against ~30 days ago, or the oldest point if the series is younger.
    const last = list[list.length - 1];
    const cutoff = Date.now() - 30 * 86_400_000;
    const base = list.find((s) => s.timestamp >= cutoff) ?? list[0];
    if (!last || !base || base === last || base.totalValue === 0) return null;
    return {
      absolute: last.totalValue - base.totalValue,
      percent: ((last.totalValue - base.totalValue) / Math.abs(base.totalValue)) * 100,
      since: base.timestamp,
    };
  }, [snapshots]);

  const assets = wealth.investments + wealth.cash;
  const investShare = assets > 0 ? (wealth.investments / assets) * 100 : 0;
  const cashShare = assets > 0 ? 100 - investShare : 0;
  const up = summary.dayChange >= 0;

  return (
    <section
      aria-label="Net worth and financial health"
      className="dash-hero relative overflow-hidden rounded-card border border-border bg-surface backdrop-blur-xl"
    >
      {/* Atmosphere only — every reading below is text. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 opacity-90" aria-hidden>
        <HeroVisual changePercent={summary.dayChangePercent} />
      </div>
      <div className="dash-hero__sheen" aria-hidden />

      <div className="relative grid gap-8 p-5 md:p-7 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* ---------------------------------------------------------- Net worth */}
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-text-subtle">
            Net worth
          </p>

          <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-3">
            {wealth.isLoading ? (
              <div className="h-12 w-64 animate-pulse rounded-lg bg-surface-sunken" />
            ) : (
              <p className="dash-figure nums text-4xl font-semibold tracking-[-0.04em] md:text-5xl">
                {money(wealth.netWorth)}
              </p>
            )}
            {trend.length >= 3 ? (
              <div className="pb-1.5" title="Recorded net worth, last 90 days">
                <Sparkline
                  values={trend}
                  direction={trendChange && trendChange.absolute < 0 ? 'down' : 'up'}
                  width={132}
                  height={40}
                />
              </div>
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            {summary.holdingsCount > 0 ? (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium nums',
                  up ? 'border-positive/25 bg-positive/10 text-positive' : 'border-negative/25 bg-negative/10 text-negative',
                )}
              >
                {up ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}
                {money(summary.dayChange, { signed: true })} ({formatPercent(summary.dayChangePercent)}) today
              </span>
            ) : null}
            {trendChange ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-sunken/60 px-2.5 py-1 text-text-muted nums">
                {money(trendChange.absolute, { signed: true })} ({formatPercent(trendChange.percent, 1)}) since{' '}
                {formatDate(trendChange.since)}
              </span>
            ) : null}
          </div>

          {/* Composition: what the assets side is made of. Debt is shown on
              its own line rather than as a negative segment, because a bar
              that extends left of zero reads as a rendering bug. */}
          <div className="mt-6">
            <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-surface-sunken">
              {assets > 0 ? (
                <>
                  <div
                    className="dash-grow h-full rounded-l-full"
                    style={{ width: `${investShare}%`, background: 'var(--viz-1)' }}
                  />
                  <div
                    className="dash-grow h-full rounded-r-full"
                    style={{ width: `${cashShare}%`, background: 'var(--viz-3)' }}
                  />
                </>
              ) : null}
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-3 text-xs">
              <Legend swatch="var(--viz-1)" label="Investments" value={money(wealth.investments, { compact: true })} share={investShare} />
              <Legend swatch="var(--viz-3)" label="Cash" value={money(wealth.cash, { compact: true })} share={cashShare} />
              <Legend swatch="var(--negative)" label="Debt" value={money(wealth.debts, { compact: true })} hollow />
            </dl>
          </div>

          <p className="mt-5 text-sm leading-relaxed text-text-muted">
            {assets <= 0 && wealth.debts <= 0 ? (
              <>Add holdings, a cash account or a debt and this fills in on its own.</>
            ) : wealth.debts > 0 ? (
              <>
                You own <span className="font-medium text-text">{money(assets)}</span> and owe{' '}
                <span className="font-medium text-text">{money(wealth.debts)}</span> — debt is{' '}
                {assets > 0 ? `${((wealth.debts / assets) * 100).toFixed(0)}%` : 'all'} of what you own.
              </>
            ) : (
              <>
                You own <span className="font-medium text-text">{money(assets)}</span> and owe nothing.
              </>
            )}
            {wealth.oldestConfirmedAt ? (
              <span className="text-text-subtle"> Cash and debt last confirmed {formatDate(wealth.oldestConfirmedAt)}.</span>
            ) : null}
          </p>
        </div>

        {/* ------------------------------------------------------- Health score */}
        <HealthBlock />
      </div>

      {/* ------------------------------------------------------ Portfolio strip */}
      <div className="relative grid grid-cols-2 gap-x-6 gap-y-5 border-t border-border bg-surface-sunken/40 px-5 py-4 sm:grid-cols-4 md:px-7">
        <StatTile
          label="Portfolio value"
          value={money(summary.totalValue, { compact: true })}
          hint={`${summary.holdingsCount} holding${summary.holdingsCount === 1 ? '' : 's'}`}
        />
        <StatTile label="Invested" value={money(summary.totalCostBasis, { compact: true })} hint="Cost basis" />
        <StatTile
          label="Unrealised P/L"
          value={money(summary.totalUnrealizedPnl, { compact: true, signed: true })}
          delta={summary.totalCostBasis > 0 ? summary.totalUnrealizedPnlPercent : null}
          deltaLabel={`${formatPercent(summary.totalUnrealizedPnlPercent)} on cost`}
        />
        <StatTile
          label="Realised P/L"
          value={money(summary.totalRealizedPnl, { compact: true, signed: true })}
          hint="From closed positions"
        />
      </div>
    </section>
  );
}

function Legend({
  swatch,
  label,
  value,
  share,
  hollow,
}: {
  swatch: string;
  label: string;
  value: string;
  share?: number;
  hollow?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex min-w-0 items-center gap-1.5 text-text-muted">
        <span
          className="size-2.5 shrink-0 rounded-sm"
          style={hollow ? { boxShadow: `inset 0 0 0 2px ${swatch}` } : { background: swatch }}
          aria-hidden
        />
        <span className="truncate">{label}</span>
      </dt>
      <dd className="mt-0.5 truncate text-sm font-semibold text-text nums">{value}</dd>
      <dd className="text-[11px] text-text-subtle nums">
        {share !== undefined ? `${share.toFixed(0)}% of assets` : 'Owed'}
      </dd>
    </div>
  );
}

const STATUS_ICON: Record<FactorStatus, typeof CheckCircle2> = {
  good: CheckCircle2,
  fair: AlertCircle,
  poor: XCircle,
};

function HealthBlock() {
  const health = useHealthScore();

  return (
    <div className="min-w-0 rounded-2xl border border-border bg-surface-sunken/50 p-4 backdrop-blur md:p-5">
      <div className="flex items-center gap-4">
        <Ring
          value={(health.score ?? 0) / 100}
          size={112}
          thickness={9}
          color={health.band ? bandColor(health.band) : 'var(--text-subtle)'}
          label="Financial health score"
        >
          <div>
            <p className="text-3xl font-semibold tracking-tight text-text nums">{health.score ?? '—'}</p>
            <p className="text-[10px] uppercase tracking-[0.16em] text-text-subtle">of 100</p>
          </div>
        </Ring>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-text-subtle">Financial health</p>
          <p className="mt-1 text-lg font-semibold text-text">
            {health.band ? BAND_LABEL[health.band] : health.isLoading ? 'Calculating…' : 'Not enough data'}
          </p>
          <p className="mt-0.5 text-xs text-text-muted">
            Average of {health.factors.length} of 5 signals, each scored against the target below it.
          </p>
        </div>
      </div>

      <ul className="mt-4 space-y-2.5">
        {health.factors.map((f) => {
          const Icon = STATUS_ICON[f.status];
          return (
            <li key={f.key}>
              <div className="flex items-center gap-2 text-xs">
                <Icon className="size-3.5 shrink-0" style={{ color: statusColor(f.status) }} aria-label={f.status} />
                <span className="flex-1 truncate text-text">{f.label}</span>
                <span className="font-medium text-text-muted nums">{f.value}</span>
              </div>
              <div className="mt-1 ml-5.5 h-1 overflow-hidden rounded-full bg-surface-sunken">
                <div
                  className="dash-grow h-full rounded-full"
                  style={{ width: `${Math.max(f.score, 3)}%`, background: statusColor(f.status) }}
                />
              </div>
              <p className="mt-0.5 ml-5.5 text-[10px] text-text-subtle">Target: {f.target}</p>
            </li>
          );
        })}
        {health.missing.slice(0, health.factors.length === 0 ? 3 : 1).map((m) => (
          <li key={m.label}>
            <Link
              to={m.to}
              className="flex items-center gap-2 rounded-lg text-xs text-text-subtle transition-colors hover:text-text"
            >
              <CircleDashed className="size-3.5 shrink-0" aria-hidden />
              <span className="flex-1 truncate">
                <span className="text-text-muted">{m.label}:</span> {m.unlock.toLowerCase()}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

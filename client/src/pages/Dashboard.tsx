/**
 * The command center: one screen that answers "how am I doing?" across the
 * whole app — net worth, health, portfolio, cash flow, goals, zakat,
 * dividends, the market, and news — with a link from every panel to the page
 * that owns the detail.
 *
 * Ordered by how often each question is asked: worth and health first, then
 * the portfolio, then this month's money, then obligations and income, then
 * the world outside. The module grid at the bottom is the map to everything
 * else.
 *
 * Budget, goals, cash and debt live in IndexedDB, so the page still renders
 * them when the price server is unreachable; only the market-priced panels
 * degrade. Blocking the whole dashboard on a proxy outage would hide the
 * half of the book that never needed it.
 */
import { Link } from 'react-router-dom';
import { ArrowRight, Rocket, WifiOff, Wallet } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { HoldingsTable } from '@/features/portfolio/HoldingsTable';
import { usePortfolio } from '@/features/portfolio/usePortfolio';
import { useSparklines } from '@/features/portfolio/useCandleSeries';
import { useGetHealthQuery, toApiError } from '@/services/api';
import { SetupChecklist } from '@/features/settings/SetupChecklist';
import { useNetWorthRecorder } from '@/features/planning/useNetWorthRecorder';
import { ActionAlertsCard } from '@/features/planning/ActionAlertsCard';
import { CommandHeader } from '@/features/dashboard/CommandHeader';
import { NetWorthHero } from '@/features/dashboard/NetWorthHero';
import { AllocationPanel, PortfolioValuePanel } from '@/features/dashboard/PortfolioPanels';
import { CashFlowPanel } from '@/features/dashboard/CashFlowPanel';
import { GoalsPanel } from '@/features/dashboard/GoalsPanel';
import { SafetyPanel } from '@/features/dashboard/SafetyPanel';
import { DividendsPanel } from '@/features/dashboard/DividendsPanel';
import { MoversPanel } from '@/features/dashboard/MoversPanel';
import { MarketPulsePanel } from '@/features/dashboard/MarketPulsePanel';
import { HeadlinesPanel } from '@/features/dashboard/HeadlinesPanel';
import { ModuleLauncher } from '@/features/dashboard/ModuleLauncher';
import { cn } from '@/lib/utils';

export function Dashboard() {
  // Records one net-worth snapshot per day. Mounted here because this is the
  // landing route, so a snapshot lands on any day the app is opened.
  useNetWorthRecorder();

  const health = useGetHealthQuery(undefined, { pollingInterval: 30_000 });
  const { holdings, summary, convert, displayCurrency, isEmpty, isLoading } = usePortfolio();
  const sparklines = useSparklines(holdings.map((h) => h.symbol));

  const hasHoldings = holdings.length > 0;
  const hasStocks = holdings.some((h) => h.assetClass === 'stock');

  return (
    <div className="dash-stagger space-y-6">
      <CommandHeader
        online={!health.isError}
        checking={health.isLoading}
        hasHoldings={hasHoldings}
        dayChangePercent={summary.dayChangePercent}
      />

      {health.isError ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-negative/30 bg-negative/8 px-4 py-3 text-sm backdrop-blur"
        >
          <WifiOff className="mt-0.5 size-4 shrink-0 text-negative" aria-hidden />
          <div>
            <p className="font-medium text-text">
              {toApiError(health.error)?.message ?? 'Cannot reach the price server.'}
            </p>
            <p className="mt-0.5 text-xs text-text-muted">
              Live prices, market and news are paused. Your budget, goals, cash and debts below are
              stored on this device and still up to date.
            </p>
          </div>
        </div>
      ) : null}

      <NetWorthHero />

      {hasHoldings ? (
        <div className="grid gap-6 lg:grid-cols-5">
          <PortfolioValuePanel className="lg:col-span-3" />
          <AllocationPanel className="lg:col-span-2" />
        </div>
      ) : isEmpty && !isLoading ? (
        <EmptyPortfolio />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <CashFlowPanel className="lg:col-span-2" />
        <GoalsPanel />
      </div>

      <div className={cn('grid gap-6 md:grid-cols-2', hasHoldings && 'xl:grid-cols-3')}>
        <SafetyPanel />
        <DividendsPanel />
        {hasHoldings ? <MoversPanel className="md:col-span-2 xl:col-span-1" /> : null}
      </div>

      <MarketPulsePanel />

      {hasStocks ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Filings with a deadline: a book closure missed is a payout missed. */}
          <ActionAlertsCard />
          <HeadlinesPanel />
        </div>
      ) : null}

      {hasHoldings ? (
        <Card>
          <CardHeader
            title="Holdings"
            description={`${holdings.length} open position${holdings.length === 1 ? '' : 's'}`}
            action={
              <Link
                to="/portfolio"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
              >
                Manage
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            }
          />
          <CardBody className="p-0">
            <HoldingsTable
              holdings={holdings}
              sparklines={sparklines}
              convert={convert}
              displayCurrency={displayCurrency}
            />
          </CardBody>
        </Card>
      ) : null}

      <ModuleLauncher />

      {isEmpty && !isLoading ? <SetupChecklist /> : null}
    </div>
  );
}

function EmptyPortfolio() {
  return (
    <section className="relative overflow-hidden rounded-card border border-border bg-surface p-6 backdrop-blur-xl md:p-8">
      <div
        className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full opacity-40 blur-3xl"
        style={{ background: 'radial-gradient(circle, var(--accent), transparent 70%)' }}
        aria-hidden
      />
      <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent ring-1 ring-inset ring-accent/30">
            <Rocket className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-base font-semibold text-text">Start your portfolio</h2>
            <p className="mt-1 max-w-md text-sm text-text-muted">
              Add a PSX or crypto transaction, or import your Binance history — value, allocation,
              movers, dividends and the health score all fill in from there.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/portfolio"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-gradient-to-r from-accent to-violet-500 px-4 py-2 text-sm font-medium text-accent-fg shadow-[0_8px_28px_-10px_var(--accent)] transition-all hover:brightness-110 active:scale-[0.98]"
          >
            <Wallet className="size-4" aria-hidden />
            Add holdings
          </Link>
          <Link
            to="/market"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-raised"
          >
            Browse market
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

/**
 * Passive income, answering the two questions a holder actually asks:
 *
 *  - "Is any money on its way to me?" — dividends already earned (shares were
 *    held into the ex-date) but not yet paid.
 *  - "Has a company I own announced one?" — ex-date still ahead, so holding
 *    through it secures the payout.
 *
 * When neither applies, the last payout per holding is shown instead, so the
 * panel says what the book has been paying rather than going blank.
 */
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CalendarCheck, Coins, History, Wallet } from 'lucide-react';
import { useDividendCalendar } from '@/features/planning/useDividendCalendar';
import { usePortfolio } from '@/features/portfolio/usePortfolio';
import { cn } from '@/lib/utils';
import { Panel, PanelEmpty, PanelSkeleton } from './Panel';
import { useMoney } from './useMoney';

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "Rs 18.50/share" — per-share figures stay in the issuer's own currency. */
function perShare(amount: number, currency: string): string {
  const unit = currency === 'PKR' ? 'Rs' : currency;
  return `${unit} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/share`;
}

export function DividendsPanel({ className }: { className?: string }) {
  const calendar = useDividendCalendar();
  const { convert, holdings } = usePortfolio();
  const { money } = useMoney();

  const hasEquities = holdings.some((h) => h.assetClass === 'stock');
  const announced = calendar.upcoming.filter((u) => u.stillCapturable);
  const incoming = calendar.entitled;
  const incomingTotal = incoming.reduce((sum, e) => sum + convert(e.total, e.currency), 0);

  // Last payout per holding, newest first — the fallback when nothing is pending.
  const lastPaid = useMemo(
    () =>
      [...calendar.bySymbol.values()]
        .map((info) => ({ symbol: info.symbol, event: info.history[0] }))
        .filter((r): r is { symbol: string; event: NonNullable<typeof r.event> } => Boolean(r.event))
        .sort((a, b) => b.event.exDate.localeCompare(a.event.exDate))
        .slice(0, 3),
    [calendar.bySymbol],
  );

  return (
    <Panel
      icon={Coins}
      title="Dividends"
      subtitle="Income your holdings pay"
      to="/planning"
      accent="var(--viz-4)"
      className={className}
      aside={
        announced.length + incoming.length > 0 ? (
          <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold text-warning">
            {announced.length + incoming.length} new
          </span>
        ) : null
      }
    >
      {!hasEquities ? (
        <PanelEmpty
          icon={Coins}
          title="No dividend payers"
          body="Hold PSX equities to see projected income, announced dividends and payouts on their way."
          to="/market"
          cta="Browse the market"
        />
      ) : calendar.isLoading ? (
        <PanelSkeleton rows={4} />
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

          {incoming.length > 0 ? (
            <Section icon={Wallet} title="On its way to you" note={money(incomingTotal, { compact: true })}>
              {incoming.map((e) => (
                <Row
                  key={`in-${e.symbol}-${e.exDate}`}
                  symbol={e.symbol}
                  detail={`${perShare(e.amountPerShare, e.currency)} × ${e.quantity.toLocaleString()} shares`}
                  amount={money(convert(e.total, e.currency), { compact: true })}
                  status={e.daysSinceEx === 0 ? 'Ex-date today · earned' : `Earned · ex ${shortDate(e.exDate)}`}
                  tone="positive"
                />
              ))}
              <p className="px-1 text-[10px] text-text-subtle">
                You held these shares going into the ex-date. PSX companies usually pay within a few weeks.
              </p>
            </Section>
          ) : null}

          {announced.length > 0 ? (
            <Section icon={BellRing} title="Announced">
              {announced.map((u) => (
                <Row
                  key={`up-${u.symbol}-${u.exDate}`}
                  symbol={u.symbol}
                  detail={`${perShare(u.amountPerShare, u.currency)} × ${u.quantity.toLocaleString()} shares`}
                  amount={money(convert(u.total, u.currency), { compact: true })}
                  status={
                    u.daysToExDate === 0
                      ? 'Ex-date today'
                      : `Hold before ${shortDate(u.exDate)} · ${u.daysToExDate} day${u.daysToExDate === 1 ? '' : 's'} left`
                  }
                  tone={u.daysToExDate <= 3 ? 'warning' : 'accent'}
                />
              ))}
            </Section>
          ) : null}

          {incoming.length === 0 && announced.length === 0 ? (
            <>
              <p className="flex items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2.5 text-xs text-text-muted">
                <CalendarCheck className="size-4 shrink-0 text-text-subtle" aria-hidden />
                No dividend announced or pending on your holdings right now.
              </p>
              {lastPaid.length > 0 ? (
                <Section icon={History} title="Last payouts">
                  {lastPaid.map(({ symbol, event }) => (
                    <Row
                      key={`last-${symbol}`}
                      symbol={symbol}
                      detail={perShare(event.amount, event.currency)}
                      amount=""
                      status={`Ex ${shortDate(event.exDate)}`}
                      tone="muted"
                    />
                  ))}
                </Section>
              ) : null}
            </>
          ) : null}

          {calendar.failedSymbols.length > 0 ? (
            <p className="text-[10px] text-warning">
              Couldn&rsquo;t check {calendar.failedSymbols.join(', ')} right now — will retry automatically.
            </p>
          ) : null}
        </div>
      )}
    </Panel>
  );
}

function Section({
  icon: Icon,
  title,
  note,
  children,
}: {
  icon: typeof Wallet;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="mb-2 flex items-center justify-between gap-2 text-xs font-medium text-text-muted">
        <span className="flex items-center gap-1.5">
          <Icon className="size-3.5" aria-hidden />
          {title}
        </span>
        {note ? <span className="font-semibold text-positive nums">{note}</span> : null}
      </p>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}

const TONE = {
  positive: 'text-positive',
  warning: 'text-warning',
  accent: 'text-accent',
  muted: 'text-text-subtle',
} as const;

function Row({
  symbol,
  detail,
  amount,
  status,
  tone,
}: {
  symbol: string;
  detail: string;
  amount: string;
  status: string;
  tone: keyof typeof TONE;
}) {
  return (
    <li>
      <Link
        to={`/asset/${encodeURIComponent(symbol)}`}
        className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-sunken/50 px-3 py-2 transition-colors hover:border-border-strong"
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-text">{symbol}</p>
          <p className="truncate text-[11px] text-text-subtle nums">{detail}</p>
        </div>
        <div className="shrink-0 text-right">
          {amount ? <p className="text-sm font-semibold text-text nums">{amount}</p> : null}
          <p className={cn('text-[10px] font-medium', TONE[tone])}>{status}</p>
        </div>
      </Link>
    </li>
  );
}

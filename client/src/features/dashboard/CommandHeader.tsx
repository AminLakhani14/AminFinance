/**
 * Greeting, connection state, and the four actions people open the app to do.
 *
 * The one-line briefing under the greeting is the dashboard's summary in a
 * sentence, for the reader who looks for two seconds and closes the tab.
 */
import { Link } from 'react-router-dom';
import { ChartCandlestick, Plus, Receipt, Sparkles, type LucideIcon } from 'lucide-react';
import { formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

interface CommandHeaderProps {
  online: boolean;
  checking: boolean;
  hasHoldings: boolean;
  dayChangePercent: number;
}

const ACTIONS: Array<{ to: string; label: string; icon: LucideIcon; primary?: boolean }> = [
  { to: '/portfolio', label: 'Record trade', icon: Plus, primary: true },
  { to: '/expenses', label: 'Log expense', icon: Receipt },
  { to: '/trading', label: 'Trade plans', icon: ChartCandlestick },
  { to: '/suggestions', label: 'AI insights', icon: Sparkles },
];

function greeting(hour: number): string {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function CommandHeader({ online, checking, hasHoldings, dayChangePercent }: CommandHeaderProps) {
  const now = new Date();
  const today = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  const briefing = !hasHoldings
    ? 'Here is where your money stands across budget, savings and plans.'
    : dayChangePercent > 0.05
      ? `Your portfolio is up ${formatPercent(dayChangePercent)} today.`
      : dayChangePercent < -0.05
        ? `Your portfolio is down ${formatPercent(dayChangePercent)} today.`
        : 'Your portfolio is flat today.';

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
            {today}
          </span>
          <StatusPill online={online} checking={checking} />
        </div>
        <h1 className="text-2xl font-semibold tracking-[-0.04em] text-text md:text-3xl">
          {greeting(now.getHours())}
        </h1>
        <p className="mt-1 text-sm text-text-muted">{briefing}</p>
      </div>

      <nav aria-label="Quick actions" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {ACTIONS.map(({ to, label, icon: Icon, primary }) => (
          <Link
            key={to}
            to={to}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all active:scale-[0.98]',
              primary
                ? 'border border-white/15 bg-gradient-to-r from-accent to-violet-500 text-accent-fg shadow-[0_8px_28px_-10px_var(--accent)] hover:brightness-110'
                : 'border border-border bg-surface/70 text-text backdrop-blur hover:border-border-strong hover:bg-surface-raised',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function StatusPill({ online, checking }: { online: boolean; checking: boolean }) {
  const tone = checking ? 'text-text-muted border-border bg-surface/60' : online
    ? 'text-positive border-positive/25 bg-positive/10'
    : 'text-negative border-negative/25 bg-negative/10';
  const dot = checking ? 'bg-text-subtle' : online ? 'bg-positive' : 'bg-negative';

  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium backdrop-blur', tone)}>
      <span className="relative flex size-1.5">
        {online && !checking ? (
          <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60', dot)} />
        ) : null}
        <span className={cn('relative inline-flex size-1.5 rounded-full', dot)} />
      </span>
      {checking ? 'Connecting…' : online ? 'Live prices' : 'Prices offline'}
    </span>
  );
}

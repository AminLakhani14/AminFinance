/**
 * Every section of the app, one tap away, each with a sentence on what it is
 * for. The dashboard summarises; this is the map to the detail.
 */
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  ChartCandlestick,
  ChartLine,
  Globe,
  Newspaper,
  Receipt,
  Scale,
  Settings,
  Sparkles,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

const MODULES: Array<{ to: string; label: string; blurb: string; icon: LucideIcon; hue: string }> = [
  { to: '/portfolio', label: 'Portfolio', blurb: 'Holdings, trades, imports and Binance sync', icon: Wallet, hue: 'var(--viz-1)' },
  { to: '/expenses', label: 'Expenses', blurb: 'Monthly budget sheet, history and exports', icon: Receipt, hue: 'var(--viz-3)' },
  { to: '/planning', label: 'Planning', blurb: 'Net worth, zakat, goals, tax and dividends', icon: Scale, hue: 'var(--viz-7)' },
  { to: '/market', label: 'Market', blurb: 'PSX, crypto, metals and the economy', icon: Globe, hue: 'var(--viz-2)' },
  { to: '/trading', label: 'Trading', blurb: 'Buy zones, targets and stops per asset', icon: ChartCandlestick, hue: 'var(--viz-5)' },
  { to: '/analytics', label: 'Analytics', blurb: 'Risk, returns, correlation and drawdowns', icon: ChartLine, hue: 'var(--viz-4)' },
  { to: '/suggestions', label: 'AI insights', blurb: 'Portfolio review and ranked opportunities', icon: Sparkles, hue: 'var(--accent)' },
  { to: '/news', label: 'News', blurb: 'Filings and headlines on what you hold', icon: Newspaper, hue: 'var(--viz-8)' },
  { to: '/settings', label: 'Settings', blurb: 'Currency, zakat basis, tax and sync', icon: Settings, hue: 'var(--text-subtle)' },
];

export function ModuleLauncher() {
  return (
    <section aria-labelledby="modules-heading">
      <div className="mb-3 flex items-end justify-between">
        <div>
          <h2 id="modules-heading" className="text-sm font-semibold text-text">
            Explore
          </h2>
          <p className="text-xs text-text-muted">Everything in AminFinance, one tap away.</p>
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {MODULES.map(({ to, label, blurb, icon: Icon, hue }) => (
          <li key={to}>
            <Link
              to={to}
              className="dash-module group/mod relative flex h-full flex-col gap-3 overflow-hidden rounded-2xl border border-border bg-surface p-4 backdrop-blur-xl transition-all duration-300 hover:-translate-y-0.5 hover:border-border-strong"
              style={{ '--panel-accent': hue } as CSSProperties}
            >
              <div className="flex items-center justify-between">
                <span className="dash-panel__icon" aria-hidden>
                  <Icon className="size-4" strokeWidth={1.9} />
                </span>
                <ArrowUpRight
                  className="size-4 text-text-subtle transition-transform duration-300 group-hover/mod:translate-x-0.5 group-hover/mod:-translate-y-0.5 group-hover/mod:text-text"
                  aria-hidden
                />
              </div>
              <div>
                <p className="text-sm font-semibold text-text">{label}</p>
                <p className="mt-0.5 text-xs leading-snug text-text-muted">{blurb}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

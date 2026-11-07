/**
 * The dashboard's card shell.
 *
 * Every panel answers one question and links to the page that owns the
 * detail, so the header always carries the same three things: an icon that
 * matches the sidebar, a plain-language title, and an "Open" link. That
 * repetition is what makes a dense landing page readable — the reader learns
 * the pattern once.
 *
 * `accent` tints only chrome (icon chip, top hairline). Text never wears it.
 */
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PanelProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string | undefined;
  /** Route that owns the detail. Omit for panels with no single home. */
  to?: string | undefined;
  linkLabel?: string | undefined;
  /** A CSS colour expression, e.g. `var(--viz-3)`. */
  accent?: string | undefined;
  /** Extra header content to the left of the link — a chip, a toggle. */
  aside?: ReactNode;
  className?: string | undefined;
  bodyClassName?: string | undefined;
  children: ReactNode;
}

export function Panel({
  icon: Icon,
  title,
  subtitle,
  to,
  linkLabel = 'Open',
  accent = 'var(--accent)',
  aside,
  className,
  bodyClassName,
  children,
}: PanelProps) {
  return (
    <section
      className={cn(
        'dash-panel group/panel relative flex min-w-0 flex-col overflow-hidden rounded-card border border-border bg-surface backdrop-blur-xl',
        'shadow-[0_18px_60px_-32px_rgba(0,0,0,0.7)] transition-[border-color,box-shadow] duration-300',
        'hover:border-border-strong',
        className,
      )}
      style={{ '--panel-accent': accent } as CSSProperties}
      aria-label={title}
    >
      <div className="dash-panel__hairline" aria-hidden />

      <header className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="dash-panel__icon" aria-hidden>
            <Icon className="size-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold tracking-tight text-text">{title}</h2>
            {subtitle ? <p className="truncate text-xs text-text-muted">{subtitle}</p> : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {aside}
          {to ? (
            <Link
              to={to}
              className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-medium text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
            >
              {linkLabel}
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>
      </header>

      <div className={cn('flex-1 px-5 pb-5', bodyClassName)}>{children}</div>
    </section>
  );
}

/** A plain-language one-liner under a panel's figures. */
export function Takeaway({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn('rounded-xl bg-surface-sunken/70 px-3 py-2 text-xs leading-relaxed text-text-muted', className)}>
      {children}
    </p>
  );
}

/** Dashed empty state with a call to action. */
export function PanelEmpty({
  icon: Icon,
  title,
  body,
  to,
  cta,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  to: string;
  cta: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-6 text-center">
      <Icon className="size-5 text-text-subtle" aria-hidden />
      <p className="text-sm font-medium text-text">{title}</p>
      <p className="max-w-xs text-xs text-text-muted">{body}</p>
      <Link
        to={to}
        className="mt-1 inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-raised"
      >
        {cta}
        <ArrowUpRight className="size-3.5" aria-hidden />
      </Link>
    </div>
  );
}

/** Loading placeholder sized like a typical panel body. */
export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-8 animate-pulse rounded-lg bg-surface-sunken" />
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

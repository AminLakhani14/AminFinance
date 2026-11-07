/**
 * Bottom navigation for phones (below `md`).
 *
 * Ten destinations don't fit across a phone: at ~35px each the labels ran
 * into one another. So the bar carries the four most-used sections plus a
 * "More" tab that opens a sheet with the rest — the usual mobile pattern, and
 * every tap target stays a comfortable width.
 */
import { useEffect, useState, type ComponentType } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, LazyMotion, domAnimation, m } from 'framer-motion';
import { LayoutGrid, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/ModalPortal';
import { cn } from '@/lib/utils';

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  end: boolean;
}

interface MobileNavProps {
  primary: readonly NavItem[];
  overflow: readonly NavItem[];
}

function matches(pathname: string, item: NavItem): boolean {
  return item.end ? pathname === item.to : pathname.startsWith(item.to);
}

export function MobileNav({ primary, overflow }: MobileNavProps) {
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  // Navigating from the sheet should close it.
  useEffect(() => setMoreOpen(false), [pathname]);

  const activeOverflow = overflow.find((item) => matches(pathname, item));
  const MoreIcon = activeOverflow?.icon ?? LayoutGrid;

  return (
    <LazyMotion features={domAnimation} strict>
      <nav
        aria-label="Primary"
        className={cn(
          'fixed inset-x-3 z-30 flex h-16 items-stretch gap-1 p-1.5 md:hidden',
          'bottom-[max(0.75rem,env(safe-area-inset-bottom))]',
          'rounded-2xl border border-border bg-surface/90 shadow-2xl backdrop-blur-2xl',
        )}
      >
        {primary.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className="flex-1">
            {({ isActive }) => <Tab icon={item.icon} label={item.label} active={isActive} />}
          </NavLink>
        ))}

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className="flex-1"
        >
          {/* When the current page lives in the sheet, the tab shows that
              page so the bar still says where you are. */}
          <Tab
            icon={MoreIcon}
            label={activeOverflow?.label ?? 'More'}
            active={Boolean(activeOverflow)}
          />
        </button>
      </nav>

      <AnimatePresence>
        {moreOpen ? (
          <MoreSheet
            items={overflow}
            pathname={pathname}
            onClose={() => setMoreOpen(false)}
          />
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}

function Tab({
  icon: Icon,
  label,
  active,
}: {
  icon: NavItem['icon'];
  label: string;
  active: boolean;
}) {
  return (
    <span
      className={cn(
        'relative flex h-full flex-col items-center justify-center gap-0.5 rounded-xl',
        'text-[10.5px] font-medium transition-colors duration-200',
        active ? 'text-accent' : 'text-text-muted active:text-text',
      )}
    >
      {active ? (
        <m.span
          layoutId="mobile-nav-active"
          className="absolute inset-0 rounded-xl bg-accent/12 ring-1 ring-inset ring-accent/25"
          transition={{ type: 'spring', stiffness: 500, damping: 38 }}
        />
      ) : null}
      <Icon className="relative size-5" strokeWidth={1.8} />
      <span className="relative max-w-full truncate px-0.5">{label}</span>
    </span>
  );
}

function MoreSheet({
  items,
  pathname,
  onClose,
}: {
  items: readonly NavItem[];
  pathname: string;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <ModalPortal>
      <m.div
        className="fixed inset-0 z-50 flex items-end bg-black/50 md:hidden"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        role="presentation"
      >
        <m.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="more-sheet-title"
          className="modal-sheet w-full overflow-y-auto rounded-t-3xl border border-border bg-surface px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 420, damping: 40 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong" aria-hidden="true" />
          <div className="mb-4 flex items-center justify-between px-1">
            <h2 id="more-sheet-title" className="text-base font-semibold text-text">
              More
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-1.5 text-text-muted hover:bg-surface-raised hover:text-text"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {items.map(({ to, label, icon: Icon, end }) => {
              const active = matches(pathname, { to, label, icon: Icon, end });
              return (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={cn(
                    'flex flex-col items-center gap-2 rounded-2xl border px-2 py-4 text-xs font-medium',
                    'transition-colors duration-200',
                    active
                      ? 'border-accent/40 bg-accent/12 text-accent'
                      : 'border-border bg-surface-raised/60 text-text-muted active:bg-surface-raised active:text-text',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-10 place-items-center rounded-xl',
                      active ? 'bg-accent/15' : 'bg-surface-sunken/70',
                    )}
                  >
                    <Icon className="size-5" strokeWidth={1.8} />
                  </span>
                  {label}
                </NavLink>
              );
            })}
          </div>
        </m.div>
      </m.div>
    </ModalPortal>
  );
}

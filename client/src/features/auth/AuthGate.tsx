/**
 * Decides whether the app or the sign-in form renders.
 *
 * Also starts background sync for the signed-in user. Only a device with no
 * local data waits for the first pull — otherwise the user would land on an
 * empty dashboard and watch rows appear underneath them. Everywhere else the
 * app opens straight away on its local copy and syncs behind it.
 *
 * When Supabase is unconfigured the gate is transparent. A clone with no
 * `.env` still runs, on local storage, exactly as it did before — which keeps
 * the cloud optional rather than required.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/lib/supabase/useAuth';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { syncAll, startAutoSync } from '@/lib/supabase/sync';
import { startPriceSync } from '@/lib/quotes/priceSync';
import { db } from '@/lib/db';
import { SignInPanel } from './SignInPanel';

function FullScreenMessage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-sunken">
      <p className="text-sm text-text-muted" role="status">
        {children}
      </p>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const [syncing, setSyncing] = useState(false);

  // Keyed by user id, not the user object, so a token refresh (a new object
  // for the same person) does not restart sync — but switching accounts does.
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let stop: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      const hasLocalData = (await db.transactions.count()) + (await db.budget.count()) > 0;
      let pulled = false;
      if (!hasLocalData) {
        setSyncing(true);
        // A failed sync is not a failed sign-in: auto-sync below retries it.
        pulled = await syncAll().then(
          () => true,
          (error: unknown) => (console.warn('[sync] first sync failed', error), false),
        );
        if (!cancelled) setSyncing(false);
      }
      if (!cancelled) stop = startAutoSync({ initialPull: !pulled });
    })();

    return () => {
      cancelled = true;
      stop?.();
    };
  }, [userId]);

  // PSX prices the phone collects, shared to every device (lib/quotes).
  useEffect(() => {
    if (!userId) return;
    return startPriceSync();
  }, [userId]);

  if (!isSupabaseConfigured) return <>{children}</>;
  if (isLoading) return <FullScreenMessage>Loading…</FullScreenMessage>;
  if (!user) return <SignInPanel />;
  if (syncing) return <FullScreenMessage>Syncing your data…</FullScreenMessage>;

  return <>{children}</>;
}

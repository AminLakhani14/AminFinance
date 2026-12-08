/**
 * Sync state, reported — there is nothing to press.
 *
 * Every edit uploads on its own within a moment, and changes made on another
 * device arrive over Realtime as they happen, so the card only says whether
 * that is working and whether anything is still waiting to go up.
 */
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useAuth, signOut } from '@/lib/supabase/useAuth';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { useSyncStatus } from '@/lib/supabase/sync';

export function CloudSyncCard() {
  const { user } = useAuth();
  const status = useSyncStatus();

  if (!isSupabaseConfigured) {
    return (
      <Card>
        <CardHeader title="Cloud sync" />
        <CardBody>
          <p className="text-sm text-text-muted">
            Not configured. Set <code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in <code>client/.env</code> to sync
            across devices. Your data stays on this device until then.
          </p>
        </CardBody>
      </Card>
    );
  }

  const lastSynced = status.lastSyncedAt
    ? new Date(status.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <Card>
      <CardHeader title="Cloud sync" />
      <CardBody>
        <div className="space-y-3">
          <p className="text-sm text-text-muted">
            Signed in as <span className="text-text">{user?.email}</span>
          </p>

          <p className="flex items-center gap-2 text-sm text-text-muted" role="status">
            <span
              aria-hidden="true"
              className={`inline-block h-2 w-2 rounded-full ${status.live ? 'bg-positive' : 'bg-text-muted'}`}
            />
            {status.syncing
              ? 'Syncing…'
              : status.live
                ? 'Live — changes from your other devices appear instantly'
                : 'Syncs automatically'}
            {!status.syncing && lastSynced && ` · last synced ${lastSynced}`}
          </p>

          <p className="text-xs text-text-muted">
            Portfolio, budget, cash, debts, goals and your zakat, tax and rate settings are
            saved to your account and shared between the web and the phone.
          </p>

          {status.pending > 0 && (
            <p className={status.lastError ? 'text-sm text-negative' : 'text-sm text-text-muted'}>
              {status.pending} change(s) waiting to upload.{' '}
              {status.lastError
                ? `They are safe on this device and will retry automatically (${status.lastError}).`
                : 'They will upload in a moment.'}
            </p>
          )}

          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

/**
 * Sync state, and the two controls that act on it.
 *
 * Sync is automatic, so this card mostly reports: when the last sync ran and
 * whether any edits are still waiting to upload. "Sync now" stays as a
 * fallback for the impatient, not as something the user has to remember.
 */
import { useState } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useAuth, signOut } from '@/lib/supabase/useAuth';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { syncAll, useSyncStatus } from '@/lib/supabase/sync';

export function CloudSyncCard() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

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

  async function handleSync() {
    setBusy(true);
    setMessage(null);
    setFailed(false);
    try {
      const result = await syncAll();
      const pulled =
        result.pulled.transactions +
        result.pulled.budget +
        result.pulled.budgetDetails +
        result.pulled.snapshots;
      const pushed =
        result.pushed.transactions +
        result.pushed.budget +
        result.pushed.budgetDetails +
        result.pushed.snapshots;
      setMessage(`Synced. ${pulled} row(s) pulled, ${pushed} pushed.`);
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Cloud sync" />
      <CardBody>
        <div className="space-y-3">
          <p className="text-sm text-text-muted">
            Signed in as <span className="text-text">{user?.email}</span>
          </p>

          <p className="text-sm text-text-muted" role="status">
            {status.syncing
              ? 'Syncing…'
              : status.lastSyncedAt
                ? `Syncs automatically · last synced ${new Date(status.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'Syncs automatically'}
          </p>

          {status.pending > 0 && (
            <p className={status.lastError ? 'text-sm text-negative' : 'text-sm text-text-muted'}>
              {status.pending} change(s) waiting to upload.{' '}
              {status.lastError
                ? `They are safe on this device and will retry automatically (${status.lastError}).`
                : 'They will upload in a moment.'}
            </p>
          )}

          {message && (
            <p
              className={failed ? 'text-sm text-negative' : 'text-sm text-text-muted'}
              role="status"
            >
              {message}
            </p>
          )}

          <div className="flex gap-2">
            <Button onClick={handleSync} disabled={busy}>
              {busy ? 'Syncing…' : 'Sync now'}
            </Button>
            <Button variant="ghost" onClick={() => void signOut()} disabled={busy}>
              Sign out
            </Button>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

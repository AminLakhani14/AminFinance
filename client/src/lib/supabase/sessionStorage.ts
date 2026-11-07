/**
 * Where the Supabase session lives: for as long as the app is open, not longer.
 *
 * The session sits in `sessionStorage`, so a reload, switching apps on the
 * phone, or putting the laptop to sleep all keep the user signed in, while
 * closing the browser (or swiping the Android app away) signs them out.
 *
 * `sessionStorage` is per tab, which on its own would make every new tab ask
 * for the password again. Open tabs therefore share the session over a
 * BroadcastChannel: a new tab asks the others for it on start-up, and every
 * write or removal is echoed to them. The echo matters beyond convenience —
 * Supabase rotates the refresh token on each refresh and revokes the session
 * if an old token is reused, so tabs holding diverging copies would end up
 * signing each other out.
 */
import type { SupportedStorage } from '@supabase/supabase-js';

type Message =
  | { type: 'request'; key: string; id: string }
  | { type: 'reply'; key: string; id: string; value: string | null }
  | { type: 'set'; key: string; value: string }
  | { type: 'remove'; key: string };

/** How long a new tab waits for an open tab to hand over its session. */
const HANDOFF_TIMEOUT_MS = 150;

function readLocal(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // Storage blocked (private mode, quota): the session lasts this page only.
  }
}

/**
 * Sessions saved by earlier builds went to localStorage, where they never
 * expire. Move them over once, so updating the app does not sign anyone out
 * mid-session but the long-lived copy stops existing.
 */
function migrateFromLocalStorage() {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (!key.startsWith('sb-')) continue;
      const value = window.localStorage.getItem(key);
      if (value !== null && readLocal(key) === null) writeLocal(key, value);
      window.localStorage.removeItem(key);
    }
  } catch {
    // Nothing to migrate if localStorage is unavailable.
  }
}

export function createAppSessionStorage(): SupportedStorage {
  migrateFromLocalStorage();

  const channel =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('aminfinance-auth');
  const pending = new Map<string, (value: string | null) => void>();

  channel?.addEventListener('message', (event: MessageEvent<Message>) => {
    const message = event.data;
    switch (message.type) {
      case 'request': {
        const value = readLocal(message.key);
        if (value !== null) channel.postMessage({ ...message, type: 'reply', value });
        break;
      }
      case 'reply':
        pending.get(message.id)?.(message.value);
        break;
      case 'set':
        writeLocal(message.key, message.value);
        break;
      case 'remove':
        writeLocal(message.key, null);
        break;
    }
  });

  function askOtherTabs(key: string): Promise<string | null> {
    if (!channel) return Promise.resolve(null);
    const id = Math.random().toString(36).slice(2);
    return new Promise((resolve) => {
      const finish = (value: string | null) => {
        pending.delete(id);
        clearTimeout(timer);
        if (value !== null) writeLocal(key, value);
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), HANDOFF_TIMEOUT_MS);
      pending.set(id, finish);
      channel.postMessage({ type: 'request', key, id } satisfies Message);
    });
  }

  return {
    async getItem(key) {
      return readLocal(key) ?? (await askOtherTabs(key));
    },
    async setItem(key, value) {
      writeLocal(key, value);
      channel?.postMessage({ type: 'set', key, value } satisfies Message);
    },
    async removeItem(key) {
      writeLocal(key, null);
      channel?.postMessage({ type: 'remove', key } satisfies Message);
    },
  };
}

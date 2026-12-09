/**
 * Asking the Android app to fetch PSX company pages.
 *
 * The page runs inside the app's WebView, which cannot read another site's
 * pages (CORS), and the hosted backend is refused by PSX. The app's native
 * side can: it fetches `dps.psx.com.pk/company/{SYM}` over the phone's own
 * connection and hands the HTML back (see mobile/App.tsx).
 *
 * Request: `postMessage({ type: 'psx-pages', id, symbols })`.
 * Reply:   the app calls `window.__aminfinanceNativeReply(id, { pages })`.
 *
 * An APK built before this existed ignores the message; the request then
 * times out and the caller carries on with the prices it already has.
 */

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(message: string): void };
    __aminfinanceNativeReply?: (id: string, payload: unknown) => void;
  }
}

const pending = new Map<string, (payload: unknown) => void>();

/** True inside the Android app, false in a browser. */
export function isNativeApp(): boolean {
  return typeof window !== 'undefined' && typeof window.ReactNativeWebView?.postMessage === 'function';
}

function installReplyHandler(): void {
  if (window.__aminfinanceNativeReply) return;
  window.__aminfinanceNativeReply = (id, payload) => {
    const resolve = pending.get(id);
    if (!resolve) return;
    pending.delete(id);
    resolve(payload);
  };
}

/**
 * The company page HTML for each symbol the phone could fetch.
 *
 * Symbols it could not fetch are simply absent. Resolves to an empty object
 * outside the app or when the app does not answer in time.
 */
export function fetchPsxPages(symbols: string[], timeoutMs = 60_000): Promise<Record<string, string>> {
  if (!isNativeApp() || symbols.length === 0) return Promise.resolve({});
  installReplyHandler();

  const id = crypto.randomUUID();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({});
    }, timeoutMs);

    pending.set(id, (payload) => {
      clearTimeout(timer);
      const pages = (payload as { pages?: unknown } | null)?.pages;
      const out: Record<string, string> = {};
      if (pages && typeof pages === 'object') {
        for (const [symbol, html] of Object.entries(pages as Record<string, unknown>)) {
          if (typeof html === 'string') out[symbol] = html;
        }
      }
      resolve(out);
    });

    window.ReactNativeWebView!.postMessage(JSON.stringify({ type: 'psx-pages', id, symbols }));
  });
}

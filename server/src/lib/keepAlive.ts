/**
 * Keeps a Render free-tier instance from falling asleep.
 *
 * Render stops a free web service after 15 minutes without inbound traffic,
 * and the next visitor then waits through a cold start, which is the app's
 * "Connecting" spinner. Requesting our own public URL every 10 minutes counts
 * as inbound traffic (it goes out through Render's proxy and back in), so the
 * instance stays warm.
 *
 * Only runs on Render, which sets RENDER_EXTERNAL_URL itself. Locally the
 * variable is absent and this does nothing.
 */
import type { FastifyBaseLogger } from 'fastify';

const INTERVAL_MS = 10 * 60 * 1000;

export function startKeepAlive(log: FastifyBaseLogger): void {
  const external = process.env.RENDER_EXTERNAL_URL;
  if (!external) return;

  const target = `${external.replace(/\/+$/, '')}/health`;
  const timer = setInterval(() => {
    fetch(target, { signal: AbortSignal.timeout(30_000) }).catch((error: unknown) =>
      log.warn({ err: error }, 'keep-alive ping failed'),
    );
  }, INTERVAL_MS);
  // Never the reason the process stays up during shutdown.
  timer.unref();

  log.info(`Keep-alive: pinging ${target} every 10 minutes.`);
}

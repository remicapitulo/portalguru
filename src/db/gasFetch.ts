/**
 * Client-side helper for routing Google Apps Script & Google Sheets GET reads
 * through the Express server-side TTL cache + in-flight request coalescing proxy,
 * with automatic direct-fetch fallback if running in static hosting without Express.
 */

export interface GasGetOptions {
  force?: boolean;
  timeoutMs?: number;
}

export async function cachedGasGet(rawUrl: string, options: GasGetOptions = {}): Promise<Response> {
  const { force = false, timeoutMs = 22000 } = options;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Only use proxy when running in browser context with relative /api origin
    const canUseProxy = typeof window !== 'undefined' && typeof fetch === 'function';
    if (canUseProxy) {
      try {
        const proxyUrl = `/api/sheets-cache?url=${encodeURIComponent(rawUrl)}${force ? '&force=1' : ''}`;
        const proxyRes = await fetch(proxyUrl, {
          method: 'GET',
          signal: controller.signal,
          headers: { Accept: 'application/json, text/plain, text/csv, */*' },
        });

        // Confirm response actually came from our Express cache middleware (not a static SPA HTML fallback)
        const fromCacheProxy = proxyRes.headers.has('x-sheets-cache');
        if (fromCacheProxy && (proxyRes.ok || (proxyRes.status >= 400 && proxyRes.status < 500 && proxyRes.status !== 404))) {
          return proxyRes;
        }
      } catch (proxyErr: any) {
        // If aborted by timeout, fall through or rethrow; otherwise fallback to direct fetch
        if (proxyErr?.name === 'AbortError') {
          throw proxyErr;
        }
      }
    }

    // Fallback to direct fetch (e.g. static deployment or transient proxy error)
    return await fetch(rawUrl, {
      method: 'GET',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Fire-and-forget invalidation of server-side cached GAS/Sheets responses after a mutation.
 */
export function invalidateServerGasCache(targetUrl?: string): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  try {
    fetch('/api/sheets-cache/invalidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: targetUrl || '' }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Ignore invalidation network errors
  }
}

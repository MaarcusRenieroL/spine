import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context, MiddlewareHandler } from "hono";

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  enabled?: boolean;
  /**
   * Trust X-Forwarded-For / X-Real-IP. Enable only when the server sits behind
   * a reverse proxy that strips client-supplied forwarding headers.
   */
  trustProxy?: boolean;
}

/** Hard cap on tracked buckets; prevents unbounded growth under IP spoofing. */
const MAX_BUCKETS = 10_000;

/**
 * Resolves the client IP address securely.
 * - When trustProxy is enabled, checks X-Forwarded-For (leftmost IP) and
 *   X-Real-IP before falling back to connection info.
 * - When trustProxy is disabled, ignores proxy headers and uses connection info
 *   (or "local" in test environments).
 */
export function resolveClientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const realIp = c.req.header("x-real-ip")?.trim();
    if (realIp) return realIp;
    const xff = c.req.header("x-forwarded-for");
    if (xff) {
      // Take the right-most proxy-appended IP, not the spoofable leftmost client header.
      const parts = xff
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const rightMost = parts[parts.length - 1];
      if (rightMost) return rightMost;
    }
  }

  try {
    const info = getConnInfo(c);
    const address = info?.remote?.address;
    if (address) return address;
  } catch {
    // Not running under @hono/node-server (e.g. app.request in tests).
  }

  return "local";
}

function pruneExpired(buckets: Map<string, number[]>, cutoff: number): void {
  for (const [key, timestamps] of buckets) {
    const recent = timestamps.filter((ts) => ts > cutoff);
    if (recent.length === 0) {
      buckets.delete(key);
    } else {
      buckets.set(key, recent);
    }
  }
}

/**
 * In-memory sliding-window rate limiter keyed by client IP and request path.
 */
export function createRateLimiter(options: RateLimiterOptions): MiddlewareHandler {
  const { windowMs, max, enabled = true, trustProxy = false } = options;
  const buckets = new Map<string, number[]>();

  return async (c, next) => {
    if (!enabled) {
      await next();
      return;
    }

    const ip = resolveClientIp(c, trustProxy);
    const key = `${ip}:${c.req.path}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    if (buckets.size >= MAX_BUCKETS) {
      pruneExpired(buckets, cutoff);
      while (buckets.size >= MAX_BUCKETS) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }
    }

    const recent = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= max) {
      const oldest = recent[0] ?? now;
      const retryAfterSecs = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      buckets.set(key, recent);
      c.header("Retry-After", String(retryAfterSecs));
      return c.json(
        {
          error: "Too many attempts. Please try again later.",
          code: "RATE_LIMITED",
        },
        429,
      );
    }

    recent.push(now);
    buckets.set(key, recent);
    await next();
  };
}

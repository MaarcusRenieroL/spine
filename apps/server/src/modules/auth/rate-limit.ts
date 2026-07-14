import type { MiddlewareHandler } from "hono";

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  enabled?: boolean;
}

/**
 * In-memory sliding-window rate limiter keyed by client IP and request path.
 */
export function createRateLimiter(options: RateLimiterOptions): MiddlewareHandler {
  const { windowMs, max, enabled = true } = options;
  const buckets = new Map<string, number[]>();

  return async (c, next) => {
    if (!enabled) {
      await next();
      return;
    }

    const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
    const realIp = c.req.header("x-real-ip")?.trim();
    const ip = forwarded || realIp || "local";
    const key = `${ip}:${c.req.path}`;
    const now = Date.now();
    const cutoff = now - windowMs;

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

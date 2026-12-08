import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context, MiddlewareHandler } from "hono";

interface RequestLogOptions {
  /** Trust X-Forwarded-For / X-Real-IP from a reverse proxy. */
  trustProxy: boolean;
  /** Log sink. Defaults to console.log, which `docker logs` captures. */
  write?: (line: string) => void;
}

function clientAddress(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = c.req.header("x-forwarded-for");
    if (forwarded) return forwarded.split(",")[0]?.trim() || "-";
    const realIp = c.req.header("x-real-ip");
    if (realIp) return realIp;
  }
  try {
    return getConnInfo(c).remote.address ?? "-";
  } catch {
    // Not served by @hono/node-server (e.g. app.request() in tests).
    return "-";
  }
}

/**
 * Logs one line per request: method, path, status, duration and client.
 * The query string is deliberately omitted — OAuth callbacks carry codes and
 * state values in it, and request logs must never hold secrets.
 */
export function requestLog(options: RequestLogOptions): MiddlewareHandler {
  const write = options.write ?? ((line: string) => console.log(line));

  return async (c, next) => {
    const startedAt = performance.now();
    let failed = false;
    try {
      await next();
    } catch (error) {
      failed = true;
      throw error;
    } finally {
      const status = failed ? 500 : (c.res?.status ?? 0);
      const elapsedMs = Math.round(performance.now() - startedAt);
      write(
        `${new Date().toISOString()} ${c.req.method.padEnd(6)} ${new URL(c.req.url).pathname} ` +
          `${status} ${elapsedMs}ms ${clientAddress(c, options.trustProxy)} ` +
          `ua="${c.req.header("user-agent") ?? "-"}"`,
      );
    }
  };
}

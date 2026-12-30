import type { ServerDbAdapter } from "@spine/db";
import { SyncPullQuerySchema, SyncPushRequestSchema } from "@spine/types";
import { Hono } from "hono";
import type { ServerConfig } from "../../config.js";
import { createRateLimiter } from "../auth/rate-limit.js";
import { type AuthContextVariables, createRequireAuth } from "../auth/routes.js";

export function createSyncRoutes(db: ServerDbAdapter, config: ServerConfig) {
  const app = new Hono<{ Variables: AuthContextVariables }>();
  const requireAuth = createRequireAuth(db, config);
  const syncRateLimit = createRateLimiter({
    windowMs: 60_000,
    max: config.rateLimitMax ?? 120,
    enabled: config.rateLimitEnabled,
    trustProxy: config.trustProxy,
  });

  app.use("*", syncRateLimit, requireAuth);

  app.post("/push", async (c) => {
    const user = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = SyncPushRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid sync push payload", details: parsed.error.flatten() }, 400);
    }

    const result = await db.applySyncMutations(user.id, parsed.data.mutations, Date.now());
    return c.json(result);
  });

  app.get("/pull", async (c) => {
    const user = c.get("authUser");
    const parsed = SyncPullQuerySchema.safeParse({
      after_seq: c.req.query("after_seq"),
      limit: c.req.query("limit"),
    });
    if (!parsed.success) {
      return c.json({ error: "Invalid sync pull query", details: parsed.error.flatten() }, 400);
    }

    const result = await db.pullSyncChanges(user.id, parsed.data.after_seq, parsed.data.limit);
    return c.json(result);
  });

  return app;
}

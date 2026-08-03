import type { ServerDbAdapter } from "@spine/db";
import { SaveVaultKeyBundleRequestSchema, VaultKeyBundleSchema } from "@spine/types";
import { Hono } from "hono";
import type { ServerConfig } from "../../config.js";
import { type AuthContextVariables, createRequireAuth } from "../auth/routes.js";

export function createVaultKeyRoutes(db: ServerDbAdapter, config: ServerConfig) {
  const app = new Hono<{ Variables: AuthContextVariables }>();
  const requireAuth = createRequireAuth(db, config);

  app.use("*", requireAuth);

  app.get("/", async (c) => {
    const user = c.get("authUser");
    const record = await db.getVaultKeyBundle(user.id);
    if (!record) {
      return c.json({ configured: false, bundle: null, updated_at_ms: null });
    }
    const parsed = VaultKeyBundleSchema.safeParse(JSON.parse(record.bundle_json));
    if (!parsed.success) {
      return c.json({ error: "Stored vault key bundle is invalid" }, 500);
    }
    return c.json({
      configured: true,
      bundle: parsed.data,
      updated_at_ms: record.updated_at_ms,
    });
  });

  app.put("/", async (c) => {
    const user = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = SaveVaultKeyBundleRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid vault key bundle payload", details: parsed.error.flatten() },
        400,
      );
    }
    const saved = await db.upsertVaultKeyBundle(
      user.id,
      JSON.stringify(parsed.data.bundle),
      Date.now(),
    );
    return c.json({
      configured: true,
      bundle: parsed.data.bundle,
      updated_at_ms: saved.updated_at_ms,
    });
  });

  return app;
}

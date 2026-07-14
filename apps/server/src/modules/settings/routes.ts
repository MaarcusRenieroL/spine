import type { ServerDbAdapter } from "@spine/db";
import { UpdateSettingsRequestSchema } from "@spine/types";
import { Hono } from "hono";
import type { ServerConfig } from "../../config.js";
import { type AuthContextVariables, createRequireAuth, toAuthUser } from "../auth/routes.js";

export function createSettingsRoutes(db: ServerDbAdapter, config: ServerConfig) {
  const app = new Hono<{ Variables: AuthContextVariables }>();
  const requireAuth = createRequireAuth(db, config);

  app.use("*", requireAuth);

  app.patch("/", async (c) => {
    const user = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = UpdateSettingsRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid settings payload", details: parsed.error.flatten() }, 400);
    }

    const updated = await db.updateUserSettings({
      user_id: user.id,
      name: parsed.data.name,
      biometric_enabled: parsed.data.biometric_enabled,
      enabled_modules_json: parsed.data.enabled_modules
        ? JSON.stringify(parsed.data.enabled_modules)
        : undefined,
      appearance_theme: parsed.data.appearance_theme,
      updated_at_ms: Date.now(),
    });

    return c.json({ user: toAuthUser(updated) });
  });

  return app;
}

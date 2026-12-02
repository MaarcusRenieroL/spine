import type { ServerDbAdapter } from "@spine/db";
import { Hono } from "hono";
import { SignJWT, jwtVerify } from "jose";
import type { ServerConfig } from "../../config.js";
import { type AuthContextVariables, createRequireAuth } from "../auth/routes.js";
import {
  type FetchLike,
  buildGcalAuthUrl,
  encryptGcalRefreshToken,
  exchangeGcalAuthCode,
  fetchGoogleUserEmail,
  isGcalConfigured,
  syncGoogleCalendarForUser,
} from "./gcal-service.js";

export function createCalendarRoutes(
  db: ServerDbAdapter,
  config: ServerConfig,
  fetchFn: FetchLike = fetch,
) {
  const app = new Hono<{ Variables: AuthContextVariables }>();
  const requireAuth = createRequireAuth(db, config);
  const jwtKey = new TextEncoder().encode(config.jwtSecret);

  app.get("/gcal/status", requireAuth, async (c) => {
    const user = c.get("authUser");
    const conn = await db.getGcalConnection(user.id);
    return c.json({
      configured: isGcalConfigured(config),
      connected: Boolean(conn),
      email: conn?.email ?? null,
      calendar_id: conn?.calendar_id ?? "primary",
      last_synced_at_ms: conn?.last_synced_at_ms ?? null,
    });
  });

  app.get("/gcal/auth-url", requireAuth, async (c) => {
    if (!isGcalConfigured(config)) {
      return c.json({ error: "Google Calendar OAuth is not configured on this server." }, 501);
    }
    const user = c.get("authUser");
    const state = await new SignJWT({ purpose: "gcal_oauth" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setAudience("spine-gcal-oauth")
      .setExpirationTime("10m")
      .sign(jwtKey);
    return c.json({ url: buildGcalAuthUrl(config, state) });
  });

  function escapeHtml(raw: string): string {
    return raw
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  app.get("/gcal/callback", async (c) => {
    const oauthError = c.req.query("error");
    if (oauthError) {
      return c.html(
        `<html><body style='font-family:sans-serif;padding:24px'><h2>Google Sign-In Cancelled</h2><p>${escapeHtml(oauthError)}</p></body></html>`,
        400,
      );
    }
    const code = c.req.query("code");
    const state = c.req.query("state");
    if (!code || !state) {
      return c.json({ error: "Missing code or state parameter" }, 400);
    }

    let userId = "";
    try {
      const { payload } = await jwtVerify(state, jwtKey, { audience: "spine-gcal-oauth" });
      if (payload.purpose !== "gcal_oauth" || typeof payload.sub !== "string" || !payload.sub) {
        return c.json({ error: "Invalid OAuth state" }, 400);
      }
      userId = payload.sub;
    } catch {
      return c.json({ error: "Expired or invalid OAuth state" }, 400);
    }

    try {
      const tokens = await exchangeGcalAuthCode(config, code, fetchFn);
      const existing = await db.getGcalConnection(userId);
      const encryptedRefresh = tokens.refresh_token
        ? encryptGcalRefreshToken(tokens.refresh_token, config.serverMasterKey)
        : existing?.refresh_token_encrypted_json;

      if (!encryptedRefresh) {
        return c.json(
          { error: "Google did not return a refresh_token. Revoke access and reconnect." },
          400,
        );
      }

      const email = await fetchGoogleUserEmail(tokens.access_token, fetchFn);
      const nowMs = Date.now();
      await db.upsertGcalConnection({
        user_id: userId,
        email: email ?? existing?.email ?? null,
        refresh_token_encrypted_json: encryptedRefresh,
        calendar_id: existing?.calendar_id ?? "primary",
        sync_token: existing?.sync_token ?? null,
        last_synced_at_ms: existing?.last_synced_at_ms ?? null,
        created_at_ms: existing?.created_at_ms ?? nowMs,
        updated_at_ms: nowMs,
      });

      const syncRes = await syncGoogleCalendarForUser(db, config, userId, fetchFn).catch(() => ({
        pulled: 0,
        deleted: 0,
        pushed: 0,
        nextSyncToken: null,
      }));

      return c.html(
        `<html><body style="font-family:-apple-system,sans-serif;background:#FFF;color:#09090B;padding:32px;max-width:460px;margin:40px auto;border:1px solid #E4E4E7;border-radius:14px;">
          <h2 style="margin-top:0">Google Calendar Connected</h2>
          <p style="color:#52525B">Account: <strong>${escapeHtml(email ?? "Connected")}</strong></p>
          <p style="color:#52525B">Initial sync pulled ${syncRes.pulled} event(s) and pushed ${syncRes.pushed} event(s).</p>
          <p style="color:#71717A;font-size:13px;">You can close this tab and return to Spine.</p>
        </body></html>`,
      );
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "Google Calendar OAuth callback failed" },
        502,
      );
    }
  });

  app.post("/gcal/sync", requireAuth, async (c) => {
    const user = c.get("authUser");
    try {
      const result = await syncGoogleCalendarForUser(db, config, user.id, fetchFn);
      return c.json({ ok: true, ...result });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "Google Calendar sync failed" },
        400,
      );
    }
  });

  app.post("/gcal/disconnect", requireAuth, async (c) => {
    const user = c.get("authUser");
    await db.deleteGcalConnection(user.id);
    return c.json({ ok: true });
  });

  return app;
}

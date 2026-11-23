import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import { describe, expect, it } from "vitest";
import { loadServerConfig } from "../config.js";
import {
  type FetchLike,
  encryptGcalRefreshToken,
  syncGoogleCalendarForUser,
} from "../modules/calendar/gcal-service.js";
import { createCalendarRoutes } from "../modules/calendar/routes.js";

describe("Google Calendar server sync", () => {
  it("performs incremental syncToken pull (with 410 fallback) and pushes local events", async () => {
    const sqlite = openSqliteDb(":memory:");
    runSqliteMigrations(sqlite);
    const db = new SqliteServerDbAdapter(sqlite);
    const config = loadServerConfig({
      gcalClientId: "test-client",
      gcalClientSecret: "test-secret",
    });

    const user = await db.createOwnerUser({
      user: {
        id: "user-1",
        email: "owner@spine.local",
        name: "Owner",
        two_factor_enabled: false,
        biometric_enabled: false,
        enabled_modules_json: "[]",
        appearance_theme: "light",
        recovery_key_hash: "rec-hash",
        created_at_ms: 1000,
        updated_at_ms: 1000,
      },
      account: {
        id: "acc-1",
        user_id: "user-1",
        provider_id: "credential",
        account_id: "owner@spine.local",
        password_hash: "hash",
        created_at_ms: 1000,
        updated_at_ms: 1000,
      },
      twoFactor: {
        id: "2fa-1",
        user_id: "user-1",
        secret_enc_json: "{}",
        backup_codes_json: "[]",
        verified: false,
        created_at_ms: 1000,
        updated_at_ms: 1000,
      },
    });

    // Seed one local event without google_event_id to test push
    await db.applySyncMutations(
      user.id,
      [
        {
          mutation_id: "mut-local-1",
          entity_type: "calendar_event",
          entity_id: "evt-local-1",
          op: "UPSERT",
          base_version: 0,
          payload: {
            title: "Local Block",
            start_date: "2026-12-08",
            end_date: "2026-12-08",
            start_time_hhmm: "10:00",
            end_time_hhmm: "11:00",
            is_all_day: false,
            kind: "TIME_BLOCK",
            recurrence_rule: "NONE",
            is_blocking_reminder: false,
            is_cancelled: false,
          },
          created_at_ms: 2000,
        },
      ],
      2000,
    );

    await db.upsertGcalConnection({
      user_id: user.id,
      email: "owner@gmail.com",
      refresh_token_encrypted_json: encryptGcalRefreshToken("refresh-123", config.serverMasterKey),
      calendar_id: "primary",
      sync_token: "stale-token",
      last_synced_at_ms: null,
      created_at_ms: 1000,
      updated_at_ms: 1000,
    });

    let pullCalls = 0;
    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "access-xyz" }), { status: 200 });
      }
      if (url.includes("/events") && (!init?.method || init.method === "GET")) {
        pullCalls += 1;
        if (url.includes("syncToken=stale-token")) {
          return new Response("Gone", { status: 410 });
        }
        return new Response(
          JSON.stringify({
            nextSyncToken: "next-tok-2",
            items: [
              {
                id: "gcal-1",
                etag: '"etag-1"',
                summary: "Team Sync",
                start: { dateTime: "2026-12-09T14:00:00Z" },
                end: { dateTime: "2026-12-09T15:00:00Z" },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/events") && init?.method === "POST") {
        return new Response(JSON.stringify({ id: "gcal-pushed-1", etag: '"etag-2"' }), {
          status: 200,
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await syncGoogleCalendarForUser(db, config, user.id, mockFetch);
    expect(pullCalls).toBe(2); // 410 stale-token + full retry
    expect(result.pulled).toBe(1);
    expect(result.pushed).toBe(1);
    expect(result.nextSyncToken).toBe("next-tok-2");

    const conn = await db.getGcalConnection(user.id);
    expect(conn?.sync_token).toBe("next-tok-2");

    const pulled = await db.pullSyncChanges(user.id, 0, 50);
    expect(pulled.records.some((r) => r.payload.google_event_id === "gcal-1")).toBe(true);
    expect(pulled.records.some((r) => r.payload.google_event_id === "gcal-pushed-1")).toBe(true);

    // Ensure routes construct cleanly
    const routes = createCalendarRoutes(db, config, mockFetch);
    expect(routes).toBeDefined();

    await db.close();
  });
});

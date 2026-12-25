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
  it("pulls singleEvents window, fixes inclusive all-day dates, prunes stale synced events, skips unchanged etags, and pushes local events", async () => {
    const sqlite = openSqliteDb(":memory:");
    runSqliteMigrations(sqlite);
    const db = new SqliteServerDbAdapter(sqlite);
    const config = loadServerConfig({
      gcalClientId: "test-client",
      gcalClientSecret: "test-secret",
      gcalTimeZone: "Asia/Kolkata",
      gcalExtraCalendarIds: ["girlfriend@gmail.com"],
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

    // Seed one local timed event without google_event_id, one local all-day event, and one stale 2023 Google event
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
        {
          mutation_id: "mut-local-allday",
          entity_type: "calendar_event",
          entity_id: "evt-local-allday",
          op: "UPSERT",
          base_version: 0,
          payload: {
            title: "Local All-Day",
            start_date: "2026-12-25",
            end_date: "2026-12-25",
            start_time_hhmm: null,
            end_time_hhmm: null,
            is_all_day: true,
            kind: "EVENT",
            recurrence_rule: "NONE",
            is_blocking_reminder: false,
            is_cancelled: false,
          },
          created_at_ms: 2000,
        },
        {
          mutation_id: "mut-stale-1",
          entity_type: "calendar_event",
          entity_id: "evt-stale-1",
          op: "UPSERT",
          base_version: 0,
          payload: {
            title: "Old 2023 Recurring Class",
            start_date: "2023-05-29",
            end_date: "2023-05-29",
            start_time_hhmm: "18:00",
            end_time_hhmm: "19:00",
            is_all_day: false,
            kind: "EVENT",
            recurrence_rule: "DAILY",
            is_blocking_reminder: false,
            google_event_id: "stale-gcal-2023",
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

    const pullUrls: URL[] = [];
    const pushedBodies: Array<Record<string, unknown>> = [];
    const pushedUrls: string[] = [];
    const primaryItems: Array<Record<string, unknown>> = [
      {
        id: "gcal-1_20261209T140000Z",
        etag: '"etag-1"',
        summary: "Team Sync",
        start: { dateTime: "2026-12-09T14:00:00Z" },
        end: { dateTime: "2026-12-09T15:00:00Z" },
        recurrence: ["RRULE:FREQ=DAILY;COUNT=2"],
      },
      {
        id: "gcal-allday-1",
        etag: '"etag-allday"',
        summary: "DMAT",
        start: { date: "2027-01-16" },
        end: { date: "2027-01-17" },
      },
      {
        id: "shared-invite-1",
        etag: '"etag-shared-primary"',
        summary: "Date Night",
        start: { dateTime: "2026-12-20T14:00:00+01:00" },
        end: { dateTime: "2026-12-20T15:00:00+01:00" },
      },
    ];
    const extraItems: Array<Record<string, unknown>> = [
      {
        id: "shared-invite-1",
        etag: '"etag-shared-gf"',
        summary: "Date Night",
        start: { dateTime: "2026-12-20T14:00:00+01:00" },
        end: { dateTime: "2026-12-20T15:00:00+01:00" },
      },
      {
        id: "gf-late-cest",
        etag: '"etag-gf-cest"',
        summary: "Berlin Late Call",
        start: { dateTime: "2026-07-15T21:00:00+02:00" },
        end: { dateTime: "2026-07-15T22:00:00+02:00" },
      },
    ];
    let pushCount = 0;

    const mockFetch: FetchLike = async (input, init) => {
      const urlStr = String(input);
      if (urlStr.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "access-xyz" }), { status: 200 });
      }
      if (urlStr.includes("/events") && (!init?.method || init.method === "GET")) {
        const parsed = new URL(urlStr);
        pullUrls.push(parsed);
        const items = parsed.pathname.includes(encodeURIComponent("girlfriend@gmail.com"))
          ? extraItems
          : primaryItems;
        return new Response(
          JSON.stringify({
            items,
          }),
          { status: 200 },
        );
      }
      if (urlStr.includes("/events") && init?.method === "POST") {
        pushCount += 1;
        pushedUrls.push(urlStr);
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        pushedBodies.push(body);
        const created = {
          id: `gcal-pushed-${pushCount}`,
          etag: `"etag-pushed-${pushCount}"`,
          summary: body.summary,
          start: body.start,
          end: body.end,
        };
        primaryItems.push(created);
        return new Response(JSON.stringify({ id: created.id, etag: created.etag }), {
          status: 200,
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await syncGoogleCalendarForUser(db, config, user.id, mockFetch);
    expect(pullUrls).toHaveLength(2);
    expect(pullUrls[0]?.searchParams.get("singleEvents")).toBe("true");
    expect(pullUrls[0]?.searchParams.get("syncToken")).toBeNull();
    expect(pullUrls[0]?.searchParams.get("timeMin")).toBeTruthy();
    expect(pullUrls[0]?.searchParams.get("timeMax")).toBeTruthy();

    expect(result.pulled).toBe(5);
    expect(result.deleted).toBe(1);
    expect(result.pushed).toBe(2);
    expect(result.nextSyncToken).toBeNull();

    const conn = await db.getGcalConnection(user.id);
    expect(conn?.sync_token).toBeNull();

    // Pushes only go to primary and include +05:30 + Asia/Kolkata for timed events
    expect(pushedUrls.every((u) => u.includes("/calendars/primary/events"))).toBe(true);
    const timedPush = pushedBodies.find((b) => b.summary === "Local Block");
    expect(timedPush?.start).toEqual({
      dateTime: "2026-12-08T10:00:00+05:30",
      timeZone: "Asia/Kolkata",
    });
    expect(timedPush?.end).toEqual({
      dateTime: "2026-12-08T11:00:00+05:30",
      timeZone: "Asia/Kolkata",
    });

    const allDayPush = pushedBodies.find((b) => b.summary === "Local All-Day");
    expect(allDayPush?.start).toEqual({ date: "2026-12-25" });
    expect(allDayPush?.end).toEqual({ date: "2026-12-26" });

    const pulled = await db.pullSyncChanges(user.id, 0, 50);
    const teamSync = pulled.records.find(
      (r) => r.payload.google_event_id === "gcal-1_20261209T140000Z",
    );
    expect(teamSync?.payload.recurrence_rule).toBe("NONE");
    expect(teamSync?.payload.start_time_hhmm).toBe("19:30");

    // German winter time (CET +01:00) 14:00 -> 18:30 IST
    const gfShared = pulled.records.find(
      (r) => r.payload.google_event_id === "girlfriend@gmail.com::shared-invite-1",
    );
    expect(gfShared?.payload.google_calendar_id).toBe("girlfriend@gmail.com");
    expect(gfShared?.payload.color_tag).toBe("#ec4899");
    expect(gfShared?.payload.start_date).toBe("2026-12-20");
    expect(gfShared?.payload.start_time_hhmm).toBe("18:30");
    expect(gfShared?.payload.end_time_hhmm).toBe("19:30");

    // German summer time (CEST +02:00) 21:00 -> 00:30 IST next day
    const gfLateCest = pulled.records.find(
      (r) => r.payload.google_event_id === "girlfriend@gmail.com::gf-late-cest",
    );
    expect(gfLateCest?.payload.start_date).toBe("2026-07-16");
    expect(gfLateCest?.payload.start_time_hhmm).toBe("00:30");
    expect(gfLateCest?.payload.end_time_hhmm).toBe("01:30");

    const allDay = pulled.records.find((r) => r.payload.google_event_id === "gcal-allday-1");
    expect(allDay?.payload.start_date).toBe("2027-01-16");
    expect(allDay?.payload.end_date).toBe("2027-01-16");

    const stale = pulled.records.find((r) => r.entity_id === "evt-stale-1");
    expect(stale?.deleted_at_ms).not.toBeNull();

    expect(pulled.records.some((r) => r.payload.google_event_id === "gcal-pushed-1")).toBe(true);
    expect(pulled.records.some((r) => r.payload.google_event_id === "gcal-pushed-2")).toBe(true);

    // Second sync with unchanged etags should not re-upsert or re-push
    const second = await syncGoogleCalendarForUser(db, config, user.id, mockFetch);
    expect(second.pulled).toBe(0);
    expect(second.deleted).toBe(0);
    expect(second.pushed).toBe(0);

    // Ensure routes construct cleanly
    const routes = createCalendarRoutes(db, config, mockFetch);
    expect(routes).toBeDefined();

    await db.close();
  });
});

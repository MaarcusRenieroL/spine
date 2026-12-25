import { uuidv7 } from "@spine/core";
import { type DualLayerEnvelope, decryptDualLayer, encryptDualLayer } from "@spine/crypto";
import type { ServerDbAdapter } from "@spine/db";
import type { CalendarEventPayload } from "@spine/types";
import type { ServerConfig } from "../../config.js";

export type FetchLike = typeof fetch;

const GCAL_AAD = "spine:gcal-refresh-token:v1";

export interface GcalEventItem {
  id: string;
  etag?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  recurrence?: string[];
  iCalUID?: string;
}

export interface GcalSyncResult {
  pulled: number;
  deleted: number;
  pushed: number;
  nextSyncToken: string | null;
}

export function isGcalConfigured(config: ServerConfig): boolean {
  return Boolean(config.gcalClientId && config.gcalClientSecret);
}

export function buildGcalAuthUrl(config: ServerConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.gcalClientId,
    redirect_uri: config.gcalRedirectUri,
    response_type: "code",
    scope:
      "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email",
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function encryptGcalRefreshToken(refreshToken: string, serverMasterKey: Uint8Array): string {
  const envelope = encryptDualLayer(serverMasterKey, refreshToken, GCAL_AAD);
  return JSON.stringify(envelope);
}

export function decryptGcalRefreshToken(
  encryptedJson: string,
  serverMasterKey: Uint8Array,
): string {
  const envelope = JSON.parse(encryptedJson) as DualLayerEnvelope;
  return new TextDecoder().decode(decryptDualLayer(serverMasterKey, envelope, GCAL_AAD));
}

export async function exchangeGcalAuthCode(
  config: ServerConfig,
  code: string,
  fetchFn: FetchLike = fetch,
): Promise<{ access_token: string; refresh_token?: string }> {
  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.gcalClientId,
      client_secret: config.gcalClientSecret,
      redirect_uri: config.gcalRedirectUri,
      grant_type: "authorization_code",
    }).toString(),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Calendar OAuth token exchange failed (${res.status}): ${errText}`);
  }
  return (await res.json()) as { access_token: string; refresh_token?: string };
}

export async function refreshGcalAccessToken(
  config: ServerConfig,
  refreshToken: string,
  fetchFn: FetchLike = fetch,
): Promise<string> {
  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.gcalClientId,
      client_secret: config.gcalClientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }).toString(),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Calendar access token refresh failed (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

export async function fetchGoogleUserEmail(
  accessToken: string,
  fetchFn: FetchLike = fetch,
): Promise<string | null> {
  const res = await fetchFn("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { email?: string };
  return data.email ?? null;
}

const EXTRA_CALENDAR_COLOR_TAG = "#ec4899";

function formatDateTimeInZone(date: Date, timeZone: string): { date: string; hhmm: string } | null {
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const byType = new Map(parts.map((p) => [p.type, p.value]));
  const year = byType.get("year");
  const month = byType.get("month");
  const day = byType.get("day");
  const rawHour = byType.get("hour");
  const minute = byType.get("minute");
  if (!year || !month || !day || !rawHour || !minute) return null;
  const hour = rawHour === "24" ? "00" : rawHour;
  return { date: `${year}-${month}-${day}`, hhmm: `${hour}:${minute}` };
}

function getTimeZoneOffsetString(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset",
  }).formatToParts(date);
  const tzName = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  if (tzName === "GMT" || tzName === "UTC") return "Z";
  return tzName.replace(/^GMT/, "");
}

function parseGoogleDateTime(
  part: { date?: string; dateTime?: string } | undefined,
  timeZone: string,
): {
  date: string;
  hhmm: string | null;
  isAllDay: boolean;
} | null {
  if (!part) return null;
  if (part.date) {
    return { date: part.date.slice(0, 10), hhmm: null, isAllDay: true };
  }
  if (part.dateTime) {
    const dt = part.dateTime;
    const formatted = formatDateTimeInZone(new Date(dt), timeZone);
    if (formatted) {
      return { date: formatted.date, hhmm: formatted.hhmm, isAllDay: false };
    }
    const date = dt.slice(0, 10);
    const timeMatch = dt.match(/T(\d{2}:\d{2})/);
    return { date, hhmm: timeMatch?.[1] ?? "09:00", isAllDay: false };
  }
  return null;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return shifted.toISOString().slice(0, 10);
}

function toGoogleEventBody(p: CalendarEventPayload, timeZone: string): Record<string, unknown> {
  const body: Record<string, unknown> = {
    summary: p.title,
    description: p.description_md ?? undefined,
    location: p.location ?? undefined,
  };
  if (p.is_all_day || !p.start_time_hhmm) {
    body.start = { date: p.start_date };
    body.end = { date: shiftIsoDate(p.end_date, 1) };
  } else {
    const startOffset = getTimeZoneOffsetString(new Date(`${p.start_date}T12:00:00Z`), timeZone);
    const endOffset = getTimeZoneOffsetString(new Date(`${p.end_date}T12:00:00Z`), timeZone);
    body.start = {
      dateTime: `${p.start_date}T${p.start_time_hhmm}:00${startOffset}`,
      timeZone,
    };
    body.end = {
      dateTime: `${p.end_date}T${p.end_time_hhmm ?? p.start_time_hhmm}:00${endOffset}`,
      timeZone,
    };
  }
  return body;
}

async function listAllCalendarRecords(db: ServerDbAdapter, userId: string) {
  const byId = new Map<
    string,
    {
      id: string;
      version: number;
      deleted_at_ms: number | null;
      payload: CalendarEventPayload;
    }
  >();
  let afterSeq = 0;
  for (;;) {
    const page = await db.pullSyncChanges(userId, afterSeq, 500);
    for (const rec of page.records) {
      if (rec.entity_type === "calendar_event") {
        byId.set(rec.entity_id, {
          id: rec.entity_id,
          version: rec.version,
          deleted_at_ms: rec.deleted_at_ms,
          payload: rec.payload as unknown as CalendarEventPayload,
        });
      }
    }
    if (!page.has_more || page.next_seq <= afterSeq) break;
    afterSeq = page.next_seq;
  }
  return Array.from(byId.values());
}

export async function syncGoogleCalendarForUser(
  db: ServerDbAdapter,
  config: ServerConfig,
  userId: string,
  fetchFn: FetchLike = fetch,
): Promise<GcalSyncResult> {
  const conn = await db.getGcalConnection(userId);
  if (!conn) {
    throw new Error("Google Calendar is not connected");
  }

  const refreshToken = decryptGcalRefreshToken(
    conn.refresh_token_encrypted_json,
    config.serverMasterKey,
  );
  const accessToken = await refreshGcalAccessToken(config, refreshToken, fetchFn);
  const primaryCalendarId = conn.calendar_id || "primary";
  const timeZone = config.gcalTimeZone || "Asia/Kolkata";
  const calendarIds = [
    primaryCalendarId,
    ...config.gcalExtraCalendarIds.filter((id) => id && id !== primaryCalendarId),
  ];
  const configuredCalendars = new Set(calendarIds);

  const nowMs = Date.now();
  const timeMin = new Date(nowMs - 30 * 24 * 60 * 60 * 1000).toISOString();
  const timeMax = new Date(nowMs + 120 * 24 * 60 * 60 * 1000).toISOString();

  async function pullCalendarEvents(
    calId: string,
    isPrimary: boolean,
  ): Promise<GcalEventItem[] | null> {
    let pageToken: string | null = null;
    const items: GcalEventItem[] = [];
    for (let page = 0; page < 20; page += 1) {
      const url = new URL(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`,
      );
      url.searchParams.set("singleEvents", "true");
      url.searchParams.set("orderBy", "startTime");
      url.searchParams.set("maxResults", "250");
      url.searchParams.set("timeMin", timeMin);
      url.searchParams.set("timeMax", timeMax);
      if (pageToken) {
        url.searchParams.set("pageToken", pageToken);
      }
      const res = await fetchFn(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        if (isPrimary) {
          throw new Error(`Google Calendar pull failed (${res.status}): ${errText}`);
        }
        console.warn(`[gcal] extra calendar "${calId}" pull failed (${res.status}): ${errText}`);
        return null;
      }
      const pageData = (await res.json()) as {
        items?: GcalEventItem[];
        nextPageToken?: string;
      };
      if (pageData.items) items.push(...pageData.items);
      if (!pageData.nextPageToken) break;
      pageToken = pageData.nextPageToken;
    }
    return items;
  }

  const existingRecords = await listAllCalendarRecords(db, userId);
  const byGoogleId = new Map(
    existingRecords
      .filter((r) => r.payload.google_event_id)
      .map((r) => [r.payload.google_event_id as string, r]),
  );

  const seenGoogleIds = new Set<string>();
  const syncedCalendars = new Set<string>();
  let pulled = 0;
  let deleted = 0;

  for (const calId of calendarIds) {
    const isPrimary = calId === primaryCalendarId;
    const calItems = await pullCalendarEvents(calId, isPrimary);
    if (calItems === null) continue;
    syncedCalendars.add(calId);

    for (const item of calItems) {
      if (item.status === "cancelled") {
        continue;
      }

      const startParsed = parseGoogleDateTime(item.start, timeZone);
      if (!startParsed) continue;
      const scopedGoogleId = isPrimary ? item.id : `${calId}::${item.id}`;
      seenGoogleIds.add(scopedGoogleId);
      const endParsed = parseGoogleDateTime(item.end, timeZone);
      let endDate: string;
      if (startParsed.isAllDay && endParsed?.isAllDay) {
        const inclusive = shiftIsoDate(endParsed.date, -1);
        endDate = inclusive >= startParsed.date ? inclusive : startParsed.date;
      } else {
        endDate =
          endParsed && endParsed.date >= startParsed.date ? endParsed.date : startParsed.date;
      }

      const startTime = startParsed.isAllDay ? null : startParsed.hhmm;
      const endTime = startParsed.isAllDay ? null : (endParsed?.hhmm ?? startParsed.hhmm);

      const existing = byGoogleId.get(scopedGoogleId);
      if (
        existing &&
        existing.deleted_at_ms === null &&
        existing.payload.google_etag &&
        item.etag &&
        existing.payload.google_etag === item.etag &&
        existing.payload.recurrence_rule === "NONE" &&
        existing.payload.start_date === startParsed.date &&
        existing.payload.end_date === endDate &&
        existing.payload.start_time_hhmm === startTime &&
        existing.payload.end_time_hhmm === endTime
      ) {
        continue;
      }

      const payload: CalendarEventPayload = {
        title: item.summary?.trim() || "(Untitled Event)",
        description_md: item.description ?? null,
        location: item.location ?? null,
        start_date: startParsed.date,
        end_date: endDate,
        start_time_hhmm: startTime,
        end_time_hhmm: endTime,
        is_all_day: startParsed.isAllDay,
        kind: existing?.payload.kind ?? "EVENT",
        recurrence_rule: "NONE",
        reminder_mins_before: existing?.payload.reminder_mins_before ?? null,
        is_blocking_reminder: existing?.payload.is_blocking_reminder ?? false,
        linked_task_id: existing?.payload.linked_task_id ?? null,
        google_event_id: scopedGoogleId,
        google_calendar_id: calId,
        google_etag: item.etag ?? null,
        ics_uid: item.iCalUID ?? existing?.payload.ics_uid ?? null,
        color_tag: existing?.payload.color_tag ?? (isPrimary ? null : EXTRA_CALENDAR_COLOR_TAG),
        is_cancelled: false,
      };

      await db.applySyncMutations(
        userId,
        [
          {
            mutation_id: uuidv7(),
            entity_type: "calendar_event",
            entity_id: existing?.id ?? uuidv7(),
            op: "UPSERT",
            base_version: existing?.version ?? 0,
            payload: payload as unknown as Record<string, unknown>,
            created_at_ms: nowMs,
          },
        ],
        nowMs,
      );
      pulled += 1;
    }
  }

  for (const rec of existingRecords) {
    const recCalId = rec.payload.google_calendar_id ?? primaryCalendarId;
    const shouldPrune = syncedCalendars.has(recCalId) || !configuredCalendars.has(recCalId);
    if (
      shouldPrune &&
      rec.deleted_at_ms === null &&
      rec.payload.google_event_id &&
      !seenGoogleIds.has(rec.payload.google_event_id)
    ) {
      await db.applySyncMutations(
        userId,
        [
          {
            mutation_id: uuidv7(),
            entity_type: "calendar_event",
            entity_id: rec.id,
            op: "DELETE",
            base_version: rec.version,
            payload: rec.payload as unknown as Record<string, unknown>,
            created_at_ms: nowMs,
          },
        ],
        nowMs,
      );
      deleted += 1;
    }
  }

  // Push local events created offline without a google_event_id yet (to primary only)
  let pushed = 0;
  for (const rec of existingRecords) {
    if (rec.deleted_at_ms !== null || rec.payload.google_event_id) continue;
    const pushRes = await fetchFn(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(primaryCalendarId)}/events`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(toGoogleEventBody(rec.payload, timeZone)),
      },
    );
    if (!pushRes.ok) continue;
    const created = (await pushRes.json()) as GcalEventItem;
    await db.applySyncMutations(
      userId,
      [
        {
          mutation_id: uuidv7(),
          entity_type: "calendar_event",
          entity_id: rec.id,
          op: "UPSERT",
          base_version: rec.version,
          payload: {
            ...rec.payload,
            google_event_id: created.id,
            google_calendar_id: primaryCalendarId,
            google_etag: created.etag ?? null,
          } as unknown as Record<string, unknown>,
          created_at_ms: nowMs,
        },
      ],
      nowMs,
    );
    pushed += 1;
  }

  await db.updateGcalSyncState(userId, null, nowMs);

  return { pulled, deleted, pushed, nextSyncToken: null };
}

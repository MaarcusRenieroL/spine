import { uuidv7 } from "@spine/core";
import { type DualLayerEnvelope, decryptDualLayer, encryptDualLayer } from "@spine/crypto";
import type { ServerDbAdapter } from "@spine/db";
import type { CalendarEventPayload, CalendarRecurrenceRule } from "@spine/types";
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

function parseGoogleDateTime(part?: { date?: string; dateTime?: string }): {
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
    const date = dt.slice(0, 10);
    const timeMatch = dt.match(/T(\d{2}:\d{2})/);
    return { date, hhmm: timeMatch?.[1] ?? "09:00", isAllDay: false };
  }
  return null;
}

function parseGoogleRecurrence(recurrence?: string[]): CalendarRecurrenceRule {
  const rrule = recurrence?.find((r) => r.toUpperCase().startsWith("RRULE:"))?.toUpperCase() ?? "";
  if (rrule.includes("BYDAY=MO,TU,WE,TH,FR")) return "WEEKDAYS";
  if (rrule.includes("FREQ=DAILY")) return "DAILY";
  if (rrule.includes("FREQ=WEEKLY")) return "WEEKLY";
  if (rrule.includes("FREQ=MONTHLY")) return "MONTHLY";
  if (rrule.includes("FREQ=YEARLY")) return "YEARLY";
  return "NONE";
}

function toGoogleEventBody(p: CalendarEventPayload): Record<string, unknown> {
  const body: Record<string, unknown> = {
    summary: p.title,
    description: p.description_md ?? undefined,
    location: p.location ?? undefined,
  };
  if (p.is_all_day || !p.start_time_hhmm) {
    body.start = { date: p.start_date };
    body.end = { date: p.end_date };
  } else {
    body.start = { dateTime: `${p.start_date}T${p.start_time_hhmm}:00Z` };
    body.end = { dateTime: `${p.end_date}T${p.end_time_hhmm ?? p.start_time_hhmm}:00Z` };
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
  const calendarId = conn.calendar_id || "primary";

  async function pullPage(syncToken: string | null, pageToken?: string | null) {
    const url = new URL(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
    );
    url.searchParams.set("singleEvents", "false");
    url.searchParams.set("maxResults", "250");
    if (syncToken) {
      url.searchParams.set("syncToken", syncToken);
    }
    if (pageToken) {
      url.searchParams.set("pageToken", pageToken);
    }
    return fetchFn(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }

  let activeSyncToken = conn.sync_token;
  let pageToken: string | null = null;
  const allItems: GcalEventItem[] = [];
  let finalSyncToken: string | undefined;

  for (let page = 0; page < 20; page += 1) {
    let res = await pullPage(activeSyncToken, pageToken);
    if (res.status === 410 && activeSyncToken && page === 0) {
      activeSyncToken = null;
      res = await pullPage(null, null);
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Google Calendar pull failed (${res.status}): ${errText}`);
    }
    const pageData = (await res.json()) as {
      items?: GcalEventItem[];
      nextPageToken?: string;
      nextSyncToken?: string;
    };
    if (pageData.items) allItems.push(...pageData.items);
    if (pageData.nextSyncToken) finalSyncToken = pageData.nextSyncToken;
    if (!pageData.nextPageToken) break;
    pageToken = pageData.nextPageToken;
  }

  const data = { items: allItems, nextSyncToken: finalSyncToken };

  const existingRecords = await listAllCalendarRecords(db, userId);
  const byGoogleId = new Map(
    existingRecords
      .filter((r) => r.payload.google_event_id)
      .map((r) => [r.payload.google_event_id as string, r]),
  );

  const nowMs = Date.now();
  let pulled = 0;
  let deleted = 0;

  for (const item of data.items ?? []) {
    const existing = byGoogleId.get(item.id);
    if (item.status === "cancelled") {
      if (existing && existing.deleted_at_ms === null) {
        await db.applySyncMutations(
          userId,
          [
            {
              mutation_id: uuidv7(),
              entity_type: "calendar_event",
              entity_id: existing.id,
              op: "DELETE",
              base_version: existing.version,
              payload: existing.payload as unknown as Record<string, unknown>,
              created_at_ms: nowMs,
            },
          ],
          nowMs,
        );
        deleted += 1;
      }
      continue;
    }

    const startParsed = parseGoogleDateTime(item.start);
    if (!startParsed) continue;
    const endParsed = parseGoogleDateTime(item.end);
    const payload: CalendarEventPayload = {
      title: item.summary?.trim() || "(Untitled Event)",
      description_md: item.description ?? null,
      location: item.location ?? null,
      start_date: startParsed.date,
      end_date: endParsed && endParsed.date >= startParsed.date ? endParsed.date : startParsed.date,
      start_time_hhmm: startParsed.isAllDay ? null : startParsed.hhmm,
      end_time_hhmm: startParsed.isAllDay ? null : (endParsed?.hhmm ?? startParsed.hhmm),
      is_all_day: startParsed.isAllDay,
      kind: existing?.payload.kind ?? "EVENT",
      recurrence_rule: parseGoogleRecurrence(item.recurrence),
      reminder_mins_before: existing?.payload.reminder_mins_before ?? null,
      is_blocking_reminder: existing?.payload.is_blocking_reminder ?? false,
      linked_task_id: existing?.payload.linked_task_id ?? null,
      google_event_id: item.id,
      google_calendar_id: calendarId,
      google_etag: item.etag ?? null,
      ics_uid: item.iCalUID ?? existing?.payload.ics_uid ?? null,
      color_tag: existing?.payload.color_tag ?? null,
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

  // Push local events created offline without a google_event_id yet
  let pushed = 0;
  for (const rec of existingRecords) {
    if (rec.deleted_at_ms !== null || rec.payload.google_event_id) continue;
    const pushRes = await fetchFn(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(toGoogleEventBody(rec.payload)),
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
            google_calendar_id: calendarId,
            google_etag: created.etag ?? null,
          } as unknown as Record<string, unknown>,
          created_at_ms: nowMs,
        },
      ],
      nowMs,
    );
    pushed += 1;
  }

  const nextSyncToken = data.nextSyncToken ?? conn.sync_token ?? null;
  await db.updateGcalSyncState(userId, nextSyncToken, nowMs);

  return { pulled, deleted, pushed, nextSyncToken };
}

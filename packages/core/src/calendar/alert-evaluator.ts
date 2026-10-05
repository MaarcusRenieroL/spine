import type { SyncEntityType } from "@spine/types";
import { BlockingAlertService } from "../alerts/index.js";
import { getCurrentHhmm, toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { CalendarService } from "./calendar-service.js";

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function alertKey(entityType: SyncEntityType | null, entityId: string | null): string {
  return `${entityType ?? "none"}:${entityId ?? "none"}`;
}

export async function evaluateCalendarBlockingAlerts(
  db: LocalDatabase,
  options: { nowMs?: number } = {},
): Promise<{ createdAlertIds: string[] }> {
  const nowMs = options.nowMs ?? Date.now();
  const todayStr = toDateString(nowMs);
  const nowMins = toMinutes(getCurrentHhmm(nowMs));

  const alertService = new BlockingAlertService(db);
  const calendarService = new CalendarService(db);

  const existing = await alertService.listAlerts({ statuses: ["ACTIVE", "SNOOZED"] });
  const existingKeys = new Set(
    existing.map((a) => alertKey(a.required_entity_type, a.required_entity_id)),
  );

  const todayOccurrences = await calendarService.listOccurrences(todayStr, todayStr);
  const createdAlertIds: string[] = [];

  for (const occ of todayOccurrences) {
    const p = occ.payload;
    if (!p.is_blocking_reminder || p.is_all_day || !p.start_time_hhmm) continue;
    const reminderMins = p.reminder_mins_before ?? 15;
    const eventMins = toMinutes(p.start_time_hhmm);
    const triggerMins = eventMins - reminderMins;

    if (nowMins < triggerMins || nowMins > eventMins + 30) continue;

    const key = alertKey("calendar_event", occ.eventId);
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);

    const created = await alertService.createAlert({
      title: `Calendar Reminder: ${p.title}`,
      message: `Scheduled at ${p.start_time_hhmm}${p.location ? ` (${p.location})` : ""}.`,
      severity: "HARD_BLOCK",
      required_action_type: "acknowledge_event",
      required_entity_type: "calendar_event",
      required_entity_id: occ.eventId,
      nowMs,
    });
    createdAlertIds.push(created.id);
  }

  return { createdAlertIds };
}

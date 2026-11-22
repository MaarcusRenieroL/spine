import type { CalendarEventKind, CalendarEventPayload, CalendarRecurrenceRule } from "@spine/types";
import { addDays, getDayOfWeek, parseDateString, toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { DAY_ROUTINE_TEMPLATES } from "./templates.js";

export interface CreateCalendarEventInput {
  title: string;
  description_md?: string | null;
  location?: string | null;
  start_date: string;
  end_date?: string;
  start_time_hhmm?: string | null;
  end_time_hhmm?: string | null;
  is_all_day?: boolean;
  kind?: CalendarEventKind;
  recurrence_rule?: CalendarRecurrenceRule;
  reminder_mins_before?: number | null;
  is_blocking_reminder?: boolean;
  linked_task_id?: string | null;
  google_event_id?: string | null;
  google_calendar_id?: string | null;
  google_etag?: string | null;
  ics_uid?: string | null;
  color_tag?: string | null;
  is_cancelled?: boolean;
}

export type UpdateCalendarEventInput = Partial<CreateCalendarEventInput>;

export interface CalendarOccurrence {
  occurrenceId: string;
  eventId: string;
  occurrenceDate: string;
  record: LocalEntityRecord;
  payload: CalendarEventPayload;
}

export function getCalendarEventPayload(record: LocalEntityRecord): CalendarEventPayload {
  return record.payload as unknown as CalendarEventPayload;
}

function matchesRecurrenceOnDate(
  startDate: string,
  rule: CalendarRecurrenceRule,
  targetDate: string,
): boolean {
  if (targetDate < startDate) return false;
  if (targetDate === startDate) return true;
  if (rule === "NONE") return false;

  switch (rule) {
    case "DAILY":
      return true;
    case "WEEKDAYS": {
      const dow = getDayOfWeek(targetDate);
      return dow >= 1 && dow <= 5;
    }
    case "WEEKLY":
      return getDayOfWeek(targetDate) === getDayOfWeek(startDate);
    case "MONTHLY":
      return targetDate.slice(8, 10) === startDate.slice(8, 10);
    case "YEARLY":
      return targetDate.slice(5, 10) === startDate.slice(5, 10);
    default:
      return false;
  }
}

export function expandOccurrencesForRange(
  records: readonly LocalEntityRecord[],
  startDate: string,
  endDate: string,
): CalendarOccurrence[] {
  const occurrences: CalendarOccurrence[] = [];
  const dates: string[] = [];
  let cursor = startDate;
  for (let i = 0; i < 90 && cursor <= endDate; i++) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }

  for (const record of records) {
    const p = getCalendarEventPayload(record);
    if (p.is_cancelled) continue;

    if (p.recurrence_rule === "NONE") {
      // Multi-day or single-day non-recurring event
      for (const d of dates) {
        if (d >= p.start_date && d <= p.end_date) {
          occurrences.push({
            occurrenceId: `${record.id}:${d}`,
            eventId: record.id,
            occurrenceDate: d,
            record,
            payload: p,
          });
        }
      }
      continue;
    }

    for (const d of dates) {
      if (matchesRecurrenceOnDate(p.start_date, p.recurrence_rule, d)) {
        occurrences.push({
          occurrenceId: `${record.id}:${d}`,
          eventId: record.id,
          occurrenceDate: d,
          record,
          payload: p,
        });
      }
    }
  }

  return occurrences.sort((a, b) => {
    if (a.occurrenceDate !== b.occurrenceDate) {
      return a.occurrenceDate.localeCompare(b.occurrenceDate);
    }
    if (a.payload.is_all_day !== b.payload.is_all_day) {
      return a.payload.is_all_day ? -1 : 1;
    }
    return (a.payload.start_time_hhmm ?? "99:99").localeCompare(
      b.payload.start_time_hhmm ?? "99:99",
    );
  });
}

export class CalendarService {
  constructor(private db: LocalDatabase) {}

  async createEvent(
    input: CreateCalendarEventInput,
    options: { id?: string; nowMs?: number } = {},
  ): Promise<LocalEntityRecord> {
    const startDate = input.start_date;
    const endDate = input.end_date && input.end_date >= startDate ? input.end_date : startDate;
    const isAllDay = input.is_all_day ?? (!input.start_time_hhmm && !input.end_time_hhmm);

    const payload: CalendarEventPayload = {
      title: input.title.trim(),
      description_md: input.description_md ?? null,
      location: input.location ?? null,
      start_date: startDate,
      end_date: endDate,
      start_time_hhmm: isAllDay ? null : (input.start_time_hhmm ?? "09:00"),
      end_time_hhmm: isAllDay ? null : (input.end_time_hhmm ?? "10:00"),
      is_all_day: isAllDay,
      kind: input.kind ?? "EVENT",
      recurrence_rule: input.recurrence_rule ?? "NONE",
      reminder_mins_before: input.reminder_mins_before ?? null,
      is_blocking_reminder: input.is_blocking_reminder ?? false,
      linked_task_id: input.linked_task_id ?? null,
      google_event_id: input.google_event_id ?? null,
      google_calendar_id: input.google_calendar_id ?? null,
      google_etag: input.google_etag ?? null,
      ics_uid: input.ics_uid ?? null,
      color_tag: input.color_tag ?? null,
      is_cancelled: input.is_cancelled ?? false,
    };

    return this.db.upsertEntity("calendar_event", payload, options);
  }

  async updateEvent(
    id: string,
    patch: UpdateCalendarEventInput,
    options: { nowMs?: number } = {},
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("calendar_event", id);
    if (!existing) return null;
    const prev = getCalendarEventPayload(existing);
    const startDate = patch.start_date ?? prev.start_date;
    const rawEnd = patch.end_date ?? prev.end_date;
    const endDate = rawEnd >= startDate ? rawEnd : startDate;

    const merged: CalendarEventPayload = {
      ...prev,
      ...patch,
      title: patch.title !== undefined ? patch.title.trim() : prev.title,
      start_date: startDate,
      end_date: endDate,
    };
    return this.db.upsertEntity("calendar_event", merged, { id, nowMs: options.nowMs });
  }

  async deleteEvent(id: string): Promise<boolean> {
    return this.db.deleteEntity("calendar_event", id);
  }

  async listAllEvents(): Promise<LocalEntityRecord[]> {
    return this.db.listEntities("calendar_event");
  }

  async listOccurrences(startDate: string, endDate: string): Promise<CalendarOccurrence[]> {
    const all = await this.listAllEvents();
    return expandOccurrencesForRange(all, startDate, endDate);
  }

  async createTimeBlockForTask(params: {
    taskId: string;
    taskTitle: string;
    date: string;
    startTimeHhmm: string;
    endTimeHhmm: string;
    nowMs?: number;
  }): Promise<LocalEntityRecord> {
    return this.createEvent(
      {
        title: params.taskTitle,
        start_date: params.date,
        end_date: params.date,
        start_time_hhmm: params.startTimeHhmm,
        end_time_hhmm: params.endTimeHhmm,
        is_all_day: false,
        kind: "TIME_BLOCK",
        linked_task_id: params.taskId,
      },
      { nowMs: params.nowMs },
    );
  }

  async applyRoutineTemplate(
    templateId: string,
    date: string,
    options: { nowMs?: number } = {},
  ): Promise<LocalEntityRecord[]> {
    const tpl = DAY_ROUTINE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return [];
    const created: LocalEntityRecord[] = [];
    for (const block of tpl.blocks) {
      const rec = await this.createEvent(
        {
          title: block.title,
          description_md: block.description_md ?? null,
          start_date: date,
          end_date: date,
          start_time_hhmm: block.start_time_hhmm,
          end_time_hhmm: block.end_time_hhmm,
          is_all_day: false,
          kind: block.kind,
        },
        options,
      );
      created.push(rec);
    }
    return created;
  }
}

export function getMonthRange(dateStr: string): { startDate: string; endDate: string } {
  const dt = parseDateString(dateStr);
  const first = new Date(dt.getFullYear(), dt.getMonth(), 1);
  const last = new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
  return { startDate: toDateString(first), endDate: toDateString(last) };
}

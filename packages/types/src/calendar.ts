import { z } from "zod";

export const CalendarRecurrenceRuleSchema = z.enum([
  "NONE",
  "DAILY",
  "WEEKDAYS",
  "WEEKLY",
  "MONTHLY",
  "YEARLY",
]);
export type CalendarRecurrenceRule = z.infer<typeof CalendarRecurrenceRuleSchema>;

export const CalendarEventKindSchema = z.enum(["EVENT", "TIME_BLOCK", "REMINDER"]);
export type CalendarEventKind = z.infer<typeof CalendarEventKindSchema>;

export const CalendarEventPayloadSchema = z.object({
  title: z.string().min(1).max(200),
  description_md: z.string().max(10000).nullable().default(null),
  location: z.string().max(200).nullable().default(null),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start_time_hhmm: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .default(null),
  end_time_hhmm: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .default(null),
  is_all_day: z.boolean().default(false),
  kind: CalendarEventKindSchema.default("EVENT"),
  recurrence_rule: CalendarRecurrenceRuleSchema.default("NONE"),
  reminder_mins_before: z.number().int().min(0).max(10080).nullable().default(null),
  is_blocking_reminder: z.boolean().default(false),
  linked_task_id: z.string().nullable().default(null),
  google_event_id: z.string().nullable().default(null),
  google_calendar_id: z.string().nullable().default(null),
  google_etag: z.string().nullable().default(null),
  ics_uid: z.string().nullable().default(null),
  color_tag: z.string().max(32).nullable().default(null),
  is_cancelled: z.boolean().default(false),
});

export type CalendarEventPayload = z.infer<typeof CalendarEventPayloadSchema>;

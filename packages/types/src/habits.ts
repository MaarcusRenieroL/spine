import { z } from "zod";

export const HabitTypeSchema = z.enum(["BUILD", "QUIT"]);
export type HabitType = z.infer<typeof HabitTypeSchema>;

export const HabitFrequencyTypeSchema = z.enum(["DAILY", "X_PER_WEEK", "WEEKDAYS"]);
export type HabitFrequencyType = z.infer<typeof HabitFrequencyTypeSchema>;

export const HabitMeasurementTypeSchema = z.enum(["BINARY", "NUMERIC"]);
export type HabitMeasurementType = z.infer<typeof HabitMeasurementTypeSchema>;

export const HabitRoutineSlotSchema = z.enum(["MORNING", "AFTERNOON", "EVENING", "ANYTIME"]);
export type HabitRoutineSlot = z.infer<typeof HabitRoutineSlotSchema>;

export const HabitCheckinStatusSchema = z.enum(["COMPLETED", "PARTIAL", "SKIPPED", "RELAPSED"]);
export type HabitCheckinStatus = z.infer<typeof HabitCheckinStatusSchema>;

export const HabitCheckinSourceSchema = z.enum(["MANUAL", "AUTO"]);
export type HabitCheckinSource = z.infer<typeof HabitCheckinSourceSchema>;

const DATE_STR_SCHEMA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const HHMM_SCHEMA = z.string().regex(/^\d{2}:\d{2}$/);

export const HabitPayloadSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().max(1000).nullable().default(null),
  habit_type: HabitTypeSchema.default("BUILD"),
  frequency_type: HabitFrequencyTypeSchema.default("DAILY"),
  target_per_week: z.number().int().min(1).max(7).nullable().default(null),
  weekdays: z.array(z.number().int().min(0).max(6)).default([]),
  measurement_type: HabitMeasurementTypeSchema.default("BINARY"),
  target_value: z.number().int().positive().nullable().default(null),
  unit: z.string().max(32).nullable().default(null),
  routine_slot: HabitRoutineSlotSchema.default("ANYTIME"),
  grace_days_per_week: z.number().int().min(0).max(3).default(0),
  cutoff_time_hhmm: HHMM_SCHEMA.nullable().default(null),
  blocking_alert_enabled: z.boolean().default(false),
  icon: z.string().max(64).nullable().default(null),
  is_archived: z.boolean().default(false),
  sort_order: z.number().int().default(0),
});
export type HabitPayload = z.infer<typeof HabitPayloadSchema>;

export const HabitCheckinPayloadSchema = z.object({
  habit_id: z.string().min(1),
  checkin_date: DATE_STR_SCHEMA,
  status: HabitCheckinStatusSchema,
  value: z.number().int().min(0).nullable().default(null),
  note: z.string().max(1000).nullable().default(null),
  trigger_tag: z.string().max(120).nullable().default(null),
  source: HabitCheckinSourceSchema.default("MANUAL"),
});
export type HabitCheckinPayload = z.infer<typeof HabitCheckinPayloadSchema>;

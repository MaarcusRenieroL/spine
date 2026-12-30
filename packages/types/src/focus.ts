import { z } from "zod";

export const FocusModeSchema = z.enum(["POMODORO", "CUSTOM", "STOPWATCH"]);
export type FocusMode = z.infer<typeof FocusModeSchema>;

export const FocusSessionStatusSchema = z.enum(["RUNNING", "PAUSED", "COMPLETED", "CANCELLED"]);
export type FocusSessionStatus = z.infer<typeof FocusSessionStatusSchema>;

export const FocusSessionPayloadSchema = z.object({
  mode: FocusModeSchema.default("POMODORO"),
  label: z.string().min(1).max(160),
  planned_duration_sec: z.number().int().min(0).default(1500),
  actual_duration_sec: z.number().int().min(0).default(0),
  status: FocusSessionStatusSchema.default("RUNNING"),
  strict_lock: z.boolean().default(true),
  linked_habit_id: z.string().nullable().default(null),
  linked_task_id: z.string().nullable().default(null),
  linked_project_id: z.string().nullable().default(null),
  started_at_ms: z.number().int(),
  resumed_at_ms: z.number().int().nullable().default(null),
  ended_at_ms: z.number().int().nullable().default(null),
  notes: z.string().max(1000).nullable().default(null),
});
export type FocusSessionPayload = z.infer<typeof FocusSessionPayloadSchema>;

export const BlockerRuleTypeSchema = z.enum([
  "ALLOWLIST_CONFIG",
  "APP_LIMIT",
  "REELS_BLOCKER",
  "NSFW_FILTER",
]);
export type BlockerRuleType = z.infer<typeof BlockerRuleTypeSchema>;

export const AppBlockerRulePayloadSchema = z.object({
  rule_type: BlockerRuleTypeSchema,
  name: z.string().min(1).max(160),
  is_enabled: z.boolean().default(true),
  package_or_domain: z.string().max(200).nullable().default(null),
  daily_cap_mins: z.number().int().min(0).nullable().default(null),
  weekly_grace_mins: z.number().int().min(0).nullable().default(null),
  used_grace_mins: z.number().int().min(0).default(0),
  earn_to_unlock_enabled: z.boolean().default(false),
  earn_habit_ids: z.array(z.string()).default([]),
  reels_blocked_today: z.number().int().min(0).default(0),
  nsfw_keywords: z.array(z.string()).default([]),
  anti_tamper_lock_until_ms: z.number().int().nullable().default(null),
  allowed_apps: z.array(z.string()).default([]),
  full_phone_lockdown: z.boolean().default(false),
  lockdown_until_ms: z.number().int().nullable().default(null),
  lockdown_schedule_start_hhmm: z.string().nullable().default(null),
  lockdown_schedule_end_hhmm: z.string().nullable().default(null),
});
export type AppBlockerRulePayload = z.infer<typeof AppBlockerRulePayloadSchema>;

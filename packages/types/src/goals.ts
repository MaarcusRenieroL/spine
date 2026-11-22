import { z } from "zod";

export const GoalModeSchema = z.enum(["MILESTONE", "NUMERIC", "HABIT_LINKED"]);
export type GoalMode = z.infer<typeof GoalModeSchema>;

export const GoalStatusSchema = z.enum(["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"]);
export type GoalStatus = z.infer<typeof GoalStatusSchema>;

export const GoalAutoSourceSchema = z.enum([
  "NONE",
  "TASKS_PROJECT",
  "HABIT",
  "FINANCE_NET_WORTH",
  "FINANCE_ACCOUNT",
]);
export type GoalAutoSource = z.infer<typeof GoalAutoSourceSchema>;

export const GoalMilestoneSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(200),
  completed: z.boolean().default(false),
  completed_at_ms: z.number().int().nullable().default(null),
  target_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
});
export type GoalMilestone = z.infer<typeof GoalMilestoneSchema>;

export const GoalPayloadSchema = z.object({
  title: z.string().min(1).max(200),
  why_md: z.string().max(4000).nullable().default(null),
  anti_goals: z.array(z.string().max(200)).default([]),
  mode: GoalModeSchema.default("MILESTONE"),
  status: GoalStatusSchema.default("ACTIVE"),
  category: z.string().max(40).default("Personal"),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  milestones: z.array(GoalMilestoneSchema).default([]),
  current_value: z.number().default(0),
  target_value: z.number().positive().default(100),
  unit: z.string().max(24).default("%"),
  is_currency_paise: z.boolean().default(false),
  auto_source: GoalAutoSourceSchema.default("NONE"),
  linked_entity_id: z.string().nullable().default(null),
  check_in_notes_md: z.string().max(10000).nullable().default(null),
});
export type GoalPayload = z.infer<typeof GoalPayloadSchema>;

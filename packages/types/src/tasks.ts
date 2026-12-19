import { z } from "zod";
import { type RecurrenceRule, RecurrenceRuleSchema } from "./recurrence.js";

export const ProjectStatusSchema = z.enum(["ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"]);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const TaskStatusSchema = z.enum(["TODO", "IN_PROGRESS", "WAITING", "DONE", "CANCELLED"]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskPrioritySchema = z.enum(["P1", "P2", "P3", "P4"]);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskRecurrenceSchema = RecurrenceRuleSchema;
export type TaskRecurrence = RecurrenceRule;

const DATE_STR_SCHEMA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const HHMM_SCHEMA = z.string().regex(/^\d{2}:\d{2}$/);

export const ProjectPayloadSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().max(1000).nullable().default(null),
  status: ProjectStatusSchema.default("ACTIVE"),
  target_deadline: DATE_STR_SCHEMA.nullable().default(null),
  icon: z.string().max(64).nullable().default(null),
  is_template: z.boolean().default(false),
  sort_order: z.number().int().default(0),
});
export type ProjectPayload = z.infer<typeof ProjectPayloadSchema>;

export const TaskPayloadSchema = z.object({
  project_id: z.string().nullable().default(null),
  parent_task_id: z.string().nullable().default(null),
  title: z.string().min(1).max(200),
  description_md: z.string().max(4000).nullable().default(null),
  status: TaskStatusSchema.default("TODO"),
  priority: TaskPrioritySchema.default("P3"),
  due_date: DATE_STR_SCHEMA.nullable().default(null),
  due_time_hhmm: HHMM_SCHEMA.nullable().default(null),
  scheduled_date: DATE_STR_SCHEMA.nullable().default(null),
  estimated_mins: z.number().int().min(1).max(1440).nullable().default(null),
  tags: z.array(z.string()).default([]),
  recurrence_rule: TaskRecurrenceSchema.default("NONE"),
  is_blocking_task: z.boolean().default(false),
  blocked_by_task_ids: z.array(z.string()).default([]),
  completed_at_ms: z.number().int().nullable().default(null),
  sort_order: z.number().int().default(0),
});
export type TaskPayload = z.infer<typeof TaskPayloadSchema>;

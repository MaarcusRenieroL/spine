import { z } from "zod";
import { type SyncColumns, SyncEntityTypeSchema, UniversalInboxContentTypeSchema } from "./sync.js";

export const EntityLinkPayloadSchema = z.object({
  source_type: SyncEntityTypeSchema,
  source_id: z.string().min(1),
  target_type: SyncEntityTypeSchema,
  target_id: z.string().min(1),
  relation_label: z.string().nullable().default(null),
});

export type EntityLinkPayload = z.infer<typeof EntityLinkPayloadSchema>;
export type EntityLinkRecord = SyncColumns & EntityLinkPayload;

export const AutomationTriggerEventSchema = z.enum([
  "inbox.item_captured",
  "inbox.item_triaged",
  "task.completed",
  "ledger.tx_created",
  "budget.threshold_reached",
  "habit.cutoff_missed",
  "vault.item_expiring",
  "job.stage_changed",
  "email.reply_overdue",
]);

export type AutomationTriggerEvent = z.infer<typeof AutomationTriggerEventSchema>;

export const AutomationConditionOpSchema = z.enum([
  "eq",
  "neq",
  "contains",
  "gt",
  "gte",
  "lt",
  "lte",
  "exists",
]);

export type AutomationConditionOp = z.infer<typeof AutomationConditionOpSchema>;

export const AutomationConditionClauseSchema = z.object({
  field: z.string().min(1),
  op: AutomationConditionOpSchema,
  value: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
});

export type AutomationConditionClause = z.infer<typeof AutomationConditionClauseSchema>;

export const AutomationConditionGroupSchema = z.object({
  mode: z.enum(["all", "any"]).default("all"),
  clauses: z.array(AutomationConditionClauseSchema).default([]),
});

export type AutomationConditionGroup = z.infer<typeof AutomationConditionGroupSchema>;

export const AutomationActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("capture_inbox"),
    raw_text: z.string().min(1),
    content_type: UniversalInboxContentTypeSchema.optional(),
  }),
  z.object({
    type: z.literal("create_link"),
    target_type: SyncEntityTypeSchema,
    target_id: z.string().min(1),
    relation_label: z.string().nullable().optional(),
  }),
  z.object({
    type: z.literal("log_event"),
    message: z.string().min(1),
  }),
]);

export type AutomationAction = z.infer<typeof AutomationActionSchema>;

export const AutomationRulePayloadSchema = z.object({
  name: z.string().min(1),
  is_enabled: z.boolean().default(true),
  trigger_event: AutomationTriggerEventSchema,
  condition_json: z.string().default('{"mode":"all","clauses":[]}'),
  action_json: z.string().min(2),
});

export type AutomationRulePayload = z.infer<typeof AutomationRulePayloadSchema>;
export type AutomationRuleRecord = SyncColumns & AutomationRulePayload;

export const AutomationRunStatusSchema = z.enum(["SUCCESS", "SKIPPED", "FAILED"]);
export type AutomationRunStatus = z.infer<typeof AutomationRunStatusSchema>;

export interface AutomationRunRecord {
  id: string;
  rule_id: string;
  trigger_event: AutomationTriggerEvent;
  status: AutomationRunStatus;
  executed_at_ms: number;
  error_text: string | null;
}

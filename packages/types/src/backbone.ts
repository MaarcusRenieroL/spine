import { z } from "zod";
import { SyncEntityTypeSchema } from "./entity-types.js";
import { type SyncColumns, UniversalInboxContentTypeSchema } from "./sync.js";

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

export const BlockingAlertSeveritySchema = z.enum(["SOFT_NUDGE", "HARD_BLOCK"]);
export type BlockingAlertSeverity = z.infer<typeof BlockingAlertSeveritySchema>;

export const BlockingAlertStatusSchema = z.enum(["ACTIVE", "SNOOZED", "COMPLETED", "OVERRIDDEN"]);
export type BlockingAlertStatus = z.infer<typeof BlockingAlertStatusSchema>;

export const BlockingAlertPayloadSchema = z.object({
  title: z.string().min(1),
  message: z.string().min(1),
  severity: BlockingAlertSeveritySchema.default("HARD_BLOCK"),
  required_action_type: z.string().min(1),
  required_entity_type: SyncEntityTypeSchema.nullable().default(null),
  required_entity_id: z.string().nullable().default(null),
  snooze_count: z.number().int().min(0).default(0),
  max_snoozes: z.number().int().min(0).default(2),
  status: BlockingAlertStatusSchema.default("ACTIVE"),
  triggered_at_ms: z.number().int().positive(),
  snoozed_until_ms: z.number().int().nullable().default(null),
  resolved_at_ms: z.number().int().nullable().default(null),
  override_reason: z.string().nullable().default(null),
});

export type BlockingAlertPayload = z.infer<typeof BlockingAlertPayloadSchema>;
export type BlockingAlertRecord = SyncColumns & BlockingAlertPayload;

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
  z.object({
    type: z.literal("fire_blocking_alert"),
    title: z.string().min(1),
    message: z.string().min(1),
    severity: BlockingAlertSeveritySchema.default("HARD_BLOCK"),
    required_action_type: z.string().min(1),
    max_snoozes: z.number().int().min(0).default(2),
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

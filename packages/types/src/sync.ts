import { z } from "zod";

export const SyncEntityTypeSchema = z.enum([
  "universal_inbox_item",
  "entity_link",
  "automation_rule",
  "blocking_alert",
  "vault_item",
  "vault_item_history",
  "ledger_account",
  "ledger_entry",
  "ledger_rule",
  "budget",
  "credit_card",
  "loan_emi",
  "subscription",
  "project",
  "task",
  "calendar_event",
  "goal",
  "habit",
  "habit_checkin",
  "reset_arc",
  "focus_session",
  "app_blocker_rule",
  "folder",
  "note",
  "note_link",
  "note_version",
  "exercise",
  "workout",
  "workout_set",
  "food",
  "saved_meal",
  "nutrition_log",
  "hydration_log",
  "sleep_log",
  "body_metric",
  "supplement_med",
  "job_app",
  "email_reminder",
  "contact",
  "contact_interaction",
  "review_snapshot",
]);

export type SyncEntityType = z.infer<typeof SyncEntityTypeSchema>;

export interface SyncColumns {
  id: string;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export const SyncOpSchema = z.enum(["UPSERT", "DELETE"]);
export type SyncOp = z.infer<typeof SyncOpSchema>;

export const UniversalInboxContentTypeSchema = z.enum(["TEXT", "LINK", "PHOTO", "VOICE"]);
export type UniversalInboxContentType = z.infer<typeof UniversalInboxContentTypeSchema>;

export const UniversalInboxStatusSchema = z.enum(["PENDING", "TRIAGED", "ARCHIVED"]);
export type UniversalInboxStatus = z.infer<typeof UniversalInboxStatusSchema>;

export const UniversalInboxPayloadSchema = z.object({
  content_type: UniversalInboxContentTypeSchema,
  raw_text: z.string().nullable().default(null),
  url: z.string().nullable().default(null),
  media_ref: z.string().nullable().default(null),
  triaged_to_type: z.string().nullable().default(null),
  triaged_to_id: z.string().nullable().default(null),
  status: UniversalInboxStatusSchema.default("PENDING"),
});

export type UniversalInboxPayload = z.infer<typeof UniversalInboxPayloadSchema>;
export type UniversalInboxItemRecord = SyncColumns & UniversalInboxPayload;

export const SyncMutationInputSchema = z.object({
  mutation_id: z.string().min(1),
  entity_type: SyncEntityTypeSchema,
  entity_id: z.string().min(1),
  op: SyncOpSchema,
  payload: z.record(z.unknown()).default({}),
  /**
   * Snapshot of the entity as the client last saw it at `base_version`.
   * Enables a three-way field merge instead of blindly taking one side.
   * Null/absent for creates and older clients.
   */
  base_payload: z.record(z.unknown()).nullable().optional(),
  base_version: z.number().int().min(0),
  created_at_ms: z.number().int().positive(),
});

export type SyncMutationInput = z.infer<typeof SyncMutationInputSchema>;

export const SyncPushRequestSchema = z.object({
  device_id: z.string().min(1).optional(),
  mutations: z.array(SyncMutationInputSchema).max(200),
});

export type SyncPushRequest = z.infer<typeof SyncPushRequestSchema>;

export const SyncRecordSchema = z.object({
  entity_type: SyncEntityTypeSchema,
  entity_id: z.string(),
  version: z.number().int().min(1),
  server_seq: z.number().int().min(1),
  created_at_ms: z.number().int(),
  updated_at_ms: z.number().int(),
  deleted_at_ms: z.number().int().nullable(),
  payload: z.record(z.unknown()),
});

export type SyncRecord = z.infer<typeof SyncRecordSchema>;

export const SyncPushMutationStatusSchema = z.enum([
  "APPLIED",
  "DUPLICATE",
  "CONFLICT",
  "REJECTED",
]);
export type SyncPushMutationStatus = z.infer<typeof SyncPushMutationStatusSchema>;

export const SyncFieldConflictSchema = z.object({
  field: z.string().min(1),
  local_value: z.unknown(),
  server_value: z.unknown(),
});
export type SyncFieldConflict = z.infer<typeof SyncFieldConflictSchema>;

export const SyncPushMutationResultSchema = z.object({
  mutation_id: z.string(),
  entity_type: SyncEntityTypeSchema,
  entity_id: z.string(),
  status: SyncPushMutationStatusSchema,
  server_version: z.number().int().min(1).optional(),
  server_seq: z.number().int().min(1).optional(),
  server_record: SyncRecordSchema.optional(),
  /** Present when a three-way merge resolved non-conflicting fields. */
  field_conflicts: z.array(SyncFieldConflictSchema).optional(),
  error: z.string().optional(),
});

export type SyncPushMutationResult = z.infer<typeof SyncPushMutationResultSchema>;

export const SyncPushResponseSchema = z.object({
  results: z.array(SyncPushMutationResultSchema),
  latest_seq: z.number().int().min(0),
});

export type SyncPushResponse = z.infer<typeof SyncPushResponseSchema>;

export const SyncPullQuerySchema = z.object({
  after_seq: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export type SyncPullQuery = z.infer<typeof SyncPullQuerySchema>;

export const SyncPullResponseSchema = z.object({
  records: z.array(SyncRecordSchema),
  next_seq: z.number().int().min(0),
  has_more: z.boolean(),
});

export type SyncPullResponse = z.infer<typeof SyncPullResponseSchema>;

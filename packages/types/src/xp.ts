import { z } from "zod";

export const XpSourceTypeSchema = z.enum([
  "HABIT",
  "TASK",
  "FOCUS",
  "HYDRATION",
  "WORKOUT",
  "JOURNAL",
  "UNLOCK_SPEND",
  "BONUS",
]);
export type XpSourceType = z.infer<typeof XpSourceTypeSchema>;

export const XpEventPayloadSchema = z.object({
  source_type: XpSourceTypeSchema,
  source_id: z.string().nullable().default(null),
  delta_xp: z.number().int(),
  label: z.string().min(1).max(160),
  date_str: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  created_at_ms: z.number().int(),
});
export type XpEventPayload = z.infer<typeof XpEventPayloadSchema>;

export const UnlockPassStatusSchema = z.enum(["ACTIVE", "EXPIRED", "REVOKED"]);
export type UnlockPassStatus = z.infer<typeof UnlockPassStatusSchema>;

export const AppUnlockPassPayloadSchema = z.object({
  package_name: z.string().min(1).max(200),
  app_label: z.string().min(1).max(120),
  xp_cost: z.number().int().min(0),
  duration_mins: z.number().int().min(1),
  started_at_ms: z.number().int(),
  expires_at_ms: z.number().int(),
  status: UnlockPassStatusSchema.default("ACTIVE"),
});
export type AppUnlockPassPayload = z.infer<typeof AppUnlockPassPayloadSchema>;

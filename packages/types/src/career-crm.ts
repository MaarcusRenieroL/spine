import { z } from "zod";

export const JobStageSchema = z.enum([
  "WISHLIST",
  "APPLIED",
  "OA",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "GHOSTED",
]);
export type JobStage = z.infer<typeof JobStageSchema>;

export const JobInterviewRoundSchema = z.object({
  id: z.string().min(1),
  round_name: z.string().min(1).max(100),
  round_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(2000).default(""),
  outcome: z.enum(["PENDING", "PASSED", "FAILED"]).default("PENDING"),
});
export type JobInterviewRound = z.infer<typeof JobInterviewRoundSchema>;

export const JobAppPayloadSchema = z.object({
  company: z.string().min(1).max(120),
  role: z.string().min(1).max(140),
  stage: JobStageSchema.default("WISHLIST"),
  ctc_lpa: z.string().max(40).default(""),
  url: z.string().max(2000).default(""),
  source: z.string().max(60).default("Direct"),
  jd_snapshot_md: z.string().max(50_000).default(""),
  vault_resume_id: z.string().nullable().default(null),
  recruiter_name: z.string().max(120).default(""),
  applied_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  interview_rounds: z.array(JobInterviewRoundSchema).default([]),
  notes: z.string().max(5000).default(""),
});
export type JobAppPayload = z.infer<typeof JobAppPayloadSchema>;

export const EmailReminderStatusSchema = z.enum(["WAITING", "REPLIED", "CLOSED"]);
export type EmailReminderStatus = z.infer<typeof EmailReminderStatusSchema>;

export const EmailReminderPayloadSchema = z.object({
  recipient_name: z.string().min(1).max(120),
  recipient_email: z.string().max(200).default(""),
  subject: z.string().min(1).max(200),
  sent_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  follow_up_days: z.number().int().min(1).max(180).default(5),
  status: EmailReminderStatusSchema.default("WAITING"),
  notes: z.string().max(2000).default(""),
  template_name: z.string().max(80).default(""),
});
export type EmailReminderPayload = z.infer<typeof EmailReminderPayloadSchema>;

export const ContactPayloadSchema = z.object({
  name: z.string().min(1).max(120),
  company: z.string().max(120).default(""),
  role: z.string().max(120).default(""),
  email: z.string().max(200).default(""),
  phone: z.string().max(40).default(""),
  birthday_mmdd: z
    .string()
    .regex(/^\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  keep_in_touch_days: z.number().int().min(1).max(365).nullable().default(30),
  last_contacted_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  tags: z.array(z.string().max(40)).default([]),
  notes: z.string().max(4000).default(""),
});
export type ContactPayload = z.infer<typeof ContactPayloadSchema>;

export const ContactInteractionChannelSchema = z.enum([
  "CALL",
  "EMAIL",
  "MEETING",
  "MESSAGE",
  "OTHER",
]);
export type ContactInteractionChannel = z.infer<typeof ContactInteractionChannelSchema>;

export const ContactInteractionPayloadSchema = z.object({
  contact_id: z.string().min(1),
  interaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  channel: ContactInteractionChannelSchema.default("MESSAGE"),
  summary: z.string().min(1).max(2000),
});
export type ContactInteractionPayload = z.infer<typeof ContactInteractionPayloadSchema>;

export const ReviewPeriodSchema = z.enum(["WEEKLY", "MONTHLY", "YEARLY"]);
export type ReviewPeriod = z.infer<typeof ReviewPeriodSchema>;

export const ReviewSnapshotPayloadSchema = z.object({
  period: ReviewPeriodSchema,
  period_label: z.string().min(1).max(80),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tasks_completed: z.number().int().nonnegative().default(0),
  habits_checkins: z.number().int().nonnegative().default(0),
  focus_mins: z.number().int().nonnegative().default(0),
  workouts_count: z.number().int().nonnegative().default(0),
  journal_entries: z.number().int().nonnegative().default(0),
  jobs_applied: z.number().int().nonnegative().default(0),
  summary_md: z.string().max(50_000).default(""),
  saved_to_journal: z.boolean().default(false),
});
export type ReviewSnapshotPayload = z.infer<typeof ReviewSnapshotPayloadSchema>;

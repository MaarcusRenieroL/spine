import { z } from "zod";
import { normalizeServerUrl } from "../lib/normalize-server-url";

export const displayNameSchema = z.object({
  displayName: z.string().trim().min(1, "Display name is required").max(80, "Max 80 characters"),
});
export type DisplayNameValues = z.infer<typeof displayNameSchema>;

export const passwordConfirmSchema = z.object({
  password: z.string().min(1, "Current password is required"),
});
export type PasswordConfirmValues = z.infer<typeof passwordConfirmSchema>;

export const serverUrlSchema = z.object({
  serverUrl: z
    .string()
    .trim()
    .refine(
      (v) => {
        if (!v) return true;
        try {
          const normalized = normalizeServerUrl(v);
          const parsed = new URL(normalized);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "Enter a valid server IP or http(s):// URL" },
    ),
});
export type ServerUrlValues = z.infer<typeof serverUrlSchema>;

export const emergencyKitSchema = z.object({
  rawWords: z
    .string()
    .trim()
    .refine(
      (v) => {
        if (!v) return true;
        const words = v.split(/\s+/).filter(Boolean);
        return words.length === 24 && words.every((w) => /^[a-z]+$/.test(w));
      },
      { message: "Leave blank or enter all 24 lowercase recovery words separated by spaces" },
    ),
});
export type EmergencyKitValues = z.infer<typeof emergencyKitSchema>;

export const vaultImportSchema = z.object({
  importText: z.string().trim().min(1, "Paste CSV or JSON export data to import"),
});
export type VaultImportValues = z.infer<typeof vaultImportSchema>;

export const icsImportSchema = z.object({
  icsText: z
    .string()
    .trim()
    .min(1, "Paste .ics calendar text")
    .refine((v) => v.includes("BEGIN:VEVENT") || v.includes("BEGIN:VCALENDAR"), {
      message: "Must be valid iCalendar (.ics) text containing BEGIN:VEVENT",
    }),
});
export type IcsImportValues = z.infer<typeof icsImportSchema>;

export const timeBlockSchema = z
  .object({
    selectedTaskId: z.string().min(1, "Select a task to schedule"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date"),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, "Pick a valid start time"),
    endTime: z.string().regex(/^\d{2}:\d{2}$/, "Pick a valid end time"),
  })
  .refine((v) => v.endTime > v.startTime, {
    path: ["endTime"],
    message: "End time must be after start time",
  });
export type TimeBlockValues = z.infer<typeof timeBlockSchema>;

export const automationRuleSchema = z.object({
  name: z.string().trim().min(1, "Rule name is required").max(120, "Max 120 characters"),
  triggerEvent: z.string().min(1, "Select a trigger"),
  conditionOp: z.enum(["contains", "eq", "neq", "exists", "gt", "lt"]),
  containsText: z.string(),
  actionType: z.enum(["capture_inbox", "fire_blocking_alert", "log_event"]),
  actionMessage: z.string().trim().min(1, "Action message is required").max(500),
});
export type AutomationRuleValues = z.infer<typeof automationRuleSchema>;

export const quickAddTaskSchema = z.object({
  quickText: z.string().trim().min(1, "Enter a task (e.g. 'Pay rent tomorrow p1')"),
});
export type QuickAddTaskValues = z.infer<typeof quickAddTaskSchema>;

export const addSubtaskSchema = z.object({
  subtaskTitle: z.string().trim().min(1, "Subtask title is required").max(200),
});
export type AddSubtaskValues = z.infer<typeof addSubtaskSchema>;

export const habitCheckinNoteSchema = z.object({
  note: z.string().trim().min(1, "Enter a note").max(500),
});
export type HabitCheckinNoteValues = z.infer<typeof habitCheckinNoteSchema>;

export const habitSkipSchema = z.object({
  skipNote: z.string().trim().max(500),
});
export type HabitSkipValues = z.infer<typeof habitSkipSchema>;

export const habitRelapseSchema = z.object({
  triggerTag: z.string().trim().max(80),
  relapseNote: z.string().trim().max(500),
});
export type HabitRelapseValues = z.infer<typeof habitRelapseSchema>;

export const addMilestoneSchema = z.object({
  title: z.string().trim().min(1, "Milestone title is required").max(160),
});
export type AddMilestoneValues = z.infer<typeof addMilestoneSchema>;

export const numericProgressSchema = z.object({
  progressInput: z
    .string()
    .trim()
    .min(1, "Enter a numeric value")
    .refine((v) => Number.isFinite(Number(v)) && Number(v) >= 0, {
      message: "Enter a non-negative number",
    }),
});
export type NumericProgressValues = z.infer<typeof numericProgressSchema>;

export const focusSessionStartSchema = z.object({
  sessionLabel: z.string().trim().min(1, "Session label is required").max(160),
  strictLock: z.boolean(),
});
export type FocusSessionStartValues = z.infer<typeof focusSessionStartSchema>;

export const blockerKeywordSchema = z.object({
  keyword: z.string().trim().min(2, "Keyword must be at least 2 characters").max(60),
});
export type BlockerKeywordValues = z.infer<typeof blockerKeywordSchema>;

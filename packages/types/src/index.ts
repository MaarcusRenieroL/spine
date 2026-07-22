import { z } from "zod";

export const SPINE_VERSION = "0.1.0";

export const SPINE_MODULES = [
  "auth",
  "inbox",
  "links",
  "automations",
  "alerts",
  "vault",
  "ledger",
  "tasks",
  "calendar",
  "goals",
  "habits",
  "focus",
  "knowledge",
  "health",
  "career",
  "comms",
  "contacts",
  "reviews",
] as const;

export type SpineModule = (typeof SPINE_MODULES)[number];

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

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
  code?: string;
}

export * from "./auth.js";
export * from "./sync.js";

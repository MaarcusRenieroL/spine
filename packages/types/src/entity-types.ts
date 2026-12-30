import { z } from "zod";

/**
 * Canonical list of syncable entity types.
 *
 * Adding a domain entity is a two-line change:
 *   1. add its name here, and
 *   2. add its `EntitySpec` in `entity-specs.ts`.
 *
 * The enum, both sync registries, and the SQLite/Postgres table DDL are all
 * derived from that spec, so there is no drift between layers.
 */
export const SYNC_ENTITY_TYPES = [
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
  "finance_iou",
  "project",
  "task",
  "calendar_event",
  "goal",
  "habit",
  "habit_checkin",
  "focus_session",
  "app_blocker_rule",
  "folder",
  "note",
  "note_link",
  "note_version",
  "bookmark",
  "journal_entry",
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
  "xp_event",
  "app_unlock_pass",
] as const;

export const SyncEntityTypeSchema = z.enum(SYNC_ENTITY_TYPES);
export type SyncEntityType = (typeof SYNC_ENTITY_TYPES)[number];

import type { z } from "zod";
import {
  AutomationRulePayloadSchema,
  BlockingAlertPayloadSchema,
  EntityLinkPayloadSchema,
} from "./backbone.js";
import { CalendarEventPayloadSchema } from "./calendar.js";
import {
  ContactInteractionPayloadSchema,
  ContactPayloadSchema,
  EmailReminderPayloadSchema,
  JobAppPayloadSchema,
  ReviewSnapshotPayloadSchema,
} from "./career-crm.js";
import type { SyncEntityType } from "./entity-types.js";
import {
  BudgetPayloadSchema,
  CreditCardPayloadSchema,
  FinanceIouPayloadSchema,
  LedgerAccountPayloadSchema,
  LedgerEntryPayloadSchema,
  LedgerRulePayloadSchema,
  LoanEmiPayloadSchema,
  SubscriptionPayloadSchema,
} from "./finance.js";
import { AppBlockerRulePayloadSchema, FocusSessionPayloadSchema } from "./focus.js";
import { GoalPayloadSchema } from "./goals.js";
import { HabitCheckinPayloadSchema, HabitPayloadSchema } from "./habits.js";
import {
  BodyMetricPayloadSchema,
  ExercisePayloadSchema,
  FoodPayloadSchema,
  HydrationLogPayloadSchema,
  NutritionLogPayloadSchema,
  SavedMealPayloadSchema,
  SleepLogPayloadSchema,
  SupplementMedPayloadSchema,
  WorkoutPayloadSchema,
  WorkoutSetPayloadSchema,
} from "./health.js";
import {
  BookmarkPayloadSchema,
  FolderPayloadSchema,
  JournalEntryPayloadSchema,
  NotePayloadSchema,
  NoteVersionPayloadSchema,
} from "./knowledge.js";
import { UniversalInboxPayloadSchema } from "./sync.js";
import { ProjectPayloadSchema, TaskPayloadSchema } from "./tasks.js";
import { VaultItemHistoryPayloadSchema, VaultItemPayloadSchema } from "./vault.js";
import { AppUnlockPassPayloadSchema, XpEventPayloadSchema } from "./xp.js";

export type EntityColumnType = "text" | "integer" | "boolean" | "timestamp" | "json";

export interface EntityColumnSpec {
  name: string;
  type: EntityColumnType;
  notNull?: boolean;
  /** SQL default expression, e.g. `'PENDING'` or `1`. */
  defaultSql?: string;
}

export interface EntitySearchSpec {
  title: readonly string[];
  body: readonly string[];
}

/**
 * One declaration per syncable entity. Everything else — the payload
 * validation used by the local and server registries, the sync column list,
 * the search projection, and the generated SQLite/Postgres table DDL — is
 * derived from this object.
 */
export interface EntitySpec {
  type: SyncEntityType;
  tableName: string;
  schema: z.ZodTypeAny;
  columns: readonly EntityColumnSpec[];
  search?: EntitySearchSpec;
}

const ENTITY_SPECS: readonly EntitySpec[] = [
  {
    type: "universal_inbox_item",
    tableName: "universal_inbox_items",
    schema: UniversalInboxPayloadSchema,
    columns: [
      { name: "content_type", type: "text", notNull: true },
      { name: "raw_text", type: "text" },
      { name: "url", type: "text" },
      { name: "media_ref", type: "text" },
      { name: "triaged_to_type", type: "text" },
      { name: "triaged_to_id", type: "text" },
      { name: "status", type: "text", notNull: true, defaultSql: "'PENDING'" },
    ],
    search: { title: ["url"], body: ["raw_text"] },
  },
  {
    type: "entity_link",
    tableName: "entity_links",
    schema: EntityLinkPayloadSchema,
    columns: [
      { name: "source_type", type: "text", notNull: true },
      { name: "source_id", type: "text", notNull: true },
      { name: "target_type", type: "text", notNull: true },
      { name: "target_id", type: "text", notNull: true },
      { name: "relation_label", type: "text" },
    ],
    search: { title: ["relation_label"], body: ["source_type", "target_type"] },
  },
  {
    type: "automation_rule",
    tableName: "automation_rules",
    schema: AutomationRulePayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "is_enabled", type: "boolean", notNull: true, defaultSql: "1" },
      { name: "trigger_event", type: "text", notNull: true },
      { name: "condition_json", type: "text", notNull: true },
      { name: "action_json", type: "text", notNull: true },
    ],
    search: { title: ["name"], body: ["trigger_event"] },
  },
  {
    type: "blocking_alert",
    tableName: "blocking_alerts",
    schema: BlockingAlertPayloadSchema,
    columns: [
      { name: "title", type: "text", notNull: true },
      { name: "message", type: "text", notNull: true },
      { name: "severity", type: "text", notNull: true },
      { name: "required_action_type", type: "text", notNull: true },
      { name: "required_entity_type", type: "text" },
      { name: "required_entity_id", type: "text" },
      { name: "snooze_count", type: "integer", notNull: true, defaultSql: "0" },
      { name: "max_snoozes", type: "integer", notNull: true, defaultSql: "2" },
      { name: "status", type: "text", notNull: true, defaultSql: "'ACTIVE'" },
      { name: "triggered_at_ms", type: "timestamp", notNull: true },
      { name: "snoozed_until_ms", type: "timestamp" },
      { name: "resolved_at_ms", type: "timestamp" },
      { name: "override_reason", type: "text" },
    ],
    search: { title: ["title"], body: ["message"] },
  },
  {
    type: "vault_item",
    tableName: "vault_items",
    schema: VaultItemPayloadSchema,
    columns: [
      { name: "item_type", type: "text", notNull: true },
      { name: "is_favorite", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "travel_hidden", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "expires_at_ms", type: "timestamp" },
      { name: "rotation_due_at_ms", type: "timestamp" },
      { name: "encrypted_blob_json", type: "text", notNull: true },
    ],
  },
  {
    type: "vault_item_history",
    tableName: "vault_item_history",
    schema: VaultItemHistoryPayloadSchema,
    columns: [
      { name: "vault_item_id", type: "text", notNull: true },
      { name: "changed_at_ms", type: "timestamp", notNull: true },
      { name: "encrypted_blob_json", type: "text", notNull: true },
    ],
  },
  {
    type: "ledger_account",
    tableName: "ledger_accounts",
    schema: LedgerAccountPayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "type", type: "text", notNull: true },
      { name: "sub_type", type: "text", notNull: true },
      { name: "currency", type: "text", notNull: true, defaultSql: "'INR'" },
      { name: "balance_paise", type: "integer", notNull: true, defaultSql: "0" },
      { name: "credit_limit_paise", type: "integer" },
      { name: "principal_paise", type: "integer" },
      { name: "remaining_tenure_months", type: "integer" },
      { name: "emi_amount_paise", type: "integer" },
      { name: "institution", type: "text" },
      { name: "account_number_last4", type: "text" },
      { name: "upi_id", type: "text" },
      { name: "color", type: "text" },
      { name: "icon", type: "text" },
      { name: "sort_order", type: "integer", notNull: true, defaultSql: "0" },
      { name: "is_hidden", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "is_closed", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "monthly_budget_paise", type: "integer" },
    ],
    search: { title: ["name", "institution"], body: ["upi_id", "account_number_last4"] },
  },
  {
    type: "ledger_entry",
    tableName: "ledger_entries",
    schema: LedgerEntryPayloadSchema,
    columns: [
      { name: "entry_group_id", type: "text", notNull: true },
      { name: "leg_number", type: "integer", notNull: true },
      { name: "total_legs", type: "integer", notNull: true, defaultSql: "2" },
      { name: "entry_type", type: "text", notNull: true },
      { name: "status", type: "text", notNull: true, defaultSql: "'POSTED'" },
      { name: "account_id", type: "text", notNull: true },
      { name: "amount_paise", type: "integer", notNull: true },
      { name: "counterparty_account_id", type: "text" },
      { name: "note", type: "text" },
      { name: "merchant", type: "text" },
      { name: "category", type: "text" },
      { name: "tags", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "occurred_at_ms", type: "timestamp", notNull: true },
      { name: "posted_at_ms", type: "timestamp" },
      { name: "is_reconciled", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "reconciled_at_ms", type: "timestamp" },
      { name: "source", type: "text", notNull: true, defaultSql: "'MANUAL'" },
      { name: "source_ref", type: "text" },
      { name: "deduplication_hash", type: "text" },
      { name: "credit_card_id", type: "text" },
      { name: "loan_emi_id", type: "text" },
      { name: "subscription_id", type: "text" },
    ],
    search: { title: ["merchant", "note"], body: ["category"] },
  },
  {
    type: "ledger_rule",
    tableName: "ledger_rules",
    schema: LedgerRulePayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "is_enabled", type: "boolean", notNull: true, defaultSql: "1" },
      { name: "priority", type: "integer", notNull: true, defaultSql: "50" },
      { name: "match_merchant_contains", type: "text" },
      { name: "match_merchant_regex", type: "text" },
      { name: "match_note_contains", type: "text" },
      { name: "match_amount_min_paise", type: "integer" },
      { name: "match_amount_max_paise", type: "integer" },
      { name: "match_account_id", type: "text" },
      { name: "match_source", type: "text" },
      { name: "set_category", type: "text" },
      { name: "set_tags", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "set_account_id", type: "text" },
      { name: "set_counterparty_account_id", type: "text" },
    ],
    search: { title: ["name"], body: ["match_merchant_contains", "set_category"] },
  },
  {
    type: "budget",
    tableName: "budgets",
    schema: BudgetPayloadSchema,
    columns: [
      { name: "category", type: "text", notNull: true },
      { name: "period", type: "text", notNull: true, defaultSql: "'MONTHLY'" },
      { name: "period_start_ms", type: "timestamp", notNull: true },
      { name: "amount_paise", type: "integer", notNull: true },
      { name: "rollover_enabled", type: "boolean", notNull: true, defaultSql: "1" },
      { name: "alert_threshold_pct", type: "integer", notNull: true, defaultSql: "80" },
      { name: "trigger_blocking_alert", type: "boolean", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["category"], body: [] },
  },
  {
    type: "credit_card",
    tableName: "credit_cards",
    schema: CreditCardPayloadSchema,
    columns: [
      { name: "account_id", type: "text", notNull: true },
      { name: "statement_day", type: "integer", notNull: true },
      { name: "payment_due_day", type: "integer", notNull: true },
      { name: "current_statement_start_ms", type: "timestamp" },
      { name: "current_statement_end_ms", type: "timestamp" },
      { name: "current_billed_paise", type: "integer", notNull: true, defaultSql: "0" },
      { name: "current_unbilled_paise", type: "integer", notNull: true, defaultSql: "0" },
      { name: "last_payment_paise", type: "integer" },
      { name: "last_payment_at_ms", type: "timestamp" },
      { name: "utilization_alert_pct", type: "integer", notNull: true, defaultSql: "70" },
      { name: "due_date_alert_days_before", type: "integer", notNull: true, defaultSql: "3" },
      { name: "trigger_blocking_alert_on_due", type: "boolean", notNull: true, defaultSql: "1" },
      {
        name: "trigger_blocking_alert_on_utilization",
        type: "boolean",
        notNull: true,
        defaultSql: "0",
      },
      { name: "reward_program", type: "text" },
      { name: "reward_points", type: "integer", notNull: true, defaultSql: "0" },
    ],
    search: { title: [], body: ["reward_program"] },
  },
  {
    type: "loan_emi",
    tableName: "loan_emis",
    schema: LoanEmiPayloadSchema,
    columns: [
      { name: "account_id", type: "text", notNull: true },
      { name: "original_principal_paise", type: "integer", notNull: true },
      { name: "interest_rate_annual_bps", type: "integer", notNull: true },
      { name: "tenure_months", type: "integer", notNull: true },
      { name: "emi_amount_paise", type: "integer", notNull: true },
      { name: "remaining_principal_paise", type: "integer", notNull: true },
      { name: "remaining_tenure_months", type: "integer", notNull: true },
      { name: "next_due_at_ms", type: "timestamp", notNull: true },
      { name: "total_paid_paise", type: "integer", notNull: true, defaultSql: "0" },
      { name: "total_interest_paid_paise", type: "integer", notNull: true, defaultSql: "0" },
      { name: "last_payment_paise", type: "integer" },
      { name: "last_payment_at_ms", type: "timestamp" },
      { name: "due_date_alert_days_before", type: "integer", notNull: true, defaultSql: "3" },
      { name: "trigger_blocking_alert_on_due", type: "boolean", notNull: true, defaultSql: "1" },
    ],
    search: { title: [], body: [] },
  },
  {
    type: "subscription",
    tableName: "subscriptions",
    schema: SubscriptionPayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "merchant", type: "text" },
      { name: "amount_paise", type: "integer", notNull: true },
      { name: "currency", type: "text", notNull: true, defaultSql: "'INR'" },
      { name: "frequency", type: "text", notNull: true, defaultSql: "'MONTHLY'" },
      { name: "billing_day", type: "integer", notNull: true },
      { name: "start_at_ms", type: "timestamp", notNull: true },
      { name: "end_at_ms", type: "timestamp" },
      { name: "category", type: "text" },
      { name: "account_id", type: "text" },
      { name: "reminder_days_before", type: "integer", notNull: true, defaultSql: "2" },
      { name: "trigger_blocking_alert", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "is_active", type: "boolean", notNull: true, defaultSql: "1" },
      { name: "is_paused", type: "boolean", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["name", "merchant"], body: ["category"] },
  },
  {
    type: "finance_iou",
    tableName: "finance_ious",
    schema: FinanceIouPayloadSchema,
    columns: [
      { name: "person_name", type: "text", notNull: true },
      { name: "contact_id", type: "text" },
      { name: "direction", type: "text", notNull: true },
      { name: "total_amount_paise", type: "integer", notNull: true },
      { name: "settled_amount_paise", type: "integer", notNull: true, defaultSql: "0" },
      { name: "currency", type: "text", notNull: true, defaultSql: "'INR'" },
      { name: "note", type: "text" },
      { name: "occurred_at_ms", type: "timestamp", notNull: true },
      { name: "due_at_ms", type: "timestamp" },
      { name: "status", type: "text", notNull: true, defaultSql: "'OPEN'" },
      { name: "account_id", type: "text" },
      { name: "trigger_blocking_alert", type: "boolean", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["person_name"], body: ["note"] },
  },
  {
    type: "habit",
    tableName: "habits",
    schema: HabitPayloadSchema,
    columns: [
      { name: "title", type: "text", notNull: true },
      { name: "description", type: "text" },
      { name: "habit_type", type: "text", notNull: true, defaultSql: "'BUILD'" },
      { name: "frequency_type", type: "text", notNull: true, defaultSql: "'DAILY'" },
      { name: "target_per_week", type: "integer" },
      { name: "weekdays", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "measurement_type", type: "text", notNull: true, defaultSql: "'BINARY'" },
      { name: "target_value", type: "integer" },
      { name: "unit", type: "text" },
      { name: "routine_slot", type: "text", notNull: true, defaultSql: "'ANYTIME'" },
      { name: "grace_days_per_week", type: "integer", notNull: true, defaultSql: "0" },
      { name: "cutoff_time_hhmm", type: "text" },
      { name: "blocking_alert_enabled", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "icon", type: "text" },
      { name: "is_archived", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "sort_order", type: "integer", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["title"], body: ["description", "routine_slot", "habit_type"] },
  },
  {
    type: "habit_checkin",
    tableName: "habit_checkins",
    schema: HabitCheckinPayloadSchema,
    columns: [
      { name: "habit_id", type: "text", notNull: true },
      { name: "checkin_date", type: "text", notNull: true },
      { name: "status", type: "text", notNull: true },
      { name: "value", type: "integer" },
      { name: "note", type: "text" },
      { name: "trigger_tag", type: "text" },
      { name: "source", type: "text", notNull: true, defaultSql: "'MANUAL'" },
    ],
    search: { title: ["checkin_date", "status"], body: ["note", "trigger_tag"] },
  },
  {
    type: "focus_session",
    tableName: "focus_sessions",
    schema: FocusSessionPayloadSchema,
    columns: [
      { name: "mode", type: "text", notNull: true, defaultSql: "'POMODORO'" },
      { name: "label", type: "text", notNull: true },
      { name: "planned_duration_sec", type: "integer", notNull: true, defaultSql: "1500" },
      { name: "actual_duration_sec", type: "integer", notNull: true, defaultSql: "0" },
      { name: "status", type: "text", notNull: true, defaultSql: "'RUNNING'" },
      { name: "strict_lock", type: "boolean", notNull: true, defaultSql: "1" },
      { name: "linked_habit_id", type: "text" },
      { name: "linked_task_id", type: "text" },
      { name: "linked_project_id", type: "text" },
      { name: "started_at_ms", type: "timestamp", notNull: true },
      { name: "resumed_at_ms", type: "timestamp" },
      { name: "ended_at_ms", type: "timestamp" },
      { name: "notes", type: "text" },
    ],
    search: { title: ["label"], body: ["mode", "notes"] },
  },
  {
    type: "app_blocker_rule",
    tableName: "app_blocker_rules",
    schema: AppBlockerRulePayloadSchema,
    columns: [
      { name: "rule_type", type: "text", notNull: true },
      { name: "name", type: "text", notNull: true },
      { name: "is_enabled", type: "boolean", notNull: true, defaultSql: "1" },
      { name: "package_or_domain", type: "text" },
      { name: "daily_cap_mins", type: "integer" },
      { name: "weekly_grace_mins", type: "integer" },
      { name: "used_grace_mins", type: "integer", notNull: true, defaultSql: "0" },
      { name: "earn_to_unlock_enabled", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "earn_habit_ids", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "reels_blocked_today", type: "integer", notNull: true, defaultSql: "0" },
      { name: "nsfw_keywords", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "anti_tamper_lock_until_ms", type: "timestamp" },
      { name: "allowed_apps", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "full_phone_lockdown", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "lockdown_until_ms", type: "timestamp" },
      { name: "lockdown_schedule_start_hhmm", type: "text" },
      { name: "lockdown_schedule_end_hhmm", type: "text" },
    ],
    search: { title: ["name"], body: ["rule_type", "package_or_domain"] },
  },
  {
    type: "project",
    tableName: "projects",
    schema: ProjectPayloadSchema,
    columns: [
      { name: "title", type: "text", notNull: true },
      { name: "description", type: "text" },
      { name: "status", type: "text", notNull: true, defaultSql: "'ACTIVE'" },
      { name: "target_deadline", type: "text" },
      { name: "icon", type: "text" },
      { name: "is_template", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "sort_order", type: "integer", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["title"], body: ["description", "status"] },
  },
  {
    type: "task",
    tableName: "tasks",
    schema: TaskPayloadSchema,
    columns: [
      { name: "project_id", type: "text" },
      { name: "parent_task_id", type: "text" },
      { name: "title", type: "text", notNull: true },
      { name: "description_md", type: "text" },
      { name: "status", type: "text", notNull: true, defaultSql: "'TODO'" },
      { name: "priority", type: "text", notNull: true, defaultSql: "'P3'" },
      { name: "due_date", type: "text" },
      { name: "due_time_hhmm", type: "text" },
      { name: "scheduled_date", type: "text" },
      { name: "estimated_mins", type: "integer" },
      { name: "tags", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "recurrence_rule", type: "text", notNull: true, defaultSql: "'NONE'" },
      { name: "is_blocking_task", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "blocked_by_task_ids", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "completed_at_ms", type: "timestamp" },
      { name: "sort_order", type: "integer", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["title"], body: ["description_md", "priority", "status"] },
  },
  {
    type: "calendar_event",
    tableName: "calendar_events",
    schema: CalendarEventPayloadSchema,
    columns: [
      { name: "title", type: "text", notNull: true },
      { name: "description_md", type: "text" },
      { name: "location", type: "text" },
      { name: "start_date", type: "text", notNull: true },
      { name: "end_date", type: "text", notNull: true },
      { name: "start_time_hhmm", type: "text" },
      { name: "end_time_hhmm", type: "text" },
      { name: "is_all_day", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "kind", type: "text", notNull: true, defaultSql: "'EVENT'" },
      { name: "recurrence_rule", type: "text", notNull: true, defaultSql: "'NONE'" },
      { name: "reminder_mins_before", type: "integer" },
      { name: "is_blocking_reminder", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "linked_task_id", type: "text" },
      { name: "google_event_id", type: "text" },
      { name: "google_calendar_id", type: "text" },
      { name: "google_etag", type: "text" },
      { name: "ics_uid", type: "text" },
      { name: "color_tag", type: "text" },
      { name: "is_cancelled", type: "boolean", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["title"], body: ["description_md", "location"] },
  },
  {
    type: "goal",
    tableName: "goals",
    schema: GoalPayloadSchema,
    columns: [
      { name: "title", type: "text", notNull: true },
      { name: "why_md", type: "text" },
      { name: "anti_goals", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "mode", type: "text", notNull: true, defaultSql: "'MILESTONE'" },
      { name: "status", type: "text", notNull: true, defaultSql: "'ACTIVE'" },
      { name: "category", type: "text", notNull: true, defaultSql: "'Personal'" },
      { name: "start_date", type: "text", notNull: true },
      { name: "target_date", type: "text", notNull: true },
      { name: "milestones", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "current_value", type: "integer", notNull: true, defaultSql: "0" },
      { name: "target_value", type: "integer", notNull: true, defaultSql: "100" },
      { name: "unit", type: "text", notNull: true, defaultSql: "'%'" },
      { name: "is_currency_paise", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "auto_source", type: "text", notNull: true, defaultSql: "'NONE'" },
      { name: "linked_entity_id", type: "text" },
      { name: "check_in_notes_md", type: "text" },
    ],
    search: { title: ["title"], body: ["why_md", "category"] },
  },
  {
    type: "folder",
    tableName: "folders",
    schema: FolderPayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "parent_id", type: "text" },
      { name: "icon", type: "text", notNull: true, defaultSql: "'folder-outline'" },
      { name: "sort_order", type: "integer", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["name"], body: [] },
  },
  {
    type: "note",
    tableName: "notes",
    schema: NotePayloadSchema,
    columns: [
      { name: "title", type: "text", notNull: true },
      { name: "body_md", type: "text", notNull: true, defaultSql: "''" },
      { name: "folder_id", type: "text" },
      { name: "status_id", type: "text", notNull: true, defaultSql: "'stage-inbox'" },
      { name: "tags", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "is_pinned_hub", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "icon", type: "text" },
      { name: "properties", type: "json", notNull: true, defaultSql: "'[]'" },
    ],
    search: { title: ["title"], body: ["body_md"] },
  },
  {
    type: "note_version",
    tableName: "note_versions",
    schema: NoteVersionPayloadSchema,
    columns: [
      { name: "note_id", type: "text", notNull: true },
      { name: "title", type: "text", notNull: true },
      { name: "body_md", type: "text", notNull: true, defaultSql: "''" },
      { name: "summary", type: "text" },
      { name: "captured_at_ms", type: "timestamp", notNull: true },
    ],
  },
  {
    type: "bookmark",
    tableName: "bookmarks",
    schema: BookmarkPayloadSchema,
    columns: [
      { name: "url", type: "text", notNull: true },
      { name: "title", type: "text", notNull: true },
      { name: "excerpt", type: "text", notNull: true, defaultSql: "''" },
      { name: "reader_snapshot_md", type: "text", notNull: true, defaultSql: "''" },
      { name: "status", type: "text", notNull: true, defaultSql: "'TO_READ'" },
      { name: "tags", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "highlights", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "flashcards", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "next_resurface_date", type: "text" },
      { name: "is_favorite", type: "boolean", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["title", "url"], body: ["excerpt", "reader_snapshot_md"] },
  },
  {
    type: "journal_entry",
    tableName: "journal_entries",
    schema: JournalEntryPayloadSchema,
    columns: [
      { name: "entry_date", type: "text", notNull: true },
      { name: "template", type: "text", notNull: true, defaultSql: "'DAILY_LOG'" },
      { name: "title", type: "text", notNull: true, defaultSql: "''" },
      { name: "body_md", type: "text", notNull: true, defaultSql: "''" },
      { name: "mood", type: "integer" },
      { name: "energy", type: "integer" },
      { name: "tags", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "attachments", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "is_encrypted", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "encrypted_envelope_json", type: "text" },
    ],
  },
  {
    type: "exercise",
    tableName: "exercises",
    schema: ExercisePayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "muscle_group", type: "text", notNull: true },
      { name: "equipment", type: "text", notNull: true, defaultSql: "'Bodyweight'" },
      { name: "is_custom", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "instructions", type: "text", notNull: true, defaultSql: "''" },
    ],
    search: { title: ["name"], body: ["muscle_group", "equipment"] },
  },
  {
    type: "workout",
    tableName: "workouts",
    schema: WorkoutPayloadSchema,
    columns: [
      { name: "title", type: "text", notNull: true },
      { name: "split_name", type: "text" },
      { name: "started_at_ms", type: "timestamp", notNull: true },
      { name: "ended_at_ms", type: "timestamp" },
      { name: "notes", type: "text", notNull: true, defaultSql: "''" },
      { name: "exercise_names", type: "json", notNull: true, defaultSql: "'[]'" },
    ],
    search: { title: ["title"], body: ["split_name", "notes"] },
  },
  {
    type: "workout_set",
    tableName: "workout_sets",
    schema: WorkoutSetPayloadSchema,
    columns: [
      { name: "workout_id", type: "text", notNull: true },
      { name: "exercise_name", type: "text", notNull: true },
      { name: "set_type", type: "text", notNull: true, defaultSql: "'WORKING'" },
      { name: "reps", type: "integer", notNull: true },
      { name: "weight_kg", type: "integer", notNull: true },
      { name: "rpe", type: "integer" },
      { name: "is_pr", type: "boolean", notNull: true, defaultSql: "0" },
      { name: "logged_at_ms", type: "timestamp", notNull: true },
    ],
  },
  {
    type: "food",
    tableName: "foods",
    schema: FoodPayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "source", type: "text", notNull: true, defaultSql: "'CUSTOM'" },
      { name: "serving_label", type: "text", notNull: true, defaultSql: "'100 g'" },
      { name: "calories", type: "integer", notNull: true },
      { name: "protein_g", type: "integer", notNull: true },
      { name: "carbs_g", type: "integer", notNull: true },
      { name: "fat_g", type: "integer", notNull: true },
    ],
    search: { title: ["name"], body: ["source"] },
  },
  {
    type: "saved_meal",
    tableName: "saved_meals",
    schema: SavedMealPayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "items", type: "json", notNull: true, defaultSql: "'[]'" },
    ],
    search: { title: ["name"], body: [] },
  },
  {
    type: "nutrition_log",
    tableName: "nutrition_logs",
    schema: NutritionLogPayloadSchema,
    columns: [
      { name: "log_date", type: "text", notNull: true },
      { name: "slot", type: "text", notNull: true, defaultSql: "'LUNCH'" },
      { name: "food_name", type: "text", notNull: true },
      { name: "servings", type: "integer", notNull: true, defaultSql: "1" },
      { name: "calories", type: "integer", notNull: true },
      { name: "protein_g", type: "integer", notNull: true },
      { name: "carbs_g", type: "integer", notNull: true },
      { name: "fat_g", type: "integer", notNull: true },
    ],
  },
  {
    type: "hydration_log",
    tableName: "hydration_logs",
    schema: HydrationLogPayloadSchema,
    columns: [
      { name: "log_date", type: "text", notNull: true },
      { name: "amount_ml", type: "integer", notNull: true },
      { name: "logged_at_ms", type: "timestamp", notNull: true },
    ],
  },
  {
    type: "sleep_log",
    tableName: "sleep_logs",
    schema: SleepLogPayloadSchema,
    columns: [
      { name: "sleep_date", type: "text", notNull: true },
      { name: "bedtime_hhmm", type: "text", notNull: true },
      { name: "wake_hhmm", type: "text", notNull: true },
      { name: "duration_mins", type: "integer", notNull: true },
      { name: "morning_rating", type: "integer", notNull: true, defaultSql: "3" },
      { name: "quality_score", type: "integer", notNull: true, defaultSql: "0" },
      { name: "notes", type: "text", notNull: true, defaultSql: "''" },
    ],
  },
  {
    type: "body_metric",
    tableName: "body_metrics",
    schema: BodyMetricPayloadSchema,
    columns: [
      { name: "metric_date", type: "text", notNull: true },
      { name: "weight_kg", type: "integer", notNull: true },
      { name: "waist_cm", type: "integer" },
      { name: "body_fat_pct", type: "integer" },
      { name: "photo_uri", type: "text" },
    ],
  },
  {
    type: "supplement_med",
    tableName: "supplement_meds",
    schema: SupplementMedPayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "dosage", type: "text", notNull: true, defaultSql: "'1 tab'" },
      { name: "schedule_slot", type: "text", notNull: true, defaultSql: "'MORNING'" },
      { name: "taken_dates", type: "json", notNull: true, defaultSql: "'[]'" },
    ],
  },
  {
    type: "job_app",
    tableName: "job_apps",
    schema: JobAppPayloadSchema,
    columns: [
      { name: "company", type: "text", notNull: true },
      { name: "role", type: "text", notNull: true },
      { name: "stage", type: "text", notNull: true, defaultSql: "'WISHLIST'" },
      { name: "ctc_lpa", type: "text", notNull: true, defaultSql: "''" },
      { name: "url", type: "text", notNull: true, defaultSql: "''" },
      { name: "source", type: "text", notNull: true, defaultSql: "'Direct'" },
      { name: "jd_snapshot_md", type: "text", notNull: true, defaultSql: "''" },
      { name: "vault_resume_id", type: "text" },
      { name: "recruiter_name", type: "text", notNull: true, defaultSql: "''" },
      { name: "applied_date", type: "text" },
      { name: "interview_rounds", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "notes", type: "text", notNull: true, defaultSql: "''" },
    ],
    search: { title: ["company", "role"], body: ["notes", "jd_snapshot_md"] },
  },
  {
    type: "email_reminder",
    tableName: "email_reminders",
    schema: EmailReminderPayloadSchema,
    columns: [
      { name: "recipient_name", type: "text", notNull: true },
      { name: "recipient_email", type: "text", notNull: true, defaultSql: "''" },
      { name: "subject", type: "text", notNull: true },
      { name: "sent_date", type: "text", notNull: true },
      { name: "follow_up_days", type: "integer", notNull: true, defaultSql: "5" },
      { name: "status", type: "text", notNull: true, defaultSql: "'WAITING'" },
      { name: "notes", type: "text", notNull: true, defaultSql: "''" },
      { name: "template_name", type: "text", notNull: true, defaultSql: "''" },
    ],
    search: { title: ["subject", "recipient_name"], body: ["notes"] },
  },
  {
    type: "contact",
    tableName: "contacts",
    schema: ContactPayloadSchema,
    columns: [
      { name: "name", type: "text", notNull: true },
      { name: "company", type: "text", notNull: true, defaultSql: "''" },
      { name: "role", type: "text", notNull: true, defaultSql: "''" },
      { name: "email", type: "text", notNull: true, defaultSql: "''" },
      { name: "phone", type: "text", notNull: true, defaultSql: "''" },
      { name: "birthday_mmdd", type: "text" },
      { name: "keep_in_touch_days", type: "integer" },
      { name: "last_contacted_date", type: "text" },
      { name: "tags", type: "json", notNull: true, defaultSql: "'[]'" },
      { name: "notes", type: "text", notNull: true, defaultSql: "''" },
    ],
    search: { title: ["name", "company"], body: ["role", "notes"] },
  },
  {
    type: "contact_interaction",
    tableName: "contact_interactions",
    schema: ContactInteractionPayloadSchema,
    columns: [
      { name: "contact_id", type: "text", notNull: true },
      { name: "interaction_date", type: "text", notNull: true },
      { name: "channel", type: "text", notNull: true, defaultSql: "'MESSAGE'" },
      { name: "summary", type: "text", notNull: true },
    ],
  },
  {
    type: "review_snapshot",
    tableName: "review_snapshots",
    schema: ReviewSnapshotPayloadSchema,
    columns: [
      { name: "period", type: "text", notNull: true },
      { name: "period_label", type: "text", notNull: true },
      { name: "start_date", type: "text", notNull: true },
      { name: "end_date", type: "text", notNull: true },
      { name: "tasks_completed", type: "integer", notNull: true, defaultSql: "0" },
      { name: "habits_checkins", type: "integer", notNull: true, defaultSql: "0" },
      { name: "focus_mins", type: "integer", notNull: true, defaultSql: "0" },
      { name: "workouts_count", type: "integer", notNull: true, defaultSql: "0" },
      { name: "journal_entries", type: "integer", notNull: true, defaultSql: "0" },
      { name: "jobs_applied", type: "integer", notNull: true, defaultSql: "0" },
      { name: "summary_md", type: "text", notNull: true, defaultSql: "''" },
      { name: "saved_to_journal", type: "boolean", notNull: true, defaultSql: "0" },
    ],
    search: { title: ["period_label"], body: ["summary_md"] },
  },
  {
    type: "xp_event",
    tableName: "xp_events",
    schema: XpEventPayloadSchema,
    columns: [
      { name: "source_type", type: "text", notNull: true },
      { name: "source_id", type: "text" },
      { name: "delta_xp", type: "integer", notNull: true },
      { name: "label", type: "text", notNull: true },
      { name: "date_str", type: "text", notNull: true },
    ],
    search: { title: ["label"], body: ["source_type", "date_str"] },
  },
  {
    type: "app_unlock_pass",
    tableName: "app_unlock_passes",
    schema: AppUnlockPassPayloadSchema,
    columns: [
      { name: "package_name", type: "text", notNull: true },
      { name: "app_label", type: "text", notNull: true },
      { name: "xp_cost", type: "integer", notNull: true, defaultSql: "0" },
      { name: "duration_mins", type: "integer", notNull: true },
      { name: "started_at_ms", type: "timestamp", notNull: true },
      { name: "expires_at_ms", type: "timestamp", notNull: true },
      { name: "status", type: "text", notNull: true, defaultSql: "'ACTIVE'" },
    ],
    search: { title: ["app_label"], body: ["package_name", "status"] },
  },
];

export const ENTITY_SPEC_BY_TYPE: ReadonlyMap<SyncEntityType, EntitySpec> = new Map(
  ENTITY_SPECS.map((spec) => [spec.type, spec]),
);

export function entityDomainColumns(spec: EntitySpec): readonly string[] {
  return spec.columns.map((column) => column.name);
}

export function payloadToDbValues(
  spec: EntitySpec,
  payload: Record<string, unknown>,
): Record<string, string | number | null> {
  const values: Record<string, string | number | null> = {};
  for (const column of spec.columns) {
    const raw = payload[column.name];
    values[column.name] = valueToDb(column.type, raw);
  }
  return values;
}

export function dbRowToPayload(
  spec: EntitySpec,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const column of spec.columns) {
    payload[column.name] = valueFromDb(column.type, row[column.name]);
  }
  return payload;
}

function valueToDb(type: EntityColumnType, value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  switch (type) {
    case "boolean":
      return value ? 1 : 0;
    case "integer":
    case "timestamp":
      return Number(value);
    case "json":
      return JSON.stringify(value);
    default:
      return String(value);
  }
}

function valueFromDb(type: EntityColumnType, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  switch (type) {
    case "boolean":
      return Boolean(value);
    case "integer":
    case "timestamp":
      return Number(value);
    case "json":
      if (typeof value !== "string") return value;
      try {
        return JSON.parse(value);
      } catch {
        return [];
      }
    default:
      return String(value);
  }
}

export function buildSearchDocument(
  spec: EntitySpec,
  payload: Record<string, unknown>,
): { title: string; body: string } {
  const collect = (fields: readonly string[]): string =>
    fields
      .map((field) => (typeof payload[field] === "string" ? (payload[field] as string) : ""))
      .filter((part) => part.length > 0)
      .join(" ");
  return {
    title: collect(spec.search?.title ?? []),
    body: collect(spec.search?.body ?? []),
  };
}

const SYNC_DDL_TYPES = {
  sqlite: {
    text: "TEXT",
    integer: "INTEGER",
    boolean: "INTEGER",
    timestamp: "INTEGER",
    json: "TEXT",
  },
  pg: {
    text: "TEXT",
    integer: "INTEGER",
    boolean: "INTEGER",
    timestamp: "BIGINT",
    json: "TEXT",
  },
} as const;

/**
 * Generates `CREATE TABLE IF NOT EXISTS` statements for the given dialect.
 * Local tables carry nullable `server_seq`; server tables are scoped by
 * `user_id` with a monotonically increasing `server_seq`.
 */
export function buildEntityTableDdl(dialect: "sqlite" | "pg", scope: "local" | "server"): string {
  const types = SYNC_DDL_TYPES[dialect];
  const statements: string[] = [];

  for (const spec of ENTITY_SPECS) {
    const columnLines = spec.columns.map((column) => {
      const sqlType = types[column.type];
      const notNull = column.notNull ? " NOT NULL" : "";
      const defaultSql = column.defaultSql ? ` DEFAULT ${column.defaultSql}` : "";
      return `  ${column.name} ${sqlType}${notNull}${defaultSql}`;
    });

    const versionLine =
      scope === "server"
        ? "  version INTEGER NOT NULL DEFAULT 1"
        : "  version INTEGER NOT NULL DEFAULT 0";
    const seqLine = scope === "server" ? "  server_seq INTEGER NOT NULL" : "  server_seq INTEGER";
    const idLines =
      scope === "server"
        ? "  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE"
        : "  id TEXT PRIMARY KEY";

    statements.push(
      `CREATE TABLE IF NOT EXISTS ${spec.tableName} (
${idLines},
${columnLines.join(",\n")},
  created_at_ms ${types.timestamp} NOT NULL,
  updated_at_ms ${types.timestamp} NOT NULL,
  deleted_at_ms ${types.timestamp},
${versionLine},
${seqLine}
);`,
    );

    if (scope === "server") {
      statements.push(
        `CREATE INDEX IF NOT EXISTS idx_${spec.tableName}_user_seq ON ${spec.tableName}(user_id, server_seq);`,
      );
    }
  }

  return statements.join("\n\n");
}

/** Convenience for tests and future tooling. */
export function listEntitySpecs(): readonly EntitySpec[] {
  return ENTITY_SPECS;
}

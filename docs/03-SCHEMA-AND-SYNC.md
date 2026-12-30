# Spine — Local & Server Data Model

This document mirrors the SQL that actually runs. There is no Drizzle schema.
Migrations are plain statements in:

- `packages/core/src/sqlite/migrations.ts` (device-local database)
- `packages/db/src/sqlite/client.ts` (server, SQLite mode)
- `packages/db/src/pg/client.ts` (server, PostgreSQL mode)
- `packages/types/src/entity-specs.ts` (generated tables for every entity spec)

## 1. Sync Columns

Every syncable entity has:

| Column | Local | Server |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` (UUIDv7) | same |
| `created_at_ms` | `INTEGER NOT NULL` | `INTEGER`/`BIGINT NOT NULL` |
| `updated_at_ms` | `INTEGER NOT NULL` | same |
| `deleted_at_ms` | `INTEGER NULL` tombstone | same |
| `version` | `INTEGER NOT NULL DEFAULT 0` | `INTEGER NOT NULL DEFAULT 1` |
| `server_seq` | `INTEGER NULL` | `INTEGER`/`BIGINT NOT NULL` |

Server tables add `user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
and an index on `(user_id, server_seq)`. Local tables are single-user and have no
`user_id`.

## 2. Local Database (`@spine/core`)

### `sync_state`
`key TEXT PRIMARY KEY`, `value TEXT NOT NULL`. Used for `last_pulled_seq`,
`last_sync_at_ms`, `last_sync_error`.

### `local_sync_outbox`
| Column | Notes |
| --- | --- |
| `mutation_id TEXT PRIMARY KEY` | client idempotency key |
| `entity_type TEXT NOT NULL` | spec type |
| `entity_id TEXT NOT NULL` | |
| `op TEXT NOT NULL` | `UPSERT` \| `DELETE` |
| `payload_json TEXT NOT NULL` | |
| `base_version INTEGER NOT NULL` | |
| `created_at_ms INTEGER NOT NULL` | |
| `retry_count INTEGER NOT NULL DEFAULT 0` | |
| `last_error TEXT NULL` | |
| `base_payload_json TEXT NULL` | three-way merge snapshot (migration 004) |
| `dead_lettered_at_ms INTEGER NULL` | set once retries are exhausted |

Pending = `retry_count < maxRetries AND dead_lettered_at_ms IS NULL`.

### `sync_conflicts`
`id`, `entity_type`, `entity_id`, `field_name`, `local_value_json`,
`server_value_json`, `server_version`, `detected_at_ms`, `resolved_at_ms`,
`resolution`.

A `field_name` of `*` means the whole entity conflicted. These rows are for
review; the server value is already applied locally.

### `local_search_fts`
FTS5 virtual table (`entity_type`, `entity_id`, `title`, `body`,
`tokenize='unicode61'`), kept in sync by the store on every write.

### `automation_runs`
Local-only execution log: `id`, `rule_id`, `trigger_event`, `status`,
`executed_at_ms`, `error_text`.

## 3. Server Tables

### Platform
- `users` — email, name, 2FA/biometric flags, `enabled_modules_json`,
  `appearance_theme`, `recovery_key_hash`, singleton lock, timestamps.
- `accounts` — credential account per user (`provider_id`, `account_id`,
  `password_hash`).
- `sessions` — rotating refresh token hashes (`token_hash`,
  `refresh_token_hash`, `previous_refresh_token_hash`), expiry/revocation, IP
  and user agent.
- `two_factors` — encrypted TOTP secret, backup-code hashes, `verified`.
- `verifications` — hashed one-time reset codes.
- `vault_keys` — opaque client-encrypted bundle (`bundle_json`).
- `sync_sequences` — per-user monotonic `server_seq`.
- `processed_mutations` — `(user_id, mutation_id)` idempotency ledger with the
  resulting status/version/seq.

### Entities
All **42** generated tables are registered in
`packages/types/src/entity-specs.ts` (`ENTITY_SPECS`). Their columns come from
`EntitySpec.columns`:

- **universal_inbox_items:** `content_type`, `raw_text`, `url`, `media_ref`,
  `triaged_to_type`, `triaged_to_id`, `status`
- **entity_links:** `source_type`, `source_id`, `target_type`, `target_id`,
  `relation_label`
- **automation_rules:** `name`, `is_enabled`, `trigger_event`,
  `condition_json`, `action_json`
- **blocking_alerts:** `title`, `message`, `severity`, `required_action_type`,
  `required_entity_type`, `required_entity_id`, `snooze_count`, `max_snoozes`,
  `status`, `triggered_at_ms`, `snoozed_until_ms`, `resolved_at_ms`,
  `override_reason`
- **habits:** `title`, `description`, `habit_type`, `frequency_type`,
  `target_per_week`, `weekdays` (JSON), `measurement_type`, `target_value`,
  `unit`, `routine_slot`, `grace_days_per_week`, `cutoff_time_hhmm`,
  `blocking_alert_enabled`, `icon`, `is_archived`, `sort_order`
- **habit_checkins:** `habit_id`, `checkin_date`, `status`, `value`, `note`,
  `trigger_tag`, `source`
- **focus_sessions:** `mode`, `label`, `planned_duration_sec`,
  `actual_duration_sec`, `status`, `strict_lock`, `linked_habit_id`,
  `linked_task_id`, `linked_project_id`, `started_at_ms`, `resumed_at_ms`,
  `ended_at_ms`, `notes`
- **app_blocker_rules:** `rule_type`, `name`, `is_enabled`, `package_or_domain`,
  `daily_cap_mins`, `weekly_grace_mins`, `used_grace_mins`,
  `earn_to_unlock_enabled`, `earn_habit_ids` (JSON), `reels_blocked_today`,
  `nsfw_keywords` (JSON), `anti_tamper_lock_until_ms`, `allowed_apps` (JSON),
  `full_phone_lockdown`, `lockdown_until_ms`, `lockdown_schedule_start_hhmm`,
  `lockdown_schedule_end_hhmm`
- **projects:** `title`, `description`, `status`, `target_deadline`, `icon`,
  `is_template`, `sort_order`
- **tasks:** `project_id`, `parent_task_id`, `title`, `description_md`, `status`,
  `priority`, `due_date`, `due_time_hhmm`, `scheduled_date`, `estimated_mins`,
  `tags` (JSON), `recurrence_rule`, `is_blocking_task`,
  `blocked_by_task_ids` (JSON), `completed_at_ms`, `sort_order`
- **calendar_events:** `title`, `description_md`, `location`, `start_date`,
  `end_date`, `start_time_hhmm`, `end_time_hhmm`, `is_all_day`, `kind`,
  `recurrence_rule`, `reminder_mins_before`, `is_blocking_reminder`,
  `linked_task_id`, `google_event_id`, `google_calendar_id`, `google_etag`,
  `ics_uid`, `color_tag`, `is_cancelled`
- **goals:** `title`, `why_md`, `anti_goals` (JSON), `mode`, `status`, `category`,
  `start_date`, `target_date`, `milestones` (JSON), `current_value`,
  `target_value`, `unit`, `is_currency_paise`, `auto_source`,
  `linked_entity_id`, `check_in_notes_md`
- **folders:** `name`, `parent_id`, `icon`, `sort_order`
- **notes:** `title`, `body_md`, `folder_id`, `status_id`, `tags` (JSON),
  `is_pinned_hub`, `icon`, `properties` (JSON)
- **note_versions:** `note_id`, `title`, `body_md`, `summary`, `captured_at_ms`
- **bookmarks:** `url`, `title`, `excerpt`, `reader_snapshot_md`, `status`,
  `tags` (JSON), `highlights` (JSON), `flashcards` (JSON),
  `next_resurface_date`, `is_favorite`
- **journal_entries:** `entry_date`, `template`, `title`, `body_md`, `mood`,
  `energy`, `tags` (JSON), `attachments` (JSON), `is_encrypted`,
  `encrypted_envelope_json` (no plaintext FTS5 projection)
- **exercises:** `name`, `muscle_group`, `equipment`, `is_custom`, `instructions`
- **workouts:** `title`, `split_name`, `started_at_ms`, `ended_at_ms`, `notes`,
  `exercise_names` (JSON)
- **workout_sets:** `workout_id`, `exercise_name`, `set_type`, `reps`,
  `weight_kg`, `rpe`, `is_pr`, `logged_at_ms`
- **foods:** `name`, `source`, `serving_label`, `calories`, `protein_g`,
  `carbs_g`, `fat_g`
- **saved_meals:** `name`, `items` (JSON)
- **nutrition_logs:** `log_date`, `slot`, `food_name`, `servings`, `calories`,
  `protein_g`, `carbs_g`, `fat_g`
- **hydration_logs:** `log_date`, `amount_ml`, `logged_at_ms`
- **sleep_logs:** `sleep_date`, `bedtime_hhmm`, `wake_hhmm`, `duration_mins`,
  `morning_rating`, `quality_score`, `notes`
- **body_metrics:** `metric_date`, `weight_kg`, `waist_cm`, `body_fat_pct`,
  `photo_uri`
- **supplement_meds:** `name`, `dosage`, `schedule_slot`, `taken_dates` (JSON)
- **job_apps:** `company`, `role`, `stage`, `ctc_lpa`, `url`, `source`,
  `jd_snapshot_md`, `vault_resume_id`, `recruiter_name`, `applied_date`,
  `interview_rounds` (JSON), `notes`
- **email_reminders:** `recipient_name`, `recipient_email`, `subject`,
  `sent_date`, `follow_up_days`, `status`, `notes`, `template_name`
- **contacts:** `name`, `company`, `role`, `email`, `phone`, `birthday_mmdd`,
  `keep_in_touch_days`, `last_contacted_date`, `tags` (JSON), `notes`
- **contact_interactions:** `contact_id`, `interaction_date`, `channel`, `summary`
- **review_snapshots:** `period`, `period_label`, `start_date`, `end_date`,
  `tasks_completed`, `habits_checkins`, `focus_mins`, `workouts_count`,
  `journal_entries`, `jobs_applied`, `summary_md`, `saved_to_journal`
- **xp_events:** `source_type`, `source_id`, `delta_xp`, `label`, `date_str`
- **app_unlock_passes:** `package_name`, `app_label`, `xp_cost`, `duration_mins`,
  `started_at_ms`, `expires_at_ms`, `status`
- **vault_items:** `item_type`, `is_favorite`, `travel_hidden`, `expires_at_ms`,
  `rotation_due_at_ms`, `encrypted_blob_json`
- **vault_item_history:** `vault_item_id`, `changed_at_ms`,
  `encrypted_blob_json`
- **ledger_accounts:** `name`, `type`, `sub_type`, `currency`,
  `balance_paise`, `credit_limit_paise`, `principal_paise`,
  `remaining_tenure_months`, `emi_amount_paise`, `institution`,
  `account_number_last4`, `upi_id`, `color`, `icon`, `sort_order`,
  `is_hidden`, `is_closed`, `monthly_budget_paise`
- **ledger_entries:** `entry_group_id`, `leg_number`, `total_legs`,
  `entry_type`, `status`, `account_id`, `amount_paise`,
  `counterparty_account_id`, `note`, `merchant`, `category`, `tags` (JSON),
  `occurred_at_ms`, `posted_at_ms`, `is_reconciled`, `reconciled_at_ms`,
  `source`, `source_ref`, `deduplication_hash`, `credit_card_id`,
  `loan_emi_id`, `subscription_id`
- **ledger_rules:** `name`, `is_enabled`, `priority`,
  `match_merchant_contains`, `match_merchant_regex`, `match_note_contains`,
  `match_amount_min_paise`, `match_amount_max_paise`, `match_account_id`,
  `match_source`, `set_category`, `set_tags` (JSON), `set_account_id`,
  `set_counterparty_account_id`
- **budgets:** `category`, `period`, `period_start_ms`, `amount_paise`,
  `rollover_enabled`, `alert_threshold_pct`, `trigger_blocking_alert`
- **credit_cards:** `account_id`, `statement_day`, `payment_due_day`,
  `current_statement_start_ms`, `current_statement_end_ms`,
  `current_billed_paise`, `current_unbilled_paise`, `last_payment_paise`,
  `last_payment_at_ms`, `utilization_alert_pct`,
  `due_date_alert_days_before`, `trigger_blocking_alert_on_due`,
  `trigger_blocking_alert_on_utilization`, `reward_program`, `reward_points`
- **loan_emis:** `account_id`, `original_principal_paise`,
  `interest_rate_annual_bps`, `tenure_months`, `emi_amount_paise`,
  `remaining_principal_paise`, `remaining_tenure_months`, `next_due_at_ms`,
  `total_paid_paise`, `total_interest_paid_paise`, `last_payment_paise`,
  `last_payment_at_ms`, `due_date_alert_days_before`,
  `trigger_blocking_alert_on_due`
- **subscriptions:** `name`, `merchant`, `amount_paise`, `currency`,
  `frequency`, `billing_day`, `start_at_ms`, `end_at_ms`, `category`,
  `account_id`, `reminder_days_before`, `trigger_blocking_alert`,
  `is_active`, `is_paused`
- **finance_ious:** `person_name`, `contact_id`, `direction`,
  `total_amount_paise`, `settled_amount_paise`, `currency`, `note`,
  `occurred_at_ms`, `due_at_ms`, `status`, `account_id`,
  `trigger_blocking_alert`

Adding a spec automatically creates its local and server tables. No manual
migration is required for a new entity.

### Blocking-alert rules enforced by the store
- `status = COMPLETED` with `required_entity_type` + `required_entity_id` is
  rejected unless that entity exists and is terminal (see
  `packages/types/src/alert-verification.ts`).
- `status = OVERRIDDEN` requires `override_reason` of at least 10 characters.
- Status is one of `ACTIVE`, `SNOOZED`, `COMPLETED`, `OVERRIDDEN`.

## 4. Sync Semantics

1. **Local write** — entity + outbox row in one transaction.
2. **Push** — server dedupes by `mutation_id`, validates the payload, compares
   `base_version`, performs a three-way merge when a `base_payload` is present,
   otherwise returns `CONFLICT` with `server_record`.
3. **Pull** — ordered by `server_seq`, includes tombstones.
4. **Client apply** — skips records whose entity has a pending local mutation.
   When that happens the pull cursor stops before the first skipped record.
5. **Retries** — network failures bump `retry_count`; reaching the cap sets
   `dead_lettered_at_ms`. Dead-letter mutations can be retried or discarded from
   the sync store.

Conflict policy: non-overlapping field edits merge cleanly. If both sides changed
the same field, the server value wins and the conflict is recorded locally for
review.

## 5. Not Yet Modeled

All `SPINE-0.1.x`–`0.9.x` v1 domain modules are now modeled as `EntitySpec`s.
They are added by declaring an `EntitySpec` when their module slice is built.

# Spine — Offline SQLite & Backend Relational Schema (`SPINE-0.1`+)

## 1. Common Sync Columns (Every Syncable Table)
- `id TEXT PRIMARY KEY` (UUIDv7)
- `created_at_ms BIGINT NOT NULL`
- `updated_at_ms BIGINT NOT NULL`
- `deleted_at_ms BIGINT NULL` (tombstone for offline deletes)
- `version INTEGER NOT NULL DEFAULT 1`
- `server_seq BIGINT NULL` (monotonic server change cursor)

## 2. Mobile Local Outbox (`local_sync_outbox`)
- `mutation_id TEXT PRIMARY KEY` (UUIDv7 idempotency key)
- `entity_type TEXT NOT NULL` (`universal_inbox_item`, `entity_link`, `automation_rule`, `blocking_alert`, `vault_item`, `vault_item_history`, `ledger_account`, `ledger_entry`, `ledger_rule`, `budget`, `credit_card`, `loan_emi`, `subscription`, `project`, `task`, `calendar_event`, `goal`, `habit`, `habit_checkin`, `reset_arc`, `focus_session`, `app_blocker_rule`, `folder`, `note`, `note_link`, `exercise`, `workout`, `workout_set`, `food`, `saved_meal`, `nutrition_log`, `hydration_log`, `sleep_log`, `body_metric`, `supplement_med`, `job_app`, `email_reminder`, `contact`, `contact_interaction`, `review_snapshot`)
- `entity_id TEXT NOT NULL`
- `op TEXT NOT NULL` (`UPSERT` | `DELETE`)
- `payload_json TEXT NOT NULL`
- `base_version INTEGER NOT NULL`
- `created_at_ms BIGINT NOT NULL`
- `retry_count INTEGER NOT NULL DEFAULT 0`
- `last_error TEXT NULL`

---

## 3. Platform Core Tables
- `users`: `id`, `email`, `password_hash` (Argon2id), `totp_secret_enc`, `backup_codes_json`, `vault_salt`, `wrapped_dek_master`, `wrapped_dek_recovery`, `created_at_ms`
- `universal_inbox_items`: `id`, `content_type` (`TEXT` | `LINK` | `PHOTO` | `VOICE`), `raw_text`, `url`, `media_ref`, `triaged_to_type`, `triaged_to_id`, `status` (`PENDING` | `TRIAGED` | `ARCHIVED`), plus sync columns
- `entity_links`: `id`, `source_type`, `source_id`, `target_type`, `target_id`, `relation_label`, plus sync columns
- `automation_rules` & `automation_runs`: `id`, `name`, `is_enabled`, `trigger_event`, `condition_json`, `action_json`; run logs with `rule_id`, `status`, `executed_at_ms`, `error_text`
- `blocking_alerts`: `id`, `title`, `message`, `severity` (`SOFT_NUDGE` | `HARD_BLOCK`), `required_action_type`, `required_entity_type`, `required_entity_id`, `snooze_count`, `max_snoozes`, `status` (`ACTIVE` | `SNOOZED` | `COMPLETED` | `OVERRIDDEN`), `triggered_at_ms`, `resolved_at_ms`, plus sync columns

---

## 4. Vault (Passwords, Secrets & Personal Documents)
- `vault_items`: `id`, `vault_name`, `item_type` (`LOGIN`, `TOTP`, `PASSKEY`, `CARD`, `BANK_ACCOUNT`, `IDENTITY`, `SSH_KEY`, `SECRET`, `WIFI`, `NOTE`, `RECOVERY`, `DOCUMENT`), `aad_context`, `iv_b64`, `ciphertext_b64`, `auth_tag_b64`, `is_favorite`, `travel_hidden`, `rotation_interval_days`, `last_rotated_at_ms`, `expires_at_ms`, `health_flags_json`, plus sync columns
- `vault_item_history`: `id`, `vault_item_id`, `iv_b64`, `ciphertext_b64`, `auth_tag_b64`, `archived_at_ms`, plus sync columns

---

## 5. INR Finance Tracker
- `ledger_accounts`: `id`, `name`, `account_type` (`ASSET`, `LIABILITY`, `INCOME`, `EXPENSE`, `EQUITY`), `subtype` (`BANK`, `UPI`, `CASH`, `CREDIT_CARD`, `LOAN`, `IOU`, `OTHER`), `currency` (`INR`), `opening_balance_paise` (`BIGINT`), plus sync columns
- `ledger_entries`: `id`, `tx_group_id`, `account_id`, `debit_paise` (`BIGINT`), `credit_paise` (`BIGINT`), `merchant_normalized`, `memo`, `source_type` (`MANUAL`, `EMAIL`, `SMS`, `NOTIFICATION`, `SHORTCUT`, `PDF`, `CSV`), `source_hash`, `is_triaged`, `contact_id`, `occurred_at_ms`, plus sync columns
- `ledger_categorization_rules`: `id`, `match_pattern`, `normalized_merchant`, `target_expense_account_id`, `priority`, plus sync columns
- `budgets`: `id`, `expense_account_id`, `month_key` (`YYYY-MM`), `limit_paise` (`BIGINT`), `rollover_enabled`, plus sync columns
- `credit_cards`: `id`, `account_id`, `credit_limit_paise`, `statement_day`, `due_day`, `last_billed_paise`, plus sync columns
- `loans_emis`: `id`, `account_id`, `lender_name`, `principal_paise`, `emi_paise`, `remaining_months`, `due_day`, plus sync columns
- `subscriptions`: `id`, `name`, `amount_paise`, `cadence` (`MONTHLY`, `YEARLY`, `CUSTOM`), `next_debit_at_ms`, `account_id`, `is_active`, plus sync columns

---

## 6. Productivity, Calendar, Goals, Habits & Focus
- `projects`: `id`, `title`, `description`, `status` (`ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED`), `deadline_ms`, `color`, plus sync columns
- `tasks`: `id`, `project_id`, `parent_task_id`, `title`, `description_md`, `status` (`TODO`, `IN_PROGRESS`, `WAITING`, `DONE`, `CANCELLED`), `priority` (`P1`–`P4`), `due_at_ms`, `scheduled_at_ms`, `estimated_mins`, `recurrence_rule`, `is_blocking`, `blocked_by_task_id`, `tags_json`, plus sync columns
- `calendar_events`: `id`, `title`, `description_md`, `start_at_ms`, `end_at_ms`, `is_all_day`, `location`, `meeting_url`, `recurrence_rule`, `is_blocking`, `linked_task_id`, `color`, plus sync columns
- `goals`: `id`, `life_area`, `title`, `why_text`, `anti_goals_text`, `tracking_mode` (`MILESTONE`, `METRIC`, `HABIT`), `current_value`, `target_value`, `unit`, `horizon` (`QUARTERLY`, `YEARLY`, `CUSTOM`), `deadline_ms`, plus sync columns
- `habits` & `habit_checkins`: `cadence` (`DAILY`, `WEEKLY`, `WEEKDAYS`, `QUIT`), `routine_slot` (`MORNING`, `AFTERNOON`, `EVENING`, `ANY`), `target_count`, `unit`, `grace_days`; check-in `status` (`DONE`, `SKIPPED_GRACE`, `MISSED`, `RELAPSE`), `value`, `trigger_note`
- `reset_arcs`: `id`, `title`, `duration_days` (`30`, `66`, `90`), `started_at_ms`, `daily_quests_json`, `cutoff_time_hhmm`, `hard_mode`, `status` (`ACTIVE`, `COMPLETED`, `ABANDONED`), plus sync columns
- `focus_sessions`: `id`, `task_id`, `project_id`, `mode` (`POMODORO`, `CUSTOM`, `STOPWATCH`), `planned_mins`, `actual_secs`, `strict_lock`, `started_at_ms`, `ended_at_ms`, plus sync columns
- `app_blocker_rules`: `id`, `rule_type` (`ALLOWLIST`, `WEEKLY_GRACE`, `REELS_LIMIT`, `NSFW_SHIELD`), `config_json`, `grace_remaining_secs`, `earn_to_unlock_required`, `cooldown_unlock_at_ms`, plus sync columns

---

## 7. Knowledge Base & Daily Journal
- `folders`: `id`, `parent_folder_id`, `name`, `sort_order`, plus sync columns
- `notes`: `id`, `folder_id`, `note_kind` (`NOTE`, `BOOKMARK`, `JOURNAL`), `title`, `body_markdown`, `status` (`INBOX`, `IN_PROGRESS`, `REFERENCE`, `ARCHIVED`), `properties_json`, `tags_json`, `pinned`, `source_url`, `reading_status` (`TO_READ`, `IN_PROGRESS`, `DONE`), `entry_date_key` (`YYYY-MM-DD` for journals), `mood_score`, `energy_score`, `is_encrypted`, plus sync columns
- `note_links`: `id`, `source_note_id`, `target_note_id`, `section_anchor`, plus sync columns
- `note_versions`: `id`, `note_id`, `body_markdown`, `snapshot_at_ms`, plus sync columns

---

## 8. Health & Fitness
- `exercises`: `id`, `name`, `primary_muscle`, `secondary_muscles_json`, `equipment`, `instructions`, `is_custom`, plus sync columns (pre-seeded from `free-exercise-db`)
- `workouts` & `workout_sets`: `workout_id`, `split_name`, `started_at_ms`, `ended_at_ms`; sets with `exercise_id`, `set_type` (`WARMUP`, `WORKING`, `DROP`, `FAILURE`), `reps`, `weight_grams`, `rpe`, `is_pr`
- `foods` & `saved_meals`: `id`, `name`, `source_db` (`IFCT`, `USDA`, `CUSTOM`), `serving_grams`, `calories_kcal`, `protein_g`, `carbs_g`, `fat_g`; `saved_meals` stores 1-tap meal combos
- `nutrition_logs`: `id`, `meal_type`, `food_id`, `saved_meal_id`, `servings`, `calories_kcal`, `protein_g`, `carbs_g`, `fat_g`, `logged_at_ms`, plus sync columns
- `hydration_logs`: `id`, `amount_ml`, `logged_at_ms`, plus sync columns
- `sleep_logs`: `id`, `sleep_date_key`, `bedtime_ms`, `wake_time_ms`, `duration_mins`, `morning_checkin` (`REFRESHED`, `OKAY`, `GROGGY`), `woke_mid_night`, `sleep_score` (`0`–`100`), plus sync columns
- `body_metrics`: `id`, `weight_grams`, `measurements_json`, `progress_photo_enc_ref`, `recorded_at_ms`, plus sync columns
- `supplements_meds`: `id`, `name`, `dosage`, `schedule_hhmm`, `is_blocking`, `last_taken_at_ms`, plus sync columns

---

## 9. Job CRM, Email Tracker, Personal CRM & Reviews
- `job_applications`: `id`, `company`, `role_title`, `stage` (`WISHLIST`, `APPLIED`, `OA`, `INTERVIEW`, `OFFER`, `REJECTED`, `GHOSTED`), `ctc_inr_paise`, `source`, `job_url`, `jd_snapshot`, `resume_vault_item_id`, `interview_notes_md`, `next_followup_at_ms`, plus sync columns
- `email_reminders`: `id`, `transport_mode` (`IMAP_GMAIL`, `CUSTOM_DOMAIN_SMTP`, `MANUAL_REMINDER`), `subject`, `recipient_ref`, `job_app_id`, `contact_id`, `tracked_pixel_id`, `opened_at_ms`, `remind_at_ms`, `status` (`WAITING`, `RESOLVED`, `DUE`, `DISMISSED`), plus sync columns
- `contacts` & `contact_interactions`: `id`, `name`, `phone`, `email`, `social_url`, `relationship_tag`, `company`, `birthday_mmdd`, `keep_in_touch_days`, `notes_md`; interactions with `contact_id`, `channel`, `summary`, `occurred_at_ms`, plus sync columns
- `review_snapshots`: `id`, `period_type` (`WEEKLY`, `MONTHLY`, `YEARLY`), `period_key`, `metrics_json`, `reflection_note_id`, plus sync columns

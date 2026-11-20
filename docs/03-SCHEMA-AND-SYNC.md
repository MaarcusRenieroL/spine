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
The generated tables currently registered are:

`universal_inbox_items`, `entity_links`, `automation_rules`, `blocking_alerts`.

Their columns come from `EntitySpec.columns`:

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
  `linked_task_id`, `linked_project_id`, `started_at_ms`, `ended_at_ms`, `notes`
- **app_blocker_rules:** `rule_type`, `name`, `is_enabled`, `package_or_domain`,
  `daily_cap_mins`, `weekly_grace_mins`, `used_grace_mins`,
  `earn_to_unlock_enabled`, `earn_habit_ids` (JSON), `reels_blocked_today`,
  `nsfw_keywords` (JSON), `anti_tamper_lock_until_ms`, `allowed_apps` (JSON)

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

The finance, tasks, calendar, goals, habits, focus, knowledge, health, career,
comms, contacts and reviews tables described in the PRD do **not** exist yet.
They are added by declaring an `EntitySpec` when their module slice is built.

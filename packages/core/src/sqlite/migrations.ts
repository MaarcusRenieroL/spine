import { buildEntityTableDdl } from "@spine/types";
import type { LocalSqliteExecutor } from "./executor.js";

const LOCAL_MIGRATION_001 = `
CREATE TABLE IF NOT EXISTS _local_migrations (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  applied_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS local_sync_outbox (
  mutation_id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  op TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  base_version INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_local_outbox_created
  ON local_sync_outbox(created_at_ms);

CREATE INDEX IF NOT EXISTS idx_local_outbox_entity
  ON local_sync_outbox(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS universal_inbox_items (
  id TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  raw_text TEXT,
  url TEXT,
  media_ref TEXT,
  triaged_to_type TEXT,
  triaged_to_id TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  version INTEGER NOT NULL DEFAULT 0,
  server_seq INTEGER
);

CREATE INDEX IF NOT EXISTS idx_local_inbox_status_updated
  ON universal_inbox_items(status, updated_at_ms);

CREATE VIRTUAL TABLE IF NOT EXISTS local_search_fts USING fts5(
  entity_type UNINDEXED,
  entity_id UNINDEXED,
  title,
  body,
  tokenize='unicode61'
);
`;

const LOCAL_MIGRATION_002 = `
CREATE TABLE IF NOT EXISTS entity_links (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation_label TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  version INTEGER NOT NULL DEFAULT 0,
  server_seq INTEGER
);

CREATE INDEX IF NOT EXISTS idx_local_entity_links_source
  ON entity_links(source_type, source_id);

CREATE INDEX IF NOT EXISTS idx_local_entity_links_target
  ON entity_links(target_type, target_id);

CREATE TABLE IF NOT EXISTS automation_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  trigger_event TEXT NOT NULL,
  condition_json TEXT NOT NULL,
  action_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  version INTEGER NOT NULL DEFAULT 0,
  server_seq INTEGER
);

CREATE INDEX IF NOT EXISTS idx_local_automation_rules_trigger
  ON automation_rules(trigger_event, is_enabled);

CREATE TABLE IF NOT EXISTS automation_runs (
  id TEXT PRIMARY KEY,
  rule_id TEXT NOT NULL,
  trigger_event TEXT NOT NULL,
  status TEXT NOT NULL,
  executed_at_ms INTEGER NOT NULL,
  error_text TEXT
);

CREATE INDEX IF NOT EXISTS idx_local_automation_runs_executed
  ON automation_runs(executed_at_ms DESC);
`;

const LOCAL_MIGRATION_003 = `
CREATE TABLE IF NOT EXISTS blocking_alerts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL,
  required_action_type TEXT NOT NULL,
  required_entity_type TEXT,
  required_entity_id TEXT,
  snooze_count INTEGER NOT NULL DEFAULT 0,
  max_snoozes INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  triggered_at_ms INTEGER NOT NULL,
  snoozed_until_ms INTEGER,
  resolved_at_ms INTEGER,
  override_reason TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  version INTEGER NOT NULL DEFAULT 0,
  server_seq INTEGER
);

CREATE INDEX IF NOT EXISTS idx_local_blocking_alerts_status
  ON blocking_alerts(status, severity, triggered_at_ms);
`;

const LOCAL_MIGRATION_004 = `
ALTER TABLE local_sync_outbox ADD COLUMN base_payload_json TEXT;
ALTER TABLE local_sync_outbox ADD COLUMN dead_lettered_at_ms INTEGER;

CREATE TABLE IF NOT EXISTS sync_conflicts (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  local_value_json TEXT,
  server_value_json TEXT,
  server_version INTEGER,
  detected_at_ms INTEGER NOT NULL,
  resolved_at_ms INTEGER,
  resolution TEXT
);

CREATE INDEX IF NOT EXISTS idx_sync_conflicts_pending
  ON sync_conflicts(resolved_at_ms);
`;

const LOCAL_MIGRATION_005 = `
CREATE INDEX IF NOT EXISTS idx_notes_folder_updated ON notes(folder_id, updated_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_notes_status_updated ON notes(status_id, updated_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_note_versions_note ON note_versions(note_id, captured_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_journal_entries_date ON journal_entries(entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_bookmarks_status_resurface ON bookmarks(status, next_resurface_date);
CREATE INDEX IF NOT EXISTS idx_workout_sets_workout_ex ON workout_sets(workout_id, exercise_name);
CREATE INDEX IF NOT EXISTS idx_nutrition_logs_date ON nutrition_logs(log_date);
CREATE INDEX IF NOT EXISTS idx_hydration_logs_date ON hydration_logs(log_date, logged_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_sleep_logs_date ON sleep_logs(sleep_date DESC);
CREATE INDEX IF NOT EXISTS idx_body_metrics_date ON body_metrics(metric_date DESC);
CREATE INDEX IF NOT EXISTS idx_job_apps_stage_updated ON job_apps(stage, updated_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_email_reminders_status_sent ON email_reminders(status, sent_date);
CREATE INDEX IF NOT EXISTS idx_contact_interactions_contact ON contact_interactions(contact_id, interaction_date DESC);
`;

async function applyLocalMigration(
  executor: LocalSqliteExecutor,
  name: string,
  sql: string,
): Promise<void> {
  const existing = await executor.get<{ name: string }>(
    "SELECT name FROM _local_migrations WHERE name = ?",
    [name],
  );
  if (existing) return;

  await executor.exec(sql);
  await executor.run("INSERT INTO _local_migrations (name, applied_at_ms) VALUES (?, ?)", [
    name,
    Date.now(),
  ]);
}

async function ensureAppBlockerLockdownColumns(executor: LocalSqliteExecutor): Promise<void> {
  const existing = await executor.get<{ name: string }>(
    "SELECT name FROM _local_migrations WHERE name = ?",
    ["006_app_blocker_lockdown_columns"],
  );
  if (existing) return;

  const cols = await executor.all<{ name: string }>("PRAGMA table_info(app_blocker_rules);");
  const colNames = new Set(cols.map((c) => c.name));

  const additions: Array<[string, string]> = [
    ["full_phone_lockdown", "INTEGER NOT NULL DEFAULT 0"],
    ["lockdown_until_ms", "INTEGER"],
    ["lockdown_schedule_start_hhmm", "TEXT"],
    ["lockdown_schedule_end_hhmm", "TEXT"],
  ];

  for (const [col, def] of additions) {
    if (!colNames.has(col)) {
      await executor.exec(`ALTER TABLE app_blocker_rules ADD COLUMN ${col} ${def};`);
    }
  }

  await executor.run("INSERT INTO _local_migrations (name, applied_at_ms) VALUES (?, ?)", [
    "006_app_blocker_lockdown_columns",
    Date.now(),
  ]);
}

export async function initLocalDatabase(executor: LocalSqliteExecutor): Promise<void> {
  await executor.exec("PRAGMA journal_mode = WAL;");
  await executor.exec("PRAGMA foreign_keys = ON;");
  await executor.exec("PRAGMA busy_timeout = 5000;");
  await executor.exec("PRAGMA synchronous = NORMAL;");
  await executor.exec("PRAGMA cache_size = -8000;");
  await executor.exec("PRAGMA temp_store = MEMORY;");
  await executor.exec(`
    CREATE TABLE IF NOT EXISTS _local_migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at_ms INTEGER NOT NULL
    );
  `);

  await applyLocalMigration(executor, "001_local_sync_core", LOCAL_MIGRATION_001);
  await applyLocalMigration(executor, "002_links_and_automations", LOCAL_MIGRATION_002);
  await applyLocalMigration(executor, "003_blocking_alerts", LOCAL_MIGRATION_003);
  await applyLocalMigration(executor, "004_sync_merge_and_dead_letter", LOCAL_MIGRATION_004);

  // Bootstrap tables for every registered entity. `IF NOT EXISTS` keeps this
  // idempotent alongside the hand-written early migrations.
  await executor.exec(buildEntityTableDdl("sqlite", "local"));
  await applyLocalMigration(executor, "005_domain_query_indexes", LOCAL_MIGRATION_005);
  await ensureAppBlockerLockdownColumns(executor);
}

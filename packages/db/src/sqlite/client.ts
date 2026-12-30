import { createRequire } from "node:module";
import type { DatabaseSync } from "node:sqlite";
import { buildEntityTableDdl } from "@spine/types";

const require = createRequire(import.meta.url);
const { DatabaseSync: DatabaseSyncCtor } = require("node:sqlite") as typeof import("node:sqlite");

export function openSqliteDb(dbPath: string): DatabaseSync {
  const db = new DatabaseSyncCtor(dbPath);
  if (dbPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA synchronous = NORMAL;");
  return db;
}

const SQLITE_MIGRATION_001 = `
CREATE TABLE IF NOT EXISTS _spine_migrations (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  applied_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  two_factor_enabled INTEGER NOT NULL DEFAULT 0,
  biometric_enabled INTEGER NOT NULL DEFAULT 1,
  enabled_modules_json TEXT NOT NULL,
  appearance_theme TEXT NOT NULL DEFAULT 'light',
  recovery_key_hash TEXT NOT NULL,
  singleton_lock INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK (singleton_lock = 1),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  password_hash TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE(provider_id, account_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  previous_refresh_token_hash TEXT,
  expires_at_ms INTEGER NOT NULL,
  revoked_at_ms INTEGER,
  ip_address TEXT,
  user_agent TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_family ON sessions(family_id);
CREATE INDEX IF NOT EXISTS idx_sessions_refresh_hash ON sessions(refresh_token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_prev_refresh_hash ON sessions(previous_refresh_token_hash);

CREATE TABLE IF NOT EXISTS two_factors (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  secret_enc_json TEXT NOT NULL,
  backup_codes_json TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS verifications (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value_hash TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_verifications_identifier ON verifications(identifier);
`;

const SQLITE_MIGRATION_002 = `
CREATE TABLE IF NOT EXISTS sync_sequences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS processed_mutations (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mutation_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  result_status TEXT NOT NULL,
  server_version INTEGER,
  server_seq INTEGER,
  processed_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, mutation_id)
);

CREATE TABLE IF NOT EXISTS universal_inbox_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
  version INTEGER NOT NULL DEFAULT 1,
  server_seq INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_universal_inbox_items_user_seq
  ON universal_inbox_items(user_id, server_seq);
`;

const SQLITE_MIGRATION_003 = `
CREATE TABLE IF NOT EXISTS vault_keys (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  bundle_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
`;

const SQLITE_MIGRATION_004 = `
CREATE TABLE IF NOT EXISTS entity_links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation_label TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  version INTEGER NOT NULL DEFAULT 1,
  server_seq INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entity_links_user_seq
  ON entity_links(user_id, server_seq);

CREATE TABLE IF NOT EXISTS automation_rules (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  trigger_event TEXT NOT NULL,
  condition_json TEXT NOT NULL,
  action_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  version INTEGER NOT NULL DEFAULT 1,
  server_seq INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_automation_rules_user_seq
  ON automation_rules(user_id, server_seq);
`;

const SQLITE_MIGRATION_005 = `
CREATE TABLE IF NOT EXISTS blocking_alerts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
  version INTEGER NOT NULL DEFAULT 1,
  server_seq INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_blocking_alerts_user_seq
  ON blocking_alerts(user_id, server_seq);
`;

function ensureSqliteVaultKeyRevisionColumn(db: DatabaseSync): void {
  const columns = db.prepare("PRAGMA table_info(vault_keys)").all() as Array<{
    name?: unknown;
  }>;
  if (columns.some((column) => column.name === "revision")) return;
  db.exec("ALTER TABLE vault_keys ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;");
}

function applySqliteMigration(db: DatabaseSync, name: string, sql: string): void {
  db.exec(sql);
  const existing = db.prepare("SELECT 1 FROM _spine_migrations WHERE name = ?").get(name);
  if (!existing) {
    db.prepare("INSERT INTO _spine_migrations (name, applied_at_ms) VALUES (?, ?)").run(
      name,
      Date.now(),
    );
  }
}

const SQLITE_MIGRATION_007 = `
CREATE TABLE IF NOT EXISTS gmail_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT,
  refresh_token_encrypted_json TEXT NOT NULL,
  query TEXT NOT NULL,
  last_synced_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
`;

const SQLITE_MIGRATION_008 = `
CREATE TABLE IF NOT EXISTS gcal_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT,
  refresh_token_encrypted_json TEXT NOT NULL,
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  sync_token TEXT,
  last_synced_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
`;

function ensureSqliteGmailPurposeColumn(db: DatabaseSync): void {
  const columns = db.prepare("PRAGMA table_info(gmail_connections)").all() as Array<{
    name?: string;
  }>;
  if (columns.some((col) => col.name === "purpose")) return;

  db.exec(`
    CREATE TABLE gmail_connections_new (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL DEFAULT 'finance',
      email TEXT,
      refresh_token_encrypted_json TEXT NOT NULL,
      query TEXT NOT NULL,
      last_synced_at_ms INTEGER,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      PRIMARY KEY (user_id, purpose)
    );
    INSERT INTO gmail_connections_new (
      user_id, purpose, email, refresh_token_encrypted_json, query,
      last_synced_at_ms, created_at_ms, updated_at_ms
    )
    SELECT
      user_id, 'finance', email, refresh_token_encrypted_json, query,
      last_synced_at_ms, created_at_ms, updated_at_ms
    FROM gmail_connections;
    DROP TABLE gmail_connections;
    ALTER TABLE gmail_connections_new RENAME TO gmail_connections;
  `);
}

function ensureSqliteLockdownTotpAndIndexes(db: DatabaseSync): void {
  const tfCols = db.prepare("PRAGMA table_info(two_factors)").all() as Array<{ name?: string }>;
  if (!tfCols.some((c) => c.name === "last_used_totp_step")) {
    db.exec("ALTER TABLE two_factors ADD COLUMN last_used_totp_step INTEGER;");
  }

  const blockerCols = db.prepare("PRAGMA table_info(app_blocker_rules)").all() as Array<{
    name?: string;
  }>;
  const blockerNames = new Set(blockerCols.map((c) => c.name));
  const additions: Array<[string, string]> = [
    ["full_phone_lockdown", "INTEGER NOT NULL DEFAULT 0"],
    ["lockdown_until_ms", "INTEGER"],
    ["lockdown_schedule_start_hhmm", "TEXT"],
    ["lockdown_schedule_end_hhmm", "TEXT"],
  ];
  for (const [col, def] of additions) {
    if (!blockerNames.has(col)) {
      db.exec(`ALTER TABLE app_blocker_rules ADD COLUMN ${col} ${def};`);
    }
  }

  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_ledger_entries_user_dedup ON ledger_entries(user_id, deduplication_hash);",
  );
}

export function runSqliteMigrations(db: DatabaseSync): void {
  applySqliteMigration(db, "001_auth_settings", SQLITE_MIGRATION_001);
  applySqliteMigration(db, "002_sync_engine", SQLITE_MIGRATION_002);
  applySqliteMigration(db, "003_vault_keys", SQLITE_MIGRATION_003);
  applySqliteMigration(db, "004_links_and_automations", SQLITE_MIGRATION_004);
  applySqliteMigration(db, "005_blocking_alerts", SQLITE_MIGRATION_005);
  ensureSqliteVaultKeyRevisionColumn(db);
  applySqliteMigration(db, "006_vault_key_revisions", "SELECT 1;");
  applySqliteMigration(db, "007_gmail_connections", SQLITE_MIGRATION_007);
  applySqliteMigration(db, "008_gcal_connections", SQLITE_MIGRATION_008);
  ensureSqliteGmailPurposeColumn(db);
  applySqliteMigration(db, "009_gmail_connections_purpose", "SELECT 1;");
  db.exec(buildEntityTableDdl("sqlite", "server"));
  ensureSqliteLockdownTotpAndIndexes(db);
  applySqliteMigration(db, "010_lockdown_totp_and_dedup_index", "SELECT 1;");
}

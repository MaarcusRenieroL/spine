import { buildEntityTableDdl } from "@spine/types";
import { Pool } from "pg";

export function openPgPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

const PG_MIGRATION_001 = `
CREATE TABLE IF NOT EXISTS _spine_migrations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  applied_at_ms BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  biometric_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  enabled_modules_json TEXT NOT NULL,
  appearance_theme TEXT NOT NULL DEFAULT 'light',
  recovery_key_hash TEXT NOT NULL,
  singleton_lock INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK (singleton_lock = 1),
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  password_hash TEXT,
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL,
  UNIQUE(provider_id, account_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  previous_refresh_token_hash TEXT,
  expires_at_ms BIGINT NOT NULL,
  revoked_at_ms BIGINT,
  ip_address TEXT,
  user_agent TEXT,
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL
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
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS verifications (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value_hash TEXT NOT NULL,
  expires_at_ms BIGINT NOT NULL,
  created_at_ms BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_verifications_identifier ON verifications(identifier);
`;

const PG_MIGRATION_002 = `
CREATE TABLE IF NOT EXISTS sync_sequences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seq BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS processed_mutations (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mutation_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  result_status TEXT NOT NULL,
  server_version INTEGER,
  server_seq BIGINT,
  processed_at_ms BIGINT NOT NULL,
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
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL,
  deleted_at_ms BIGINT,
  version INTEGER NOT NULL DEFAULT 1,
  server_seq BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_universal_inbox_items_user_seq
  ON universal_inbox_items(user_id, server_seq);
`;

const PG_MIGRATION_003 = `
CREATE TABLE IF NOT EXISTS vault_keys (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  bundle_json TEXT NOT NULL,
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL
);
`;

const PG_MIGRATION_004 = `
CREATE TABLE IF NOT EXISTS entity_links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation_label TEXT,
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL,
  deleted_at_ms BIGINT,
  version INTEGER NOT NULL DEFAULT 1,
  server_seq BIGINT NOT NULL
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
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL,
  deleted_at_ms BIGINT,
  version INTEGER NOT NULL DEFAULT 1,
  server_seq BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_automation_rules_user_seq
  ON automation_rules(user_id, server_seq);
`;

const PG_MIGRATION_005 = `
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
  triggered_at_ms BIGINT NOT NULL,
  snoozed_until_ms BIGINT,
  resolved_at_ms BIGINT,
  override_reason TEXT,
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL,
  deleted_at_ms BIGINT,
  version INTEGER NOT NULL DEFAULT 1,
  server_seq BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_blocking_alerts_user_seq
  ON blocking_alerts(user_id, server_seq);
`;

const PG_MIGRATION_006 = `
ALTER TABLE vault_keys
  ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 0;
`;

const PG_MIGRATION_007 = `
CREATE TABLE IF NOT EXISTS gmail_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT,
  refresh_token_encrypted_json TEXT NOT NULL,
  query TEXT NOT NULL,
  last_synced_at_ms BIGINT,
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL
);
`;

const PG_MIGRATION_008 = `
CREATE TABLE IF NOT EXISTS gcal_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT,
  refresh_token_encrypted_json TEXT NOT NULL,
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  sync_token TEXT,
  last_synced_at_ms BIGINT,
  created_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL
);
`;

const PG_MIGRATION_009 = `
ALTER TABLE gmail_connections
  ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'finance';
ALTER TABLE gmail_connections
  DROP CONSTRAINT IF EXISTS gmail_connections_pkey;
ALTER TABLE gmail_connections
  ADD PRIMARY KEY (user_id, purpose);
`;

const PG_MIGRATION_010_POST_ENTITY = `
ALTER TABLE two_factors
  ADD COLUMN IF NOT EXISTS last_used_totp_step BIGINT;
ALTER TABLE app_blocker_rules
  ADD COLUMN IF NOT EXISTS full_phone_lockdown INTEGER NOT NULL DEFAULT 0;
ALTER TABLE app_blocker_rules
  ADD COLUMN IF NOT EXISTS lockdown_until_ms BIGINT;
ALTER TABLE app_blocker_rules
  ADD COLUMN IF NOT EXISTS lockdown_schedule_start_hhmm TEXT;
ALTER TABLE app_blocker_rules
  ADD COLUMN IF NOT EXISTS lockdown_schedule_end_hhmm TEXT;
CREATE INDEX IF NOT EXISTS idx_ledger_entries_user_dedup
  ON ledger_entries(user_id, deduplication_hash);
`;

export async function runPgMigrations(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const migrations: ReadonlyArray<[string, string]> = [
      ["001_auth_settings", PG_MIGRATION_001],
      ["002_sync_engine", PG_MIGRATION_002],
      ["003_vault_keys", PG_MIGRATION_003],
      ["004_links_and_automations", PG_MIGRATION_004],
      ["005_blocking_alerts", PG_MIGRATION_005],
      ["006_vault_key_revisions", PG_MIGRATION_006],
      ["007_gmail_connections", PG_MIGRATION_007],
      ["008_gcal_connections", PG_MIGRATION_008],
      ["009_gmail_connections_purpose", PG_MIGRATION_009],
    ];
    for (const [name, sql] of migrations) {
      await client.query(sql);
      const existing = await client.query("SELECT 1 FROM _spine_migrations WHERE name = $1", [
        name,
      ]);
      if (existing.rowCount === 0) {
        await client.query("INSERT INTO _spine_migrations (name, applied_at_ms) VALUES ($1, $2)", [
          name,
          Date.now(),
        ]);
      }
    }
    await client.query(buildEntityTableDdl("pg", "server"));
    await client.query(PG_MIGRATION_010_POST_ENTITY);
    const m10 = await client.query("SELECT 1 FROM _spine_migrations WHERE name = $1", [
      "010_lockdown_totp_and_dedup_index",
    ]);
    if (m10.rowCount === 0) {
      await client.query("INSERT INTO _spine_migrations (name, applied_at_ms) VALUES ($1, $2)", [
        "010_lockdown_totp_and_dedup_index",
        Date.now(),
      ]);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

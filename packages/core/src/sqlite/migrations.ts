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

export async function initLocalDatabase(executor: LocalSqliteExecutor): Promise<void> {
  await executor.exec("PRAGMA journal_mode = WAL;");
  await executor.exec("PRAGMA foreign_keys = ON;");
  await executor.exec("PRAGMA busy_timeout = 5000;");
  await executor.exec("PRAGMA synchronous = NORMAL;");

  await executor.exec(LOCAL_MIGRATION_001);
  const existing = await executor.get<{ name: string }>(
    "SELECT name FROM _local_migrations WHERE name = ?",
    ["001_local_sync_core"],
  );
  if (!existing) {
    await executor.run("INSERT INTO _local_migrations (name, applied_at_ms) VALUES (?, ?)", [
      "001_local_sync_core",
      Date.now(),
    ]);
  }
}

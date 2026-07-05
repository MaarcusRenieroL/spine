import { bigint, integer, pgTable, text } from "drizzle-orm/pg-core";
import { integer as sqliteInt, sqliteTable, text as sqliteText } from "drizzle-orm/sqlite-core";

export const syncColumnsSqlite = {
  id: sqliteText("id").primaryKey(),
  created_at_ms: sqliteInt("created_at_ms").notNull(),
  updated_at_ms: sqliteInt("updated_at_ms").notNull(),
  deleted_at_ms: sqliteInt("deleted_at_ms"),
  version: sqliteInt("version").notNull().default(1),
  server_seq: sqliteInt("server_seq"),
};

export const localSyncOutboxSqlite = sqliteTable("local_sync_outbox", {
  mutation_id: sqliteText("mutation_id").primaryKey(),
  entity_type: sqliteText("entity_type").notNull(),
  entity_id: sqliteText("entity_id").notNull(),
  op: sqliteText("op").notNull(),
  payload_json: sqliteText("payload_json").notNull(),
  base_version: sqliteInt("base_version").notNull(),
  created_at_ms: sqliteInt("created_at_ms").notNull(),
  retry_count: sqliteInt("retry_count").notNull().default(0),
  last_error: sqliteText("last_error"),
});

export const syncColumnsPg = {
  id: text("id").primaryKey(),
  created_at_ms: bigint("created_at_ms", { mode: "number" }).notNull(),
  updated_at_ms: bigint("updated_at_ms", { mode: "number" }).notNull(),
  deleted_at_ms: bigint("deleted_at_ms", { mode: "number" }),
  version: integer("version").notNull().default(1),
  server_seq: bigint("server_seq", { mode: "number" }),
};

export const processedMutationsPg = pgTable("processed_mutations", {
  mutation_id: text("mutation_id").primaryKey(),
  user_id: text("user_id").notNull(),
  entity_type: text("entity_type").notNull(),
  entity_id: text("entity_id").notNull(),
  server_seq: bigint("server_seq", { mode: "number" }).notNull(),
  processed_at_ms: bigint("processed_at_ms", { mode: "number" }).notNull(),
});

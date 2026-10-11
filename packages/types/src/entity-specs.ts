import type { z } from "zod";
import {
  AutomationRulePayloadSchema,
  BlockingAlertPayloadSchema,
  EntityLinkPayloadSchema,
} from "./backbone.js";
import type { SyncEntityType } from "./entity-types.js";
import { UniversalInboxPayloadSchema } from "./sync.js";
import { VaultItemHistoryPayloadSchema, VaultItemPayloadSchema } from "./vault.js";

export type EntityColumnType = "text" | "integer" | "boolean" | "timestamp";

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
  },
  pg: {
    text: "TEXT",
    integer: "INTEGER",
    boolean: "INTEGER",
    timestamp: "BIGINT",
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

import { type SyncColumns, type SyncEntityType, UniversalInboxPayloadSchema } from "@spine/types";
import type { SqliteParam } from "./executor.js";

export interface LocalSearchDocument {
  title: string;
  body: string;
}

export interface LocalEntityRecord extends SyncColumns {
  entity_type: SyncEntityType;
  payload: Record<string, unknown>;
}

export interface LocalSyncTableSpec {
  entityType: SyncEntityType;
  tableName: string;
  domainColumns: readonly string[];
  validatePayload(payload: Record<string, unknown>): Record<string, SqliteParam>;
  rowToPayload(row: Record<string, unknown>): Record<string, unknown>;
  toSearchDocument(payload: Record<string, unknown>): LocalSearchDocument;
}

const universalInboxSpec: LocalSyncTableSpec = {
  entityType: "universal_inbox_item",
  tableName: "universal_inbox_items",
  domainColumns: [
    "content_type",
    "raw_text",
    "url",
    "media_ref",
    "triaged_to_type",
    "triaged_to_id",
    "status",
  ],
  validatePayload(payload) {
    const parsed = UniversalInboxPayloadSchema.parse(payload);
    return {
      content_type: parsed.content_type,
      raw_text: parsed.raw_text,
      url: parsed.url,
      media_ref: parsed.media_ref,
      triaged_to_type: parsed.triaged_to_type,
      triaged_to_id: parsed.triaged_to_id,
      status: parsed.status,
    };
  },
  rowToPayload(row) {
    return {
      content_type: String(row.content_type),
      raw_text: row.raw_text === null || row.raw_text === undefined ? null : String(row.raw_text),
      url: row.url === null || row.url === undefined ? null : String(row.url),
      media_ref:
        row.media_ref === null || row.media_ref === undefined ? null : String(row.media_ref),
      triaged_to_type:
        row.triaged_to_type === null || row.triaged_to_type === undefined
          ? null
          : String(row.triaged_to_type),
      triaged_to_id:
        row.triaged_to_id === null || row.triaged_to_id === undefined
          ? null
          : String(row.triaged_to_id),
      status: String(row.status),
    };
  },
  toSearchDocument(payload) {
    const url = typeof payload.url === "string" ? payload.url : "";
    const rawText = typeof payload.raw_text === "string" ? payload.raw_text : "";
    return { title: url, body: rawText };
  },
};

export const LOCAL_SYNC_REGISTRY: ReadonlyMap<SyncEntityType, LocalSyncTableSpec> = new Map([
  [universalInboxSpec.entityType, universalInboxSpec],
]);

export function getLocalSyncTableSpec(entityType: SyncEntityType): LocalSyncTableSpec {
  const spec = LOCAL_SYNC_REGISTRY.get(entityType);
  if (!spec) {
    throw new Error(`Unregistered local sync entity type: ${entityType}`);
  }
  return spec;
}

export function rowToLocalEntity(
  spec: LocalSyncTableSpec,
  row: Record<string, unknown>,
): LocalEntityRecord {
  return {
    entity_type: spec.entityType,
    id: String(row.id),
    created_at_ms: Number(row.created_at_ms),
    updated_at_ms: Number(row.updated_at_ms),
    deleted_at_ms:
      row.deleted_at_ms === null || row.deleted_at_ms === undefined
        ? null
        : Number(row.deleted_at_ms),
    version: Number(row.version),
    server_seq:
      row.server_seq === null || row.server_seq === undefined ? null : Number(row.server_seq),
    payload: spec.rowToPayload(row),
  };
}

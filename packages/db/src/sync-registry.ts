import { type SyncEntityType, type SyncRecord, UniversalInboxPayloadSchema } from "@spine/types";

export type SqlValue = string | number | null;

export interface ServerSyncTableSpec {
  entityType: SyncEntityType;
  tableName: string;
  domainColumns: readonly string[];
  validatePayload(
    payload: Record<string, unknown>,
  ): { ok: true; values: Record<string, SqlValue> } | { ok: false; error: string };
  rowToPayload(row: Record<string, unknown>): Record<string, unknown>;
}

const universalInboxSpec: ServerSyncTableSpec = {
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
    const parsed = UniversalInboxPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid payload" };
    }
    return {
      ok: true,
      values: {
        content_type: parsed.data.content_type,
        raw_text: parsed.data.raw_text,
        url: parsed.data.url,
        media_ref: parsed.data.media_ref,
        triaged_to_type: parsed.data.triaged_to_type,
        triaged_to_id: parsed.data.triaged_to_id,
        status: parsed.data.status,
      },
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
};

export const SERVER_SYNC_REGISTRY: ReadonlyMap<SyncEntityType, ServerSyncTableSpec> = new Map([
  [universalInboxSpec.entityType, universalInboxSpec],
]);

export function getServerSyncTableSpec(
  entityType: SyncEntityType,
): ServerSyncTableSpec | undefined {
  return SERVER_SYNC_REGISTRY.get(entityType);
}

export function rowToSyncRecord(
  spec: ServerSyncTableSpec,
  row: Record<string, unknown>,
): SyncRecord {
  return {
    entity_type: spec.entityType,
    entity_id: String(row.id),
    version: Number(row.version),
    server_seq: Number(row.server_seq),
    created_at_ms: Number(row.created_at_ms),
    updated_at_ms: Number(row.updated_at_ms),
    deleted_at_ms:
      row.deleted_at_ms === null || row.deleted_at_ms === undefined
        ? null
        : Number(row.deleted_at_ms),
    payload: spec.rowToPayload(row),
  };
}

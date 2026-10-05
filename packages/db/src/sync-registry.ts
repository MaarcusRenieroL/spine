import {
  type EntitySpec,
  type SyncEntityType,
  type SyncRecord,
  dbRowToPayload,
  entityDomainColumns,
  listEntitySpecs,
  payloadToDbValues,
} from "@spine/types";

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

function buildServerSpec(spec: EntitySpec): ServerSyncTableSpec {
  return {
    entityType: spec.type,
    tableName: spec.tableName,
    domainColumns: entityDomainColumns(spec),
    validatePayload(payload) {
      const parsed = spec.schema.safeParse(payload);
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues[0]?.message ?? `Invalid ${spec.type} payload`,
        };
      }
      return { ok: true, values: payloadToDbValues(spec, parsed.data as Record<string, unknown>) };
    },
    rowToPayload(row) {
      return dbRowToPayload(spec, row);
    },
  };
}

export const SERVER_SYNC_REGISTRY: ReadonlyMap<SyncEntityType, ServerSyncTableSpec> = new Map<
  SyncEntityType,
  ServerSyncTableSpec
>(listEntitySpecs().map((spec) => [spec.type, buildServerSpec(spec)]));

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

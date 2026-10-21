import {
  type EntitySpec,
  type SyncColumns,
  type SyncEntityType,
  buildSearchDocument,
  dbRowToPayload,
  entityDomainColumns,
  listEntitySpecs,
  payloadToDbValues,
} from "@spine/types";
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
  /** False for entities whose payload is encrypted and must stay out of FTS5. */
  searchable: boolean;
  parsePayload(payload: Record<string, unknown>): Record<string, unknown>;
  validatePayload(payload: Record<string, unknown>): Record<string, SqliteParam>;
  rowToPayload(row: Record<string, unknown>): Record<string, unknown>;
  toSearchDocument(payload: Record<string, unknown>): LocalSearchDocument;
}

function buildLocalSpec(spec: EntitySpec): LocalSyncTableSpec {
  return {
    entityType: spec.type,
    tableName: spec.tableName,
    domainColumns: entityDomainColumns(spec),
    searchable: Boolean(spec.search),
    parsePayload(payload) {
      return spec.schema.parse(payload) as Record<string, unknown>;
    },
    validatePayload(payload) {
      const parsed = spec.schema.parse(payload) as Record<string, unknown>;
      return payloadToDbValues(spec, parsed);
    },
    rowToPayload(row) {
      return dbRowToPayload(spec, row);
    },
    toSearchDocument(payload) {
      return buildSearchDocument(spec, payload);
    },
  };
}

export const LOCAL_SYNC_REGISTRY: ReadonlyMap<SyncEntityType, LocalSyncTableSpec> = new Map<
  SyncEntityType,
  LocalSyncTableSpec
>(listEntitySpecs().map((spec) => [spec.type, buildLocalSpec(spec)]));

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

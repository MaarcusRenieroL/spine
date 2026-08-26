import {
  AutomationRulePayloadSchema,
  EntityLinkPayloadSchema,
  type SyncEntityType,
  type SyncRecord,
  UniversalInboxPayloadSchema,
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

const entityLinkSpec: ServerSyncTableSpec = {
  entityType: "entity_link",
  tableName: "entity_links",
  domainColumns: ["source_type", "source_id", "target_type", "target_id", "relation_label"],
  validatePayload(payload) {
    const parsed = EntityLinkPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid entity_link payload" };
    }
    return {
      ok: true,
      values: {
        source_type: parsed.data.source_type,
        source_id: parsed.data.source_id,
        target_type: parsed.data.target_type,
        target_id: parsed.data.target_id,
        relation_label: parsed.data.relation_label,
      },
    };
  },
  rowToPayload(row) {
    return {
      source_type: String(row.source_type),
      source_id: String(row.source_id),
      target_type: String(row.target_type),
      target_id: String(row.target_id),
      relation_label:
        row.relation_label === null || row.relation_label === undefined
          ? null
          : String(row.relation_label),
    };
  },
};

const automationRuleSpec: ServerSyncTableSpec = {
  entityType: "automation_rule",
  tableName: "automation_rules",
  domainColumns: ["name", "is_enabled", "trigger_event", "condition_json", "action_json"],
  validatePayload(payload) {
    const parsed = AutomationRulePayloadSchema.safeParse(payload);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid automation_rule payload",
      };
    }
    return {
      ok: true,
      values: {
        name: parsed.data.name,
        is_enabled: parsed.data.is_enabled ? 1 : 0,
        trigger_event: parsed.data.trigger_event,
        condition_json: parsed.data.condition_json,
        action_json: parsed.data.action_json,
      },
    };
  },
  rowToPayload(row) {
    return {
      name: String(row.name),
      is_enabled: Boolean(row.is_enabled),
      trigger_event: String(row.trigger_event),
      condition_json: String(row.condition_json),
      action_json: String(row.action_json),
    };
  },
};

export const SERVER_SYNC_REGISTRY: ReadonlyMap<SyncEntityType, ServerSyncTableSpec> = new Map([
  [universalInboxSpec.entityType, universalInboxSpec],
  [entityLinkSpec.entityType, entityLinkSpec],
  [automationRuleSpec.entityType, automationRuleSpec],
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

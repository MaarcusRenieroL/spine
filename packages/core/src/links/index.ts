import type { EntityLinkPayload, EntityLinkRecord, SyncEntityType } from "@spine/types";
import type { LocalDatabase, LocalEntityRecord } from "../sqlite/index.js";

function toLinkRecord(entity: LocalEntityRecord): EntityLinkRecord {
  const p = entity.payload as unknown as EntityLinkPayload;
  return {
    id: entity.id,
    created_at_ms: entity.created_at_ms,
    updated_at_ms: entity.updated_at_ms,
    deleted_at_ms: entity.deleted_at_ms,
    version: entity.version,
    server_seq: entity.server_seq,
    source_type: p.source_type,
    source_id: p.source_id,
    target_type: p.target_type,
    target_id: p.target_id,
    relation_label: p.relation_label ?? null,
  };
}

export class EntityLinkService {
  constructor(private readonly db: LocalDatabase) {}

  async link(input: {
    source_type: SyncEntityType;
    source_id: string;
    target_type: SyncEntityType;
    target_id: string;
    relation_label?: string | null;
    nowMs?: number;
  }): Promise<EntityLinkRecord> {
    if (input.source_type === input.target_type && input.source_id === input.target_id) {
      throw new Error("Cannot link an entity to itself");
    }

    const relation = input.relation_label?.trim() || null;
    const existing = await this.db.executor.get<Record<string, unknown>>(
      `SELECT * FROM entity_links
       WHERE deleted_at_ms IS NULL
         AND source_type = ? AND source_id = ?
         AND target_type = ? AND target_id = ?
         AND ((relation_label IS NULL AND ? IS NULL) OR relation_label = ?)
       LIMIT 1`,
      [input.source_type, input.source_id, input.target_type, input.target_id, relation, relation],
    );
    if (existing) {
      return {
        id: String(existing.id),
        created_at_ms: Number(existing.created_at_ms),
        updated_at_ms: Number(existing.updated_at_ms),
        deleted_at_ms: null,
        version: Number(existing.version),
        server_seq:
          existing.server_seq === null || existing.server_seq === undefined
            ? null
            : Number(existing.server_seq),
        source_type: String(existing.source_type) as SyncEntityType,
        source_id: String(existing.source_id),
        target_type: String(existing.target_type) as SyncEntityType,
        target_id: String(existing.target_id),
        relation_label:
          existing.relation_label === null || existing.relation_label === undefined
            ? null
            : String(existing.relation_label),
      };
    }

    const saved = await this.db.upsertEntity(
      "entity_link",
      {
        source_type: input.source_type,
        source_id: input.source_id,
        target_type: input.target_type,
        target_id: input.target_id,
        relation_label: relation,
      },
      { nowMs: input.nowMs },
    );
    return toLinkRecord(saved);
  }

  async unlink(linkId: string, nowMs: number = Date.now()): Promise<boolean> {
    return this.db.deleteEntity("entity_link", linkId, nowMs);
  }

  async getLinksForEntity(
    entityType: SyncEntityType,
    entityId: string,
  ): Promise<{
    outgoing: EntityLinkRecord[];
    incoming: EntityLinkRecord[];
    all: EntityLinkRecord[];
  }> {
    const allEntities = await this.db.listEntities("entity_link", { limit: 500 });
    const allLinks = allEntities.map(toLinkRecord);
    const outgoing = allLinks.filter(
      (l) => l.source_type === entityType && l.source_id === entityId,
    );
    const incoming = allLinks.filter(
      (l) => l.target_type === entityType && l.target_id === entityId,
    );
    return {
      outgoing,
      incoming,
      all: [...outgoing, ...incoming],
    };
  }

  async listLinks(
    options: {
      entityType?: SyncEntityType;
      relation?: string;
      query?: string;
      limit?: number;
    } = {},
  ): Promise<EntityLinkRecord[]> {
    const limit = options.limit ?? 200;
    let records: EntityLinkRecord[];
    if (options.query?.trim()) {
      const hits = await this.db.searchFts(options.query, { entityType: "entity_link", limit });
      const loaded = await Promise.all(
        hits.map((h) => this.db.getEntity("entity_link", h.entity_id)),
      );
      records = loaded
        .filter((r): r is LocalEntityRecord => r !== null && r.deleted_at_ms === null)
        .map(toLinkRecord);
    } else {
      records = (await this.db.listEntities("entity_link", { limit })).map(toLinkRecord);
    }

    if (options.entityType) {
      records = records.filter(
        (l) => l.source_type === options.entityType || l.target_type === options.entityType,
      );
    }
    if (options.relation) {
      records = records.filter((l) => l.relation_label === options.relation);
    }
    return records;
  }
}

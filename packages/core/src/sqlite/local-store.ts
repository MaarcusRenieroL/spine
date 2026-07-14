import type { SyncEntityType, SyncPushMutationResult, SyncRecord } from "@spine/types";
import type { SyncOutboxMutation } from "../sync/index.js";
import { uuidv7 } from "../utils/index.js";
import type { LocalSqliteExecutor, SqliteParam } from "./executor.js";
import {
  type LocalEntityRecord,
  type LocalSyncTableSpec,
  getLocalSyncTableSpec,
  rowToLocalEntity,
} from "./registry.js";

export interface FtsSearchHit {
  entity_type: SyncEntityType;
  entity_id: string;
  title: string;
  body: string;
  rank: number;
}

export interface SyncConflictInfo {
  entity_type: SyncEntityType;
  entity_id: string;
  server_version?: number;
  error?: string;
}

function sanitizeFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/["'()*^:]/g, ""))
    .filter((token) => token.length > 0);
  if (tokens.length === 0) return "";
  return tokens.map((token) => `"${token}"*`).join(" AND ");
}

export class LocalDatabase {
  constructor(readonly executor: LocalSqliteExecutor) {}

  private async upsertFts(
    spec: LocalSyncTableSpec,
    entityId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const doc = spec.toSearchDocument(payload);
    await this.executor.run(
      "DELETE FROM local_search_fts WHERE entity_type = ? AND entity_id = ?",
      [spec.entityType, entityId],
    );
    await this.executor.run(
      "INSERT INTO local_search_fts (entity_type, entity_id, title, body) VALUES (?, ?, ?, ?)",
      [spec.entityType, entityId, doc.title, doc.body],
    );
  }

  private async deleteFts(entityType: SyncEntityType, entityId: string): Promise<void> {
    await this.executor.run(
      "DELETE FROM local_search_fts WHERE entity_type = ? AND entity_id = ?",
      [entityType, entityId],
    );
  }

  private async upsertTableRow(
    spec: LocalSyncTableSpec,
    params: {
      id: string;
      values: Record<string, SqliteParam>;
      createdAtMs: number;
      updatedAtMs: number;
      deletedAtMs: number | null;
      version: number;
      serverSeq: number | null;
    },
  ): Promise<void> {
    const cols = [
      "id",
      ...spec.domainColumns,
      "created_at_ms",
      "updated_at_ms",
      "deleted_at_ms",
      "version",
      "server_seq",
    ];
    const placeholders = cols.map(() => "?").join(", ");
    const updates = [
      ...spec.domainColumns.map((col) => `${col} = excluded.${col}`),
      "updated_at_ms = excluded.updated_at_ms",
      "deleted_at_ms = excluded.deleted_at_ms",
      "version = excluded.version",
      "server_seq = excluded.server_seq",
    ].join(", ");
    const sqlValues: SqliteParam[] = [
      params.id,
      ...spec.domainColumns.map((col) => params.values[col] ?? null),
      params.createdAtMs,
      params.updatedAtMs,
      params.deletedAtMs,
      params.version,
      params.serverSeq,
    ];
    await this.executor.run(
      `INSERT INTO ${spec.tableName} (${cols.join(", ")}) VALUES (${placeholders})
       ON CONFLICT(id) DO UPDATE SET ${updates}`,
      sqlValues,
    );
  }

  async upsertEntity(
    entityType: SyncEntityType,
    payload: Record<string, unknown>,
    options: { id?: string; nowMs?: number } = {},
  ): Promise<LocalEntityRecord> {
    const spec = getLocalSyncTableSpec(entityType);
    const validated = spec.validatePayload(payload);
    const nowMs = options.nowMs ?? Date.now();
    const id = options.id ?? uuidv7(nowMs);

    return this.executor.transaction(async () => {
      const existing = await this.executor.get<Record<string, unknown>>(
        `SELECT * FROM ${spec.tableName} WHERE id = ?`,
        [id],
      );

      const baseVersion = existing ? Number(existing.version) : 0;
      const createdAtMs = existing ? Number(existing.created_at_ms) : nowMs;
      const serverSeq =
        existing && existing.server_seq !== null && existing.server_seq !== undefined
          ? Number(existing.server_seq)
          : null;

      await this.upsertTableRow(spec, {
        id,
        values: validated,
        createdAtMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
        version: baseVersion,
        serverSeq,
      });

      const payloadJson = JSON.stringify(validated);
      const pendingOutbox = await this.executor.get<SyncOutboxMutation>(
        "SELECT * FROM local_sync_outbox WHERE entity_type = ? AND entity_id = ?",
        [entityType, id],
      );

      if (pendingOutbox) {
        await this.executor.run(
          "UPDATE local_sync_outbox SET op = 'UPSERT', payload_json = ?, created_at_ms = ?, retry_count = 0, last_error = NULL WHERE mutation_id = ?",
          [payloadJson, nowMs, pendingOutbox.mutation_id],
        );
      } else {
        await this.executor.run(
          `INSERT INTO local_sync_outbox (mutation_id, entity_type, entity_id, op, payload_json, base_version, created_at_ms, retry_count, last_error)
           VALUES (?, ?, ?, 'UPSERT', ?, ?, ?, 0, NULL)`,
          [uuidv7(nowMs), entityType, id, payloadJson, baseVersion, nowMs],
        );
      }

      await this.upsertFts(spec, id, validated);

      const saved = await this.executor.get<Record<string, unknown>>(
        `SELECT * FROM ${spec.tableName} WHERE id = ?`,
        [id],
      );
      return rowToLocalEntity(spec, saved!);
    });
  }

  async deleteEntity(
    entityType: SyncEntityType,
    entityId: string,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    const spec = getLocalSyncTableSpec(entityType);

    return this.executor.transaction(async () => {
      const existing = await this.executor.get<Record<string, unknown>>(
        `SELECT * FROM ${spec.tableName} WHERE id = ?`,
        [entityId],
      );
      if (!existing || existing.deleted_at_ms !== null) {
        return false;
      }

      const baseVersion = Number(existing.version);
      await this.executor.run(
        `UPDATE ${spec.tableName} SET deleted_at_ms = ?, updated_at_ms = ? WHERE id = ?`,
        [nowMs, nowMs, entityId],
      );
      await this.deleteFts(entityType, entityId);

      const pendingOutbox = await this.executor.get<SyncOutboxMutation>(
        "SELECT * FROM local_sync_outbox WHERE entity_type = ? AND entity_id = ?",
        [entityType, entityId],
      );

      if (pendingOutbox) {
        if (pendingOutbox.base_version === 0) {
          // Never synced to server; drop from outbox without a server round-trip
          await this.executor.run("DELETE FROM local_sync_outbox WHERE mutation_id = ?", [
            pendingOutbox.mutation_id,
          ]);
        } else {
          await this.executor.run(
            "UPDATE local_sync_outbox SET op = 'DELETE', payload_json = '{}', created_at_ms = ?, retry_count = 0, last_error = NULL WHERE mutation_id = ?",
            [nowMs, pendingOutbox.mutation_id],
          );
        }
      } else if (baseVersion > 0) {
        await this.executor.run(
          `INSERT INTO local_sync_outbox (mutation_id, entity_type, entity_id, op, payload_json, base_version, created_at_ms, retry_count, last_error)
           VALUES (?, ?, ?, 'DELETE', '{}', ?, ?, 0, NULL)`,
          [uuidv7(nowMs), entityType, entityId, baseVersion, nowMs],
        );
      }

      return true;
    });
  }

  async getEntity(entityType: SyncEntityType, entityId: string): Promise<LocalEntityRecord | null> {
    const spec = getLocalSyncTableSpec(entityType);
    const row = await this.executor.get<Record<string, unknown>>(
      `SELECT * FROM ${spec.tableName} WHERE id = ?`,
      [entityId],
    );
    return row ? rowToLocalEntity(spec, row) : null;
  }

  async listEntities(
    entityType: SyncEntityType,
    options: { includeDeleted?: boolean; limit?: number } = {},
  ): Promise<LocalEntityRecord[]> {
    const spec = getLocalSyncTableSpec(entityType);
    const whereClause = options.includeDeleted ? "" : "WHERE deleted_at_ms IS NULL";
    const limit = options.limit ?? 200;
    const rows = await this.executor.all<Record<string, unknown>>(
      `SELECT * FROM ${spec.tableName} ${whereClause} ORDER BY updated_at_ms DESC LIMIT ?`,
      [limit],
    );
    return rows.map((row) => rowToLocalEntity(spec, row));
  }

  async searchFts(
    query: string,
    options: { entityType?: SyncEntityType; limit?: number } = {},
  ): Promise<FtsSearchHit[]> {
    const sanitized = sanitizeFtsQuery(query);
    if (!sanitized) return [];
    const limit = options.limit ?? 50;
    if (options.entityType) {
      return this.executor.all<FtsSearchHit>(
        `SELECT entity_type, entity_id, title, body, bm25(local_search_fts) as rank
         FROM local_search_fts
         WHERE local_search_fts MATCH ? AND entity_type = ?
         ORDER BY rank ASC
         LIMIT ?`,
        [sanitized, options.entityType, limit],
      );
    }
    return this.executor.all<FtsSearchHit>(
      `SELECT entity_type, entity_id, title, body, bm25(local_search_fts) as rank
       FROM local_search_fts
       WHERE local_search_fts MATCH ?
       ORDER BY rank ASC
       LIMIT ?`,
      [sanitized, limit],
    );
  }

  async getPendingOutbox(limit = 100, maxRetries = 5): Promise<SyncOutboxMutation[]> {
    return this.executor.all<SyncOutboxMutation>(
      `SELECT * FROM local_sync_outbox
       WHERE retry_count < ?
       ORDER BY created_at_ms ASC
       LIMIT ?`,
      [maxRetries, limit],
    );
  }

  async countPendingOutbox(): Promise<number> {
    const row = await this.executor.get<{ count: number }>(
      "SELECT COUNT(*) as count FROM local_sync_outbox",
    );
    return Number(row?.count ?? 0);
  }

  async markOutboxBatchError(mutationIds: string[], errorMessage: string): Promise<void> {
    if (mutationIds.length === 0) return;
    await this.executor.transaction(async () => {
      for (const mutationId of mutationIds) {
        await this.executor.run(
          "UPDATE local_sync_outbox SET retry_count = retry_count + 1, last_error = ? WHERE mutation_id = ?",
          [errorMessage, mutationId],
        );
      }
    });
  }

  async reconcilePushResults(results: SyncPushMutationResult[]): Promise<SyncConflictInfo[]> {
    const conflicts: SyncConflictInfo[] = [];

    await this.executor.transaction(async () => {
      for (const result of results) {
        if (result.status === "APPLIED" || result.status === "DUPLICATE") {
          await this.executor.run("DELETE FROM local_sync_outbox WHERE mutation_id = ?", [
            result.mutation_id,
          ]);
          const spec = getLocalSyncTableSpec(result.entity_type);
          if (result.server_version !== undefined && result.server_seq !== undefined) {
            await this.executor.run(
              `UPDATE ${spec.tableName} SET version = ?, server_seq = ? WHERE id = ?`,
              [result.server_version, result.server_seq, result.entity_id],
            );
          }
          continue;
        }

        if (result.status === "CONFLICT") {
          conflicts.push({
            entity_type: result.entity_type,
            entity_id: result.entity_id,
            server_version: result.server_version,
            error: result.error,
          });
          if (result.server_record) {
            await this.applySingleRemoteRecord(result.server_record);
            await this.executor.run("DELETE FROM local_sync_outbox WHERE mutation_id = ?", [
              result.mutation_id,
            ]);
          } else {
            await this.executor.run(
              "UPDATE local_sync_outbox SET retry_count = retry_count + 1, last_error = ? WHERE mutation_id = ?",
              [result.error ?? "Sync conflict", result.mutation_id],
            );
          }
          continue;
        }

        // REJECTED
        await this.executor.run(
          "UPDATE local_sync_outbox SET retry_count = retry_count + 1, last_error = ? WHERE mutation_id = ?",
          [result.error ?? "Mutation rejected", result.mutation_id],
        );
      }
    });

    return conflicts;
  }

  private async applySingleRemoteRecord(record: SyncRecord): Promise<void> {
    const spec = getLocalSyncTableSpec(record.entity_type);
    const validated = spec.validatePayload(record.payload);

    await this.upsertTableRow(spec, {
      id: record.entity_id,
      values: validated,
      createdAtMs: record.created_at_ms,
      updatedAtMs: record.updated_at_ms,
      deletedAtMs: record.deleted_at_ms,
      version: record.version,
      serverSeq: record.server_seq,
    });

    if (record.deleted_at_ms !== null) {
      await this.deleteFts(record.entity_type, record.entity_id);
    } else {
      await this.upsertFts(spec, record.entity_id, validated);
    }
  }

  async applyRemoteRecords(records: SyncRecord[]): Promise<number> {
    if (records.length === 0) return 0;
    let applied = 0;

    await this.executor.transaction(async () => {
      for (const record of records) {
        const pending = await this.executor.get<{ mutation_id: string }>(
          "SELECT mutation_id FROM local_sync_outbox WHERE entity_type = ? AND entity_id = ?",
          [record.entity_type, record.entity_id],
        );
        if (pending) {
          // Do not clobber local unpushed edits
          continue;
        }
        await this.applySingleRemoteRecord(record);
        applied += 1;
      }
    });

    return applied;
  }

  async getSyncState(key: string): Promise<string | null> {
    const row = await this.executor.get<{ value: string }>(
      "SELECT value FROM sync_state WHERE key = ?",
      [key],
    );
    return row ? row.value : null;
  }

  async setSyncState(key: string, value: string): Promise<void> {
    await this.executor.run(
      `INSERT INTO sync_state (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    );
  }
}

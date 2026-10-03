import type {
  ApiResponse,
  SyncMutationInput,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from "@spine/types";
import type { LocalDatabase, SyncConflictInfo } from "../sqlite/local-store.js";

export interface SyncTransport {
  syncPush(payload: SyncPushRequest): Promise<ApiResponse<SyncPushResponse>>;
  syncPull(params?: { after_seq?: number; limit?: number }): Promise<ApiResponse<SyncPullResponse>>;
}

export interface SyncEngineOptions {
  db: LocalDatabase;
  transport: SyncTransport;
  deviceId?: string;
  batchSize?: number;
  maxRetries?: number;
}

export interface SyncRunResult {
  ok: boolean;
  pushed: number;
  pulled: number;
  conflicts: SyncConflictInfo[];
  latestSeq: number;
  /** Records skipped because the same entity has an unpushed local edit. */
  deferred: number;
  /** Mutations that exhausted their retries and now await review. */
  deadLettered: number;
  error?: string;
}

export class SyncEngine {
  private readonly db: LocalDatabase;
  private readonly transport: SyncTransport;
  private readonly deviceId?: string;
  private readonly batchSize: number;
  private readonly maxRetries: number;
  private activeSync: Promise<SyncRunResult> | null = null;

  constructor(options: SyncEngineOptions) {
    this.db = options.db;
    this.transport = options.transport;
    this.deviceId = options.deviceId;
    this.batchSize = options.batchSize ?? 100;
    this.maxRetries = options.maxRetries ?? 5;
  }

  syncNow(): Promise<SyncRunResult> {
    if (!this.activeSync) {
      this.activeSync = this.runSync().finally(() => {
        this.activeSync = null;
      });
    }
    return this.activeSync;
  }

  private async runSync(): Promise<SyncRunResult> {
    let pushed = 0;
    let pulled = 0;
    let deferred = 0;
    const conflicts: SyncConflictInfo[] = [];

    const seqRaw = await this.db.getSyncState("last_pulled_seq");
    let currentSeq = seqRaw ? Number(seqRaw) : 0;

    try {
      // Phase 1: Push pending outbox mutations in batches
      while (true) {
        const pending = await this.db.getPendingOutbox(this.batchSize, this.maxRetries);
        if (pending.length === 0) break;

        const mutations: SyncMutationInput[] = pending.map((item) => ({
          mutation_id: item.mutation_id,
          entity_type: item.entity_type,
          entity_id: item.entity_id,
          op: item.op,
          payload: JSON.parse(item.payload_json) as Record<string, unknown>,
          base_payload: item.base_payload_json
            ? (JSON.parse(item.base_payload_json) as Record<string, unknown>)
            : null,
          base_version: item.base_version,
          created_at_ms: item.created_at_ms,
        }));

        const pushRes = await this.transport.syncPush({
          device_id: this.deviceId,
          mutations,
        });

        if (!pushRes.ok || !pushRes.data) {
          const errMsg = pushRes.error ?? "Sync push failed";
          await this.db.markOutboxBatchError(
            pending.map((item) => item.mutation_id),
            errMsg,
            this.maxRetries,
          );
          await this.db.setSyncState("last_sync_error", errMsg);
          return {
            ok: false,
            pushed,
            pulled,
            conflicts,
            latestSeq: currentSeq,
            deferred,
            deadLettered: await this.db.countDeadLetterOutbox(),
            error: errMsg,
          };
        }

        const batchConflicts = await this.db.reconcilePushResults(
          pushRes.data.results,
          this.maxRetries,
        );
        conflicts.push(...batchConflicts);
        pushed += pushRes.data.results.filter(
          (r) => r.status === "APPLIED" || r.status === "DUPLICATE",
        ).length;

        // If nothing in this batch was resolved, pushing again would just burn
        // the remaining retries in a tight loop. Stop and let the pull (and the
        // next sync attempt) make progress.
        const resolved = pushRes.data.results.filter(
          (r) =>
            r.status === "APPLIED" ||
            r.status === "DUPLICATE" ||
            (r.status === "CONFLICT" && r.server_record !== undefined),
        ).length;
        if (resolved === 0) break;
      }

      // Phase 2: Pull remote changes from cursor
      while (true) {
        const pullRes = await this.transport.syncPull({
          after_seq: currentSeq,
          limit: this.batchSize,
        });

        if (!pullRes.ok || !pullRes.data) {
          const errMsg = pullRes.error ?? "Sync pull failed";
          await this.db.setSyncState("last_sync_error", errMsg);
          return {
            ok: false,
            pushed,
            pulled,
            conflicts,
            latestSeq: currentSeq,
            deferred,
            deadLettered: await this.db.countDeadLetterOutbox(),
            error: errMsg,
          };
        }

        let nextSeq = pullRes.data.next_seq;
        let stoppedEarly = false;

        if (pullRes.data.records.length > 0) {
          const applied = await this.db.applyRemoteRecords(pullRes.data.records);
          pulled += applied.applied;
          if (applied.firstDeferredSeq !== null) {
            deferred += 1;
            // Never advance the cursor past a record we deliberately skipped.
            // It will be re-pulled once the local mutation resolves.
            nextSeq = Math.max(currentSeq, applied.firstDeferredSeq - 1);
            stoppedEarly = true;
          }
        }

        if (nextSeq > currentSeq) {
          currentSeq = nextSeq;
          await this.db.setSyncState("last_pulled_seq", String(currentSeq));
        }

        if (stoppedEarly || !pullRes.data.has_more) break;
      }

      await this.db.setSyncState("last_sync_at_ms", String(Date.now()));
      await this.db.setSyncState("last_sync_error", "");

      return {
        ok: true,
        pushed,
        pulled,
        conflicts,
        latestSeq: currentSeq,
        deferred,
        deadLettered: await this.db.countDeadLetterOutbox(),
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Unexpected sync error";
      await this.db.setSyncState("last_sync_error", errMsg).catch(() => {});
      return {
        ok: false,
        pushed,
        pulled,
        conflicts,
        latestSeq: currentSeq,
        deferred,
        deadLettered: await this.db.countDeadLetterOutbox().catch(() => 0),
        error: errMsg,
      };
    }
  }
}

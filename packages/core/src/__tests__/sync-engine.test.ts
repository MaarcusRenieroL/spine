import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalDatabase, SyncEngine, type SyncTransport, initLocalDatabase } from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import type { SyncPushMutationResult, SyncRecord } from "@spine/types";
import { describe, expect, it } from "vitest";

function createInMemoryServerTransport(): SyncTransport {
  let seq = 0;
  const records = new Map<string, SyncRecord>();
  const processed = new Set<string>();

  return {
    async syncPush(payload) {
      const results: SyncPushMutationResult[] = [];
      const now = Date.now();

      for (const m of payload.mutations) {
        const key = `${m.entity_type}:${m.entity_id}`;
        if (processed.has(m.mutation_id)) {
          const cur = records.get(key);
          results.push({
            mutation_id: m.mutation_id,
            entity_type: m.entity_type,
            entity_id: m.entity_id,
            status: "DUPLICATE",
            server_version: cur?.version,
            server_seq: cur?.server_seq,
          });
          continue;
        }

        const existing = records.get(key);
        const currentVersion = existing?.version ?? 0;

        if (m.base_version !== currentVersion) {
          results.push({
            mutation_id: m.mutation_id,
            entity_type: m.entity_type,
            entity_id: m.entity_id,
            status: "CONFLICT",
            server_version: existing?.version,
            server_seq: existing?.server_seq,
            server_record: existing,
          });
          continue;
        }

        seq += 1;
        const nextVersion = currentVersion + 1;
        const nextRecord: SyncRecord = {
          entity_type: m.entity_type,
          entity_id: m.entity_id,
          version: nextVersion,
          server_seq: seq,
          created_at_ms: existing?.created_at_ms ?? m.created_at_ms,
          updated_at_ms: now,
          deleted_at_ms: m.op === "DELETE" ? now : null,
          payload: m.op === "DELETE" ? (existing?.payload ?? {}) : m.payload,
        };
        records.set(key, nextRecord);
        processed.add(m.mutation_id);
        results.push({
          mutation_id: m.mutation_id,
          entity_type: m.entity_type,
          entity_id: m.entity_id,
          status: "APPLIED",
          server_version: nextVersion,
          server_seq: seq,
        });
      }

      return { ok: true, data: { results, latest_seq: seq } };
    },

    async syncPull(params = {}) {
      const afterSeq = params.after_seq ?? 0;
      const limit = params.limit ?? 200;
      const matching = Array.from(records.values())
        .filter((r) => r.server_seq > afterSeq)
        .sort((a, b) => a.server_seq - b.server_seq);
      const hasMore = matching.length > limit;
      const slice = matching.slice(0, limit);
      const nextSeq = slice.length > 0 ? slice[slice.length - 1]!.server_seq : afterSeq;
      return {
        ok: true,
        data: { records: slice, next_seq: nextSeq, has_more: hasMore },
      };
    },
  };
}

describe("@spine/core local sqlite & sync engine", () => {
  it("opens file-backed SQLite in WAL mode, indexes FTS5, and coalesces offline outbox mutations", async () => {
    const dir = mkdtempSync(join(tmpdir(), "spine-local-db-"));
    try {
      const executor = new NodeSqliteExecutor(join(dir, "local.db"));
      await initLocalDatabase(executor);
      const modeRow = await executor.get<{ journal_mode: string }>("PRAGMA journal_mode;");
      expect(modeRow?.journal_mode.toLowerCase()).toBe("wal");

      const localDb = new LocalDatabase(executor);

      // Create & edit offline -> coalesces into 1 outbox mutation with base_version=0
      const created = await localDb.upsertEntity("universal_inbox_item", {
        content_type: "TEXT",
        raw_text: "Read Designing Data-Intensive Applications",
      });
      await localDb.upsertEntity(
        "universal_inbox_item",
        {
          content_type: "TEXT",
          raw_text: "Read DDIA chapter 7 on transactions",
          status: "TRIAGED",
        },
        { id: created.id },
      );

      expect(await localDb.countPendingOutbox()).toBe(1);
      const hits = await localDb.searchFts("transactions");
      expect(hits).toHaveLength(1);
      expect(hits[0]?.entity_id).toBe(created.id);

      // Delete offline before ever syncing -> drops outbox entry completely
      const deleted = await localDb.deleteEntity("universal_inbox_item", created.id);
      expect(deleted).toBe(true);
      expect(await localDb.countPendingOutbox()).toBe(0);
      expect(await localDb.searchFts("transactions")).toHaveLength(0);

      executor.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("syncs two devices end-to-end, reconciles conflicts, and tracks failed push retries", async () => {
    const transport = createInMemoryServerTransport();

    const execA = new NodeSqliteExecutor(":memory:");
    const execB = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(execA);
    await initLocalDatabase(execB);

    const dbA = new LocalDatabase(execA);
    const dbB = new LocalDatabase(execB);
    const syncA = new SyncEngine({ db: dbA, transport });
    const syncB = new SyncEngine({ db: dbB, transport });

    // Device A creates an item offline and syncs
    const item = await dbA.upsertEntity("universal_inbox_item", {
      content_type: "LINK",
      raw_text: "Hono docs",
      url: "https://hono.dev",
    });
    const resA1 = await syncA.syncNow();
    expect(resA1).toMatchObject({ ok: true, pushed: 1, pulled: 1, latestSeq: 1 });

    // Device B pulls it and finds it via FTS5
    const resB1 = await syncB.syncNow();
    expect(resB1).toMatchObject({ ok: true, pushed: 0, pulled: 1, latestSeq: 1 });
    expect(await dbB.searchFts("Hono")).toHaveLength(1);

    // Concurrent edit: Device A edits & syncs (v2), then Device B edits stale v1 & syncs -> conflict
    await dbA.upsertEntity(
      "universal_inbox_item",
      { content_type: "LINK", raw_text: "Hono v4 docs", url: "https://hono.dev" },
      { id: item.id },
    );
    await syncA.syncNow();

    await dbB.upsertEntity(
      "universal_inbox_item",
      { content_type: "LINK", raw_text: "Stale B edit", url: "https://hono.dev" },
      { id: item.id },
    );
    const resB2 = await syncB.syncNow();
    expect(resB2.ok).toBe(true);
    expect(resB2.conflicts).toHaveLength(1);
    const reconciled = await dbB.getEntity("universal_inbox_item", item.id);
    expect(reconciled?.version).toBe(2);
    expect(reconciled?.payload.raw_text).toBe("Hono v4 docs");

    // Transient network failure increments retry_count and preserves outbox
    await dbA.upsertEntity("universal_inbox_item", {
      content_type: "TEXT",
      raw_text: "Offline note",
    });
    const failingSync = new SyncEngine({
      db: dbA,
      transport: {
        async syncPush() {
          return { ok: false, error: "Network unreachable" };
        },
        async syncPull() {
          return { ok: true, data: { records: [], next_seq: 0, has_more: false } };
        },
      },
    });
    const failRes = await failingSync.syncNow();
    expect(failRes.ok).toBe(false);
    expect(failRes.error).toBe("Network unreachable");
    const pending = await dbA.getPendingOutbox();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.retry_count).toBe(1);
    expect(pending[0]?.last_error).toBe("Network unreachable");

    execA.close();
    execB.close();
  });

  it("never advances the pull cursor past a deferred record", async () => {
    const transport = createInMemoryServerTransport();
    const execA = new NodeSqliteExecutor(":memory:");
    const execB = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(execA);
    await initLocalDatabase(execB);

    const dbA = new LocalDatabase(execA);
    const dbB = new LocalDatabase(execB);
    const syncA = new SyncEngine({ db: dbA, transport });
    const syncB = new SyncEngine({ db: dbB, transport });

    const item = await dbA.upsertEntity("universal_inbox_item", {
      content_type: "TEXT",
      raw_text: "version one",
    });
    await syncA.syncNow();
    await syncB.syncNow();

    // B edits locally (pending outbox); A then advances the server record.
    await dbB.upsertEntity(
      "universal_inbox_item",
      { content_type: "TEXT", raw_text: "local B edit" },
      { id: item.id },
    );
    await dbA.upsertEntity(
      "universal_inbox_item",
      { content_type: "TEXT", raw_text: "server moved on" },
      { id: item.id },
    );
    await syncA.syncNow();

    // A transport that cannot resolve the push yet (CONFLICT without a server
    // record) forces the pull to defer the same entity.
    const stuckTransport: SyncTransport = {
      async syncPush(payload) {
        return {
          ok: true,
          data: {
            results: payload.mutations.map((m) => ({
              mutation_id: m.mutation_id,
              entity_type: m.entity_type,
              entity_id: m.entity_id,
              status: "CONFLICT" as const,
              error: "Entity does not exist on server",
            })),
            latest_seq: 2,
          },
        };
      },
      syncPull: (params) => transport.syncPull(params),
    };
    const stuckSync = new SyncEngine({ db: dbB, transport: stuckTransport });
    const stuck = await stuckSync.syncNow();
    expect(stuck.ok).toBe(true);
    expect(stuck.deferred).toBe(1);
    expect(await dbB.getSyncState("last_pulled_seq")).toBe("1");

    // Once the push resolves, the record is re-pulled and the cursor catches up.
    const resolved = await syncB.syncNow();
    expect(resolved.ok).toBe(true);
    expect(await dbB.getSyncState("last_pulled_seq")).toBe("2");
    const final = await dbB.getEntity("universal_inbox_item", item.id);
    expect(final?.payload.raw_text).toBe("server moved on");

    execA.close();
    execB.close();
  });

  it("moves permanently rejected mutations to a dead-letter queue", async () => {
    const exec = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    const db = new LocalDatabase(exec);

    const rejecting: SyncTransport = {
      async syncPush(payload) {
        return {
          ok: true,
          data: {
            results: payload.mutations.map((m) => ({
              mutation_id: m.mutation_id,
              entity_type: m.entity_type,
              entity_id: m.entity_id,
              status: "REJECTED" as const,
              error: "Invalid payload",
            })),
            latest_seq: 0,
          },
        };
      },
      async syncPull() {
        return { ok: true, data: { records: [], next_seq: 0, has_more: false } };
      },
    };
    const engine = new SyncEngine({ db, transport: rejecting, maxRetries: 2 });

    await db.upsertEntity("universal_inbox_item", { content_type: "TEXT", raw_text: "poison" });
    await engine.syncNow();
    const second = await engine.syncNow();

    expect(await db.getPendingOutbox()).toHaveLength(0);
    const dead = await db.getDeadLetterOutbox();
    expect(dead).toHaveLength(1);
    expect(second.deadLettered).toBe(1);

    await db.retryDeadLetterMutation(dead[0]!.mutation_id);
    expect(await db.getPendingOutbox()).toHaveLength(1);
    expect(await db.getDeadLetterOutbox()).toHaveLength(0);

    exec.close();
  });
});

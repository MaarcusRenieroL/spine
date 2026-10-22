import type { SyncPushMutationResult } from "@spine/types";
import { describe, expect, it } from "vitest";
import { LocalDatabase, initLocalDatabase } from "../sqlite/index.js";
import { NodeSqliteExecutor } from "../testing/node-sqlite-executor.js";

describe("local sync conflict snapshots", () => {
  it("retains both local and server payloads for an entity-level conflict", async () => {
    const executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    const db = new LocalDatabase(executor);

    const local = await db.upsertEntity("vault_item", {
      item_type: "LOGIN",
      is_favorite: false,
      travel_hidden: false,
      expires_at_ms: null,
      rotation_due_at_ms: null,
      encrypted_blob_json: "local-encrypted-envelope",
    });

    const serverRecord = {
      entity_type: "vault_item" as const,
      entity_id: local.id,
      version: 3,
      server_seq: 12,
      created_at_ms: local.created_at_ms,
      updated_at_ms: local.updated_at_ms + 1,
      deleted_at_ms: null,
      payload: {
        item_type: "LOGIN",
        is_favorite: false,
        travel_hidden: false,
        expires_at_ms: null,
        rotation_due_at_ms: null,
        encrypted_blob_json: "server-encrypted-envelope",
      },
    };
    const pending = await db.getPendingOutbox();
    const result: SyncPushMutationResult = {
      mutation_id: pending[0]?.mutation_id ?? "conflict-mutation",
      entity_type: "vault_item",
      entity_id: local.id,
      status: "CONFLICT",
      server_version: serverRecord.version,
      server_seq: serverRecord.server_seq,
      server_record: serverRecord,
      error: "Version conflict",
    };

    await db.reconcilePushResults([result], 5, 1234);

    const conflicts = await db.listSyncConflicts();
    expect(conflicts).toHaveLength(1);
    const conflict = conflicts[0];
    expect(conflict?.field_name).toBe("*");
    expect(conflict?.local_value_json).not.toBeNull();
    expect(conflict?.server_value_json).not.toBeNull();
    expect(JSON.parse(conflict?.local_value_json ?? "{}")).toMatchObject({
      encrypted_blob_json: "local-encrypted-envelope",
    });
    expect(JSON.parse(conflict?.server_value_json ?? "{}")).toMatchObject({
      encrypted_blob_json: "server-encrypted-envelope",
    });
  });

  async function createInboxConflict(db: LocalDatabase) {
    const local = await db.upsertEntity("universal_inbox_item", {
      content_type: "TEXT",
      raw_text: "local text",
    });
    const pending = await db.getPendingOutbox();
    const serverRecord = {
      entity_type: "universal_inbox_item" as const,
      entity_id: local.id,
      version: 2,
      server_seq: 5,
      created_at_ms: local.created_at_ms,
      updated_at_ms: local.updated_at_ms + 1,
      deleted_at_ms: null,
      payload: {
        content_type: "TEXT",
        raw_text: "server text",
        url: null,
        media_ref: null,
        triaged_to_type: null,
        triaged_to_id: null,
        status: "PENDING",
      },
    };
    await db.reconcilePushResults(
      [
        {
          mutation_id: pending[0]?.mutation_id ?? "conflict-mutation",
          entity_type: "universal_inbox_item",
          entity_id: local.id,
          status: "CONFLICT",
          server_version: serverRecord.version,
          server_seq: serverRecord.server_seq,
          server_record: serverRecord,
          error: "Version conflict",
        },
      ],
      5,
      1234,
    );
    const [conflict] = await db.listSyncConflicts();
    if (!conflict) throw new Error("expected a recorded conflict");
    return { local, conflict };
  }

  it("restores the local version and re-enqueues it when the user keeps local", async () => {
    const executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    const db = new LocalDatabase(executor);
    const { local, conflict } = await createInboxConflict(db);

    await expect(db.resolveSyncConflictWithStrategy(conflict.id, "keep-local")).resolves.toBe(true);

    const restored = await db.getEntity("universal_inbox_item", local.id);
    expect(restored?.payload.raw_text).toBe("local text");
    expect(await db.countSyncConflicts()).toBe(0);
    const pending = await db.getPendingOutbox();
    expect(pending).toEqual([
      expect.objectContaining({
        entity_type: "universal_inbox_item",
        entity_id: local.id,
        op: "UPSERT",
      }),
    ]);
    expect(pending[0]?.base_version).toBe(2);
  });

  it("keeps the server version without creating a new mutation", async () => {
    const executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    const db = new LocalDatabase(executor);
    const { local, conflict } = await createInboxConflict(db);

    await expect(db.resolveSyncConflictWithStrategy(conflict.id, "keep-server")).resolves.toBe(
      true,
    );

    const kept = await db.getEntity("universal_inbox_item", local.id);
    expect(kept?.payload.raw_text).toBe("server text");
    expect(await db.countSyncConflicts()).toBe(0);
    expect(await db.getPendingOutbox()).toEqual([]);
  });

  it("merges plaintext fields with the local side taking precedence", async () => {
    const executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    const db = new LocalDatabase(executor);
    const { local, conflict } = await createInboxConflict(db);

    await expect(db.resolveSyncConflictWithStrategy(conflict.id, "merge")).resolves.toBe(true);

    const merged = await db.getEntity("universal_inbox_item", local.id);
    expect(merged?.payload.raw_text).toBe("local text");
    expect(merged?.payload.content_type).toBe("TEXT");
    expect(await db.countSyncConflicts()).toBe(0);
  });
});

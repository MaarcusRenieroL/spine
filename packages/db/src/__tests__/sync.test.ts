import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import { describe, expect, it } from "vitest";

async function setupAdapter() {
  const sqlite = openSqliteDb(":memory:");
  runSqliteMigrations(sqlite);
  const adapter = new SqliteServerDbAdapter(sqlite);
  const now = Date.now();
  await adapter.createOwnerUser({
    user: {
      id: "user_1",
      email: "owner@spine.local",
      name: "Owner",
      two_factor_enabled: false,
      biometric_enabled: true,
      enabled_modules_json: '["inbox"]',
      appearance_theme: "light",
      recovery_key_hash: "hash",
      created_at_ms: now,
      updated_at_ms: now,
    },
    account: {
      id: "acc_1",
      user_id: "user_1",
      provider_id: "credential",
      account_id: "owner@spine.local",
      password_hash: "hash",
      created_at_ms: now,
      updated_at_ms: now,
    },
    twoFactor: {
      id: "tf_1",
      user_id: "user_1",
      secret_enc_json: "{}",
      backup_codes_json: "[]",
      verified: false,
      created_at_ms: now,
      updated_at_ms: now,
    },
  });
  return { adapter, sqlite };
}

describe("@spine/db sync", () => {
  it("applies creates, updates, tombstones, duplicates, conflicts, and cursor pulls", async () => {
    const { adapter } = await setupAdapter();
    const now = 1_750_000_000_000;

    // 1. Create
    const createRes = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "mut_1",
          entity_type: "universal_inbox_item",
          entity_id: "item_1",
          op: "UPSERT",
          payload: { content_type: "TEXT", raw_text: "Buy milk", status: "PENDING" },
          base_version: 0,
          created_at_ms: now,
        },
      ],
      now,
    );
    expect(createRes.latest_seq).toBe(1);
    expect(createRes.results[0]).toMatchObject({
      mutation_id: "mut_1",
      status: "APPLIED",
      server_version: 1,
      server_seq: 1,
    });

    // 2. Duplicate idempotency
    const dupRes = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "mut_1",
          entity_type: "universal_inbox_item",
          entity_id: "item_1",
          op: "UPSERT",
          payload: { content_type: "TEXT", raw_text: "Buy milk", status: "PENDING" },
          base_version: 0,
          created_at_ms: now,
        },
      ],
      now + 100,
    );
    expect(dupRes.results[0]).toMatchObject({
      mutation_id: "mut_1",
      status: "DUPLICATE",
      server_version: 1,
      server_seq: 1,
    });

    // 3. Valid update
    const updateRes = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "mut_2",
          entity_type: "universal_inbox_item",
          entity_id: "item_1",
          op: "UPSERT",
          payload: { content_type: "TEXT", raw_text: "Buy oat milk", status: "TRIAGED" },
          base_version: 1,
          created_at_ms: now + 200,
        },
      ],
      now + 200,
    );
    expect(updateRes.latest_seq).toBe(2);
    expect(updateRes.results[0]).toMatchObject({
      status: "APPLIED",
      server_version: 2,
      server_seq: 2,
    });

    // 4. Stale base_version -> CONFLICT with server_record
    const conflictRes = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "mut_3",
          entity_type: "universal_inbox_item",
          entity_id: "item_1",
          op: "UPSERT",
          payload: { content_type: "TEXT", raw_text: "Stale edit", status: "PENDING" },
          base_version: 1,
          created_at_ms: now + 300,
        },
      ],
      now + 300,
    );
    expect(conflictRes.results[0]?.status).toBe("CONFLICT");
    expect(conflictRes.results[0]?.server_version).toBe(2);
    expect(conflictRes.results[0]?.server_record?.payload.raw_text).toBe("Buy oat milk");

    // 5. Invalid payload -> REJECTED
    const rejectedRes = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "mut_4",
          entity_type: "universal_inbox_item",
          entity_id: "item_2",
          op: "UPSERT",
          payload: { content_type: "INVALID_TYPE" },
          base_version: 0,
          created_at_ms: now + 400,
        },
      ],
      now + 400,
    );
    expect(rejectedRes.results[0]?.status).toBe("REJECTED");

    // 6. Delete tombstone
    const deleteRes = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "mut_5",
          entity_type: "universal_inbox_item",
          entity_id: "item_1",
          op: "DELETE",
          payload: {},
          base_version: 2,
          created_at_ms: now + 500,
        },
      ],
      now + 500,
    );
    expect(deleteRes.latest_seq).toBe(3);
    expect(deleteRes.results[0]).toMatchObject({
      status: "APPLIED",
      server_version: 3,
      server_seq: 3,
    });

    // 7. Pull cursor delta
    const pullAll = await adapter.pullSyncChanges("user_1", 0, 10);
    expect(pullAll.records).toHaveLength(1);
    expect(pullAll.records[0]?.deleted_at_ms).toBe(now + 500);
    expect(pullAll.next_seq).toBe(3);
    expect(pullAll.has_more).toBe(false);

    const pullAfter = await adapter.pullSyncChanges("user_1", 3, 10);
    expect(pullAfter.records).toHaveLength(0);
    expect(pullAfter.next_seq).toBe(3);

    await adapter.close();
  });

  it("merges non-overlapping fields and reports true conflicts", async () => {
    const { adapter } = await setupAdapter();
    const now = 1_750_000_000_000;

    const create = async (id: string, text: string) =>
      adapter.applySyncMutations(
        "user_1",
        [
          {
            mutation_id: `create_${id}`,
            entity_type: "universal_inbox_item",
            entity_id: id,
            op: "UPSERT",
            payload: { content_type: "TEXT", raw_text: text, url: null, status: "PENDING" },
            base_version: 0,
            created_at_ms: now,
          },
        ],
        now,
      );

    // --- Non-overlapping merge ---
    await create("item_merge", "base text");
    await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "server_edit",
          entity_type: "universal_inbox_item",
          entity_id: "item_merge",
          op: "UPSERT",
          payload: {
            content_type: "TEXT",
            raw_text: "server changed text",
            url: null,
            status: "PENDING",
          },
          base_version: 1,
          created_at_ms: now + 10,
        },
      ],
      now + 10,
    );

    const merged = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "client_edit",
          entity_type: "universal_inbox_item",
          entity_id: "item_merge",
          op: "UPSERT",
          payload: {
            content_type: "TEXT",
            raw_text: "base text",
            url: "https://client.example",
            status: "TRIAGED",
          },
          base_payload: {
            content_type: "TEXT",
            raw_text: "base text",
            url: null,
            status: "PENDING",
          },
          base_version: 1,
          created_at_ms: now + 20,
        },
      ],
      now + 20,
    );

    expect(merged.results[0]?.status).toBe("APPLIED");
    expect(merged.results[0]?.field_conflicts).toBeUndefined();
    expect(merged.results[0]?.server_record?.payload).toMatchObject({
      raw_text: "server changed text",
      url: "https://client.example",
      status: "TRIAGED",
    });

    // --- True field conflict ---
    await create("item_conflict", "base text");
    await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "server_edit_2",
          entity_type: "universal_inbox_item",
          entity_id: "item_conflict",
          op: "UPSERT",
          payload: {
            content_type: "TEXT",
            raw_text: "server wins text",
            url: null,
            status: "PENDING",
          },
          base_version: 1,
          created_at_ms: now + 30,
        },
      ],
      now + 30,
    );

    const conflicted = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "client_edit_2",
          entity_type: "universal_inbox_item",
          entity_id: "item_conflict",
          op: "UPSERT",
          payload: { content_type: "TEXT", raw_text: "client text", url: null, status: "PENDING" },
          base_payload: {
            content_type: "TEXT",
            raw_text: "base text",
            url: null,
            status: "PENDING",
          },
          base_version: 1,
          created_at_ms: now + 40,
        },
      ],
      now + 40,
    );

    expect(conflicted.results[0]?.status).toBe("APPLIED");
    expect(conflicted.results[0]?.server_record?.payload.raw_text).toBe("server wins text");
    expect(conflicted.results[0]?.field_conflicts).toEqual([
      { field: "raw_text", local_value: "client text", server_value: "server wins text" },
    ]);

    // --- Deleting an already-missing entity is idempotent ---
    const missingDelete = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "delete_missing",
          entity_type: "universal_inbox_item",
          entity_id: "never_existed",
          op: "DELETE",
          payload: {},
          base_version: 3,
          created_at_ms: now + 50,
        },
      ],
      now + 50,
    );
    expect(missingDelete.results[0]?.status).toBe("APPLIED");

    await adapter.close();
  });

  it("rejects unverified blocking-alert completion and weak overrides", async () => {
    const { adapter } = await setupAdapter();
    const now = 1_760_000_000_000;

    await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "inbox_for_alert",
          entity_type: "universal_inbox_item",
          entity_id: "inbox_for_alert",
          op: "UPSERT",
          payload: { content_type: "TEXT", raw_text: "Pay bill", url: null, status: "PENDING" },
          base_version: 0,
          created_at_ms: now,
        },
      ],
      now,
    );

    const alertPayload = (status: string, overrideReason: string | null = null) => ({
      title: "Pay Bill",
      message: "Blocked until the inbox item is triaged",
      severity: "HARD_BLOCK",
      required_action_type: "triage_inbox_item",
      required_entity_type: "universal_inbox_item",
      required_entity_id: "inbox_for_alert",
      snooze_count: 0,
      max_snoozes: 2,
      status,
      triggered_at_ms: now,
      snoozed_until_ms: null,
      resolved_at_ms: status === "COMPLETED" || status === "OVERRIDDEN" ? now : null,
      override_reason: overrideReason,
    });

    const unverified = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "alert_unverified",
          entity_type: "blocking_alert",
          entity_id: "alert_1",
          op: "UPSERT",
          payload: alertPayload("COMPLETED"),
          base_version: 0,
          created_at_ms: now,
        },
      ],
      now,
    );
    expect(unverified.results[0]?.status).toBe("REJECTED");
    expect(unverified.results[0]?.error).toContain("not finished");

    const weakOverride = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "alert_weak_override",
          entity_type: "blocking_alert",
          entity_id: "alert_1",
          op: "UPSERT",
          payload: alertPayload("OVERRIDDEN", "short"),
          base_version: 0,
          created_at_ms: now,
        },
      ],
      now,
    );
    expect(weakOverride.results[0]?.status).toBe("REJECTED");
    expect(weakOverride.results[0]?.error).toContain("at least 10 characters");

    // Finish the required work, then the same completion is accepted.
    await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "triage_for_alert",
          entity_type: "universal_inbox_item",
          entity_id: "inbox_for_alert",
          op: "UPSERT",
          payload: { content_type: "TEXT", raw_text: "Pay bill", url: null, status: "TRIAGED" },
          base_version: 1,
          created_at_ms: now + 10,
        },
      ],
      now + 10,
    );

    const verified = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "alert_verified",
          entity_type: "blocking_alert",
          entity_id: "alert_1",
          op: "UPSERT",
          payload: alertPayload("COMPLETED"),
          base_version: 0,
          created_at_ms: now + 20,
        },
      ],
      now + 20,
    );
    expect(verified.results[0]?.status).toBe("APPLIED");

    await adapter.close();
  });
});

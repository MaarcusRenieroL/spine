import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import { describe, expect, it } from "vitest";

describe("@spine/db backbone sync (entity_link & automation_rule)", () => {
  it("pushes and pulls entity_links and automation_rules", async () => {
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
        enabled_modules_json: '["today","automations"]',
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

    const pushRes = await adapter.applySyncMutations(
      "user_1",
      [
        {
          mutation_id: "mut_link_1",
          entity_type: "entity_link",
          entity_id: "link_1",
          op: "UPSERT",
          payload: {
            source_type: "universal_inbox_item",
            source_id: "inbox_1",
            target_type: "task",
            target_id: "task_1",
            relation_label: "triaged_from",
          },
          base_version: 0,
          created_at_ms: now,
        },
        {
          mutation_id: "mut_rule_1",
          entity_type: "automation_rule",
          entity_id: "rule_1",
          op: "UPSERT",
          payload: {
            name: "Auto follow-up",
            is_enabled: true,
            trigger_event: "inbox.item_captured",
            condition_json: '{"mode":"all","clauses":[]}',
            action_json: '{"type":"log_event","message":"Captured"}',
          },
          base_version: 0,
          created_at_ms: now + 1,
        },
        {
          mutation_id: "mut_alert_1",
          entity_type: "blocking_alert",
          entity_id: "alert_1",
          op: "UPSERT",
          payload: {
            title: "Pay Credit Card",
            message: "HDFC bill due today",
            severity: "HARD_BLOCK",
            required_action_type: "confirm_payment",
            max_snoozes: 2,
            status: "ACTIVE",
            triggered_at_ms: now + 2,
          },
          base_version: 0,
          created_at_ms: now + 2,
        },
      ],
      now + 2,
    );

    expect(pushRes.latest_seq).toBe(3);
    expect(pushRes.results.map((r) => r.status)).toEqual(["APPLIED", "APPLIED", "APPLIED"]);

    const pullRes = await adapter.pullSyncChanges("user_1", 0, 50);
    expect(pullRes.records).toHaveLength(3);
    expect(pullRes.records[0]?.entity_type).toBe("entity_link");
    expect(pullRes.records[1]?.entity_type).toBe("automation_rule");
    expect(pullRes.records[1]?.payload.is_enabled).toBe(true);
    expect(pullRes.records[2]?.entity_type).toBe("blocking_alert");
    expect(pullRes.records[2]?.payload.severity).toBe("HARD_BLOCK");

    await adapter.close();
  });
});

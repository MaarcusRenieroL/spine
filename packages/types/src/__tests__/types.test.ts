import { describe, expect, it } from "vitest";
import {
  SPINE_MODULES,
  SyncEntityTypeSchema,
  buildEntityTableDdl,
  buildSearchDocument,
  dbRowToPayload,
  entityDomainColumns,
  listEntitySpecs,
  payloadToDbValues,
} from "../index.js";

describe("@spine/types", () => {
  it("exports all core and domain modules and entity types", () => {
    expect(SPINE_MODULES).toHaveLength(18);
    expect(SyncEntityTypeSchema.safeParse("vault_item").success).toBe(true);
  });

  it("derives registries and DDL from the single entity spec list", () => {
    const specs = listEntitySpecs();
    expect(specs.length).toBeGreaterThanOrEqual(4);

    const localDdl = buildEntityTableDdl("sqlite", "local");
    const serverDdl = buildEntityTableDdl("pg", "server");

    for (const spec of specs) {
      expect(entityDomainColumns(spec).length).toBeGreaterThan(0);
      expect(localDdl).toContain(`CREATE TABLE IF NOT EXISTS ${spec.tableName}`);
      expect(serverDdl).toContain(`CREATE TABLE IF NOT EXISTS ${spec.tableName}`);
      expect(serverDdl).toContain(
        `CREATE INDEX IF NOT EXISTS idx_${spec.tableName}_user_seq ON ${spec.tableName}(user_id, server_seq)`,
      );
    }

    expect(localDdl).not.toContain("user_id");
    expect(serverDdl).toContain("user_id TEXT NOT NULL REFERENCES users(id)");
  });

  it("round-trips payload values through the storage representation", () => {
    const spec = listEntitySpecs().find((entry) => entry.type === "automation_rule");
    expect(spec).toBeDefined();
    if (!spec) return;

    const payload = {
      name: "Morning reset",
      is_enabled: true,
      trigger_event: "inbox.item_captured",
      condition_json: '{"mode":"all","clauses":[]}',
      action_json: '{"type":"log_event","message":"hi"}',
    };

    const stored = payloadToDbValues(spec, payload);
    expect(stored.is_enabled).toBe(1);

    const row = { ...stored };
    const restored = dbRowToPayload(spec, row);
    expect(restored).toEqual(payload);

    expect(buildSearchDocument(spec, payload)).toEqual({
      title: "Morning reset",
      body: "inbox.item_captured",
    });
  });

  it("round-trips json array columns like ledger_entry tags", () => {
    const spec = listEntitySpecs().find((entry) => entry.type === "ledger_entry");
    expect(spec).toBeDefined();
    if (!spec) return;

    const payload = {
      entry_group_id: "grp-1",
      leg_number: 1,
      total_legs: 2,
      entry_type: "EXPENSE",
      status: "POSTED",
      account_id: "acc-1",
      amount_paise: -50000,
      counterparty_account_id: "acc-2",
      note: "Dinner",
      merchant: "Bistro",
      category: "Food",
      tags: ["food", "dining"],
      occurred_at_ms: 1700000000000,
      posted_at_ms: 1700000000000,
      is_reconciled: false,
      reconciled_at_ms: null,
      source: "MANUAL",
      source_ref: null,
      deduplication_hash: null,
      credit_card_id: null,
      loan_emi_id: null,
      subscription_id: null,
    };

    const stored = payloadToDbValues(spec, payload);
    expect(stored.tags).toBe('["food","dining"]');

    const restored = dbRowToPayload(spec, { ...stored });
    expect(restored.tags).toEqual(["food", "dining"]);
  });

  it("round-trips json array columns for habit", () => {
    const habitSpec = listEntitySpecs().find((entry) => entry.type === "habit");
    expect(habitSpec).toBeDefined();
    if (!habitSpec) return;

    const habitPayload = {
      title: "Deep Work",
      description: null,
      habit_type: "BUILD",
      frequency_type: "WEEKDAYS",
      target_per_week: null,
      weekdays: [1, 2, 3, 4, 5],
      measurement_type: "NUMERIC",
      target_value: 120,
      unit: "mins",
      routine_slot: "MORNING",
      grace_days_per_week: 1,
      cutoff_time_hhmm: "18:00",
      blocking_alert_enabled: true,
      icon: "flash-outline",
      is_archived: false,
      sort_order: 1,
    };
    const storedHabit = payloadToDbValues(habitSpec, habitPayload);
    expect(storedHabit.weekdays).toBe("[1,2,3,4,5]");
    expect(storedHabit.blocking_alert_enabled).toBe(1);
    const restoredHabit = dbRowToPayload(habitSpec, { ...storedHabit });
    expect(restoredHabit.weekdays).toEqual([1, 2, 3, 4, 5]);
    expect(restoredHabit.blocking_alert_enabled).toBe(true);
  });
});

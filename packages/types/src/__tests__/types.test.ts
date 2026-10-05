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
});

import { PgServerDbAdapter, openPgPool, runPgMigrations } from "@spine/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.SPINE_TEST_DATABASE_URL;

// These tests only run when a disposable Postgres is available (CI service
// container or a local `docker compose up postgres` with the env var set).
const suite = databaseUrl ? describe : describe.skip;

suite("@spine/db postgres adapter", () => {
  let pool: Pool;
  let adapter: PgServerDbAdapter;
  const now = 1_750_000_000_000;

  beforeAll(async () => {
    pool = openPgPool(databaseUrl as string);
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await runPgMigrations(pool);
    adapter = new PgServerDbAdapter(pool);
  });

  afterAll(async () => {
    await adapter?.close();
  });

  async function seedOwner() {
    await adapter.createOwnerUser({
      user: {
        id: "pg_user",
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
        id: "pg_acc",
        user_id: "pg_user",
        provider_id: "credential",
        account_id: "owner@spine.local",
        password_hash: "hash",
        created_at_ms: now,
        updated_at_ms: now,
      },
      twoFactor: {
        id: "pg_tf",
        user_id: "pg_user",
        secret_enc_json: "{}",
        backup_codes_json: "[]",
        verified: false,
        created_at_ms: now,
        updated_at_ms: now,
      },
    });
  }

  it("applies mutations, merges fields, and serves delta pulls", async () => {
    await seedOwner();

    const created = await adapter.applySyncMutations(
      "pg_user",
      [
        {
          mutation_id: "pg_mut_1",
          entity_type: "universal_inbox_item",
          entity_id: "pg_item",
          op: "UPSERT",
          payload: { content_type: "TEXT", raw_text: "base", url: null, status: "PENDING" },
          base_version: 0,
          created_at_ms: now,
        },
      ],
      now,
    );
    expect(created.results[0]).toMatchObject({ status: "APPLIED", server_version: 1 });
    expect(created.latest_seq).toBe(1);

    // Server-side edit (version 2).
    await adapter.applySyncMutations(
      "pg_user",
      [
        {
          mutation_id: "pg_mut_2",
          entity_type: "universal_inbox_item",
          entity_id: "pg_item",
          op: "UPSERT",
          payload: { content_type: "TEXT", raw_text: "server text", url: null, status: "PENDING" },
          base_version: 1,
          created_at_ms: now + 10,
        },
      ],
      now + 10,
    );

    // Stale client edit with a base snapshot -> non-overlapping merge.
    const merged = await adapter.applySyncMutations(
      "pg_user",
      [
        {
          mutation_id: "pg_mut_3",
          entity_type: "universal_inbox_item",
          entity_id: "pg_item",
          op: "UPSERT",
          payload: {
            content_type: "TEXT",
            raw_text: "base",
            url: "https://client.example",
            status: "TRIAGED",
          },
          base_payload: {
            content_type: "TEXT",
            raw_text: "base",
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
    expect(merged.results[0]?.server_record?.payload).toMatchObject({
      raw_text: "server text",
      url: "https://client.example",
      status: "TRIAGED",
    });

    const pull = await adapter.pullSyncChanges("pg_user", 0, 10);
    expect(pull.records).toHaveLength(1);
    expect(pull.records[0]?.payload.raw_text).toBe("server text");
    expect(pull.next_seq).toBe(3);

    const empty = await adapter.pullSyncChanges("pg_user", pull.next_seq, 10);
    expect(empty.records).toHaveLength(0);
  });

  it("stores and returns opaque vault key bundles", async () => {
    await adapter.upsertVaultKeyBundle("pg_user", '{"v":1}', now);
    const bundle = await adapter.getVaultKeyBundle("pg_user");
    expect(bundle?.bundle_json).toBe('{"v":1}');

    await adapter.upsertVaultKeyBundle("pg_user", '{"v":1,"rotated":true}', now + 5);
    const rotated = await adapter.getVaultKeyBundle("pg_user");
    expect(rotated?.bundle_json).toBe('{"v":1,"rotated":true}');
  });
});

import {
  SqliteServerDbAdapter,
  VaultKeyBundleAlreadyExistsError,
  VaultKeyBundleRevisionConflictError,
  openSqliteDb,
  runSqliteMigrations,
} from "@spine/db";
import { describe, expect, it } from "vitest";

async function createTestUser(adapter: SqliteServerDbAdapter, now: number): Promise<void> {
  await adapter.createOwnerUser({
    user: {
      id: "user_1",
      email: "owner@spine.local",
      name: "Owner",
      two_factor_enabled: false,
      biometric_enabled: true,
      enabled_modules_json: '["today"]',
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
}

describe("@spine/db vault_keys", () => {
  it("creates once and compare-and-swaps revisions without stale overwrites", async () => {
    const sqlite = openSqliteDb(":memory:");
    runSqliteMigrations(sqlite);
    runSqliteMigrations(sqlite);
    const adapter = new SqliteServerDbAdapter(sqlite);
    const now = Date.now();
    await createTestUser(adapter, now);

    expect(await adapter.getVaultKeyBundle("user_1")).toBeNull();

    const created = await adapter.createVaultKeyBundle("user_1", '{"v":1,"test":true}', now);
    expect(created.bundle_json).toBe('{"v":1,"test":true}');
    expect(created.revision).toBe(1);

    await expect(
      adapter.createVaultKeyBundle("user_1", '{"v":1,"duplicate":true}', now + 1),
    ).rejects.toBeInstanceOf(VaultKeyBundleAlreadyExistsError);
    expect((await adapter.getVaultKeyBundle("user_1"))?.bundle_json).toBe('{"v":1,"test":true}');

    await expect(
      adapter.compareAndSwapVaultKeyBundle("user_1", '{"v":1,"stale":true}', 0, now + 2),
    ).rejects.toBeInstanceOf(VaultKeyBundleRevisionConflictError);
    expect((await adapter.getVaultKeyBundle("user_1"))?.bundle_json).toBe('{"v":1,"test":true}');

    const updated = await adapter.compareAndSwapVaultKeyBundle(
      "user_1",
      '{"v":1,"test":false}',
      1,
      now + 500,
    );
    expect(updated.bundle_json).toBe('{"v":1,"test":false}');
    expect(updated.revision).toBe(2);
    expect(updated.updated_at_ms).toBe(now + 500);

    const concurrent = await Promise.allSettled([
      adapter.compareAndSwapVaultKeyBundle("user_1", '{"v":1,"winner":"a"}', 2, now + 600),
      adapter.compareAndSwapVaultKeyBundle("user_1", '{"v":1,"winner":"b"}', 2, now + 601),
    ]);
    expect(concurrent.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(concurrent.filter((result) => result.status === "rejected")).toHaveLength(1);
    const rejected = concurrent.find((result) => result.status === "rejected");
    expect(rejected).toMatchObject({
      status: "rejected",
      reason: expect.any(VaultKeyBundleRevisionConflictError),
    });

    const persisted = await adapter.getVaultKeyBundle("user_1");
    expect(persisted?.revision).toBe(3);
    expect(['{"v":1,"winner":"a"}', '{"v":1,"winner":"b"}']).toContain(persisted?.bundle_json);

    await adapter.close();
  });

  it("treats a pre-revision stored bundle as revision zero", async () => {
    const sqlite = openSqliteDb(":memory:");
    runSqliteMigrations(sqlite);
    runSqliteMigrations(sqlite);
    const adapter = new SqliteServerDbAdapter(sqlite);
    const now = Date.now();
    await createTestUser(adapter, now);

    sqlite
      .prepare(
        `INSERT INTO vault_keys (user_id, bundle_json, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?)`,
      )
      .run("user_1", '{"v":1,"legacy":true}', now, now);

    const legacy = await adapter.getVaultKeyBundle("user_1");
    expect(legacy?.revision).toBe(0);

    const updated = await adapter.compareAndSwapVaultKeyBundle(
      "user_1",
      '{"v":1,"legacy":false}',
      0,
      now + 1,
    );
    expect(updated.revision).toBe(1);

    await adapter.close();
  });
});

import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import { describe, expect, it } from "vitest";

describe("@spine/db vault_keys", () => {
  it("persists and updates opaque vault key bundles per user", async () => {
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

    expect(await adapter.getVaultKeyBundle("user_1")).toBeNull();

    const created = await adapter.upsertVaultKeyBundle("user_1", '{"v":1,"test":true}', now);
    expect(created.bundle_json).toBe('{"v":1,"test":true}');

    const updated = await adapter.upsertVaultKeyBundle("user_1", '{"v":1,"test":false}', now + 500);
    expect(updated.bundle_json).toBe('{"v":1,"test":false}');
    expect(updated.updated_at_ms).toBe(now + 500);

    await adapter.close();
  });
});

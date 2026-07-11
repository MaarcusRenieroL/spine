import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  OwnerAlreadyExistsError,
  SqliteServerDbAdapter,
  openSqliteDb,
  runSqliteMigrations,
} from "../index.js";

describe("@spine/db", () => {
  it("opens file-backed SQLite in WAL mode and runs idempotent migrations", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "spine-db-test-"));
    const dbPath = path.join(tmpDir, "test.db");

    try {
      const db = openSqliteDb(dbPath);
      const modeRow = db.prepare("PRAGMA journal_mode;").get() as { journal_mode: string };
      expect(modeRow.journal_mode).toBe("wal");

      runSqliteMigrations(db);
      runSqliteMigrations(db);
      db.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("enforces strict single-owner lock and updates settings", async () => {
    const db = openSqliteDb(":memory:");
    runSqliteMigrations(db);
    const adapter = new SqliteServerDbAdapter(db);
    const now = Date.now();

    await adapter.createOwnerUser({
      user: {
        id: "user-1",
        email: "owner@spine.local",
        name: "Owner",
        two_factor_enabled: false,
        biometric_enabled: true,
        enabled_modules_json: JSON.stringify(["today", "tasks"]),
        appearance_theme: "light",
        recovery_key_hash: "hash",
        created_at_ms: now,
        updated_at_ms: now,
      },
      account: {
        id: "acc-1",
        user_id: "user-1",
        provider_id: "credential",
        account_id: "owner@spine.local",
        password_hash: "pw-hash",
        created_at_ms: now,
        updated_at_ms: now,
      },
      twoFactor: {
        id: "tf-1",
        user_id: "user-1",
        secret_enc_json: "{}",
        backup_codes_json: "[]",
        verified: false,
        created_at_ms: now,
        updated_at_ms: now,
      },
    });

    await expect(
      adapter.createOwnerUser({
        user: {
          id: "user-2",
          email: "second@spine.local",
          name: "Second",
          two_factor_enabled: false,
          biometric_enabled: true,
          enabled_modules_json: "[]",
          appearance_theme: "light",
          recovery_key_hash: "hash",
          created_at_ms: now,
          updated_at_ms: now,
        },
        account: {
          id: "acc-2",
          user_id: "user-2",
          provider_id: "credential",
          account_id: "second@spine.local",
          password_hash: "pw-hash",
          created_at_ms: now,
          updated_at_ms: now,
        },
        twoFactor: {
          id: "tf-2",
          user_id: "user-2",
          secret_enc_json: "{}",
          backup_codes_json: "[]",
          verified: false,
          created_at_ms: now,
          updated_at_ms: now,
        },
      }),
    ).rejects.toThrow(OwnerAlreadyExistsError);

    const updated = await adapter.updateUserSettings({
      user_id: "user-1",
      name: "Maarcus",
      appearance_theme: "dark",
      updated_at_ms: now + 100,
    });
    expect(updated.name).toBe("Maarcus");
    expect(updated.appearance_theme).toBe("dark");

    await adapter.close();
  });
});

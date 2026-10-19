import { randomBytes } from "@spine/crypto";
import { describe, expect, it } from "vitest";
import {
  LocalDatabase,
  computeLiveTotp,
  estimatePasswordEntropyBits,
  initLocalDatabase,
  parseTotpInput,
} from "../index.js";
import type { SqliteParam } from "../sqlite/index.js";
import { NodeSqliteExecutor } from "../testing/node-sqlite-executor.js";
import { VaultService } from "../vault/index.js";

async function setupLocalDb(): Promise<LocalDatabase> {
  const executor = new NodeSqliteExecutor(":memory:");
  await initLocalDatabase(executor);
  return new LocalDatabase(executor);
}

class FailingHistoryDeleteExecutor extends NodeSqliteExecutor {
  failHistoryDeletes = false;

  override async run(
    sql: string,
    params: readonly SqliteParam[] = [],
  ): Promise<{ changes: number }> {
    if (this.failHistoryDeletes && sql.includes("UPDATE vault_item_history SET deleted_at_ms")) {
      throw new Error("simulated history deletion failure");
    }
    return super.run(sql, params);
  }
}

describe("Vault correctness", () => {
  it("honors otpauth algorithms and rejects unsupported OTP types", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA====";
    const uri = `otpauth://totp/Spine:owner@example.com?secret=${secret}&issuer=Spine&algorithm=SHA256&digits=8&period=30`;

    const parsed = parseTotpInput(uri);
    expect(parsed.algorithm).toBe("SHA256");
    expect(parsed.digits).toBe(8);
    expect(computeLiveTotp(uri, 59_000).code).toBe("46119246");

    expect(() =>
      parseTotpInput("otpauth://hotp/Spine:owner@example.com?secret=JBSWY3DPEHPK3PXP&counter=1"),
    ).toThrow(/Unsupported otpauth type/);
    expect(() =>
      parseTotpInput(
        "otpauth://totp/Spine:owner@example.com?secret=JBSWY3DPEHPK3PXP&algorithm=MD5",
      ),
    ).toThrow(/Unsupported TOTP algorithm/);
    expect(() => parseTotpInput("https://example.com/secret")).toThrow(
      /Unsupported TOTP URI scheme/,
    );
  });

  it("lists and paginates more than 200 vault items", async () => {
    const db = await setupLocalDb();
    const vault = new VaultService(db);
    const dek = randomBytes(32);

    for (let index = 0; index < 205; index++) {
      await vault.createItem(dek, {
        item_type: "LOGIN",
        secret: { title: `Item ${String(index).padStart(3, "0")}` },
      });
    }

    expect(await db.listEntities("vault_item")).toHaveLength(205);
    expect(await vault.listItems(dek)).toHaveLength(205);
    expect(await vault.listItems(dek, { limit: 25 })).toHaveLength(25);
    expect(await vault.listItems(dek, { limit: 25, offset: 200 })).toHaveLength(5);
    expect(await db.listEntities("vault_item", { limit: 5, offset: 200 })).toHaveLength(5);
  });

  it("lists and paginates more than 200 vault history entries", async () => {
    const db = await setupLocalDb();
    const vault = new VaultService(db);
    const dek = randomBytes(32);
    const created = await vault.createItem(dek, {
      item_type: "LOGIN",
      secret: { title: "History", password: "InitialPassword#1" },
    });

    for (let index = 0; index < 205; index++) {
      await vault.rotatePassword(dek, created.id, `RotatedPassword#${String(index)}`);
    }

    expect(await vault.getItemHistory(dek, created.id)).toHaveLength(205);
    expect(await vault.getItemHistory(dek, created.id, { limit: 10 })).toHaveLength(10);
    expect(await vault.getItemHistory(dek, created.id, { limit: 10, offset: 200 })).toHaveLength(5);
  });

  it("tombstones an item and its history together", async () => {
    const db = await setupLocalDb();
    const vault = new VaultService(db);
    const dek = randomBytes(32);
    const created = await vault.createItem(dek, {
      item_type: "LOGIN",
      secret: { title: "Delete me", password: "InitialPassword#1" },
    });
    await vault.rotatePassword(dek, created.id, "ReplacementPassword#2");

    await vault.deleteItem(created.id);

    expect(await vault.listItems(dek)).toHaveLength(0);
    expect(await vault.getItemHistory(dek, created.id)).toHaveLength(0);
    const deletedHistory = await db.listEntities("vault_item_history", {
      includeDeleted: true,
    });
    expect(deletedHistory).toHaveLength(1);
    expect(deletedHistory[0]?.deleted_at_ms).not.toBeNull();
  });

  it("rolls back the item tombstone when a history tombstone fails", async () => {
    const executor = new FailingHistoryDeleteExecutor(":memory:");
    await initLocalDatabase(executor);
    const db = new LocalDatabase(executor);
    const vault = new VaultService(db);
    const dek = randomBytes(32);
    const created = await vault.createItem(dek, {
      item_type: "LOGIN",
      secret: { title: "Atomic delete", password: "InitialPassword#1" },
    });
    await vault.rotatePassword(dek, created.id, "ReplacementPassword#2");

    executor.failHistoryDeletes = true;
    await expect(vault.deleteItem(created.id)).rejects.toThrow(
      /simulated history deletion failure/,
    );

    expect(await vault.listItems(dek)).toHaveLength(1);
    expect(await vault.getItemHistory(dek, created.id)).toHaveLength(1);
  });

  it("removes fields owned by other item types when the type changes", async () => {
    const db = await setupLocalDb();
    const vault = new VaultService(db);
    const dek = randomBytes(32);
    const created = await vault.createItem(dek, {
      item_type: "LOGIN",
      secret: {
        title: "Type migration",
        username: "owner",
        email: "owner@example.com",
        password: "Password#1",
        urls: ["https://example.com"],
        totp_secret: "JBSWY3DPEHPK3PXP",
        notes: "Shared note",
      },
    });

    const updated = await vault.updateItem(dek, created.id, {
      item_type: "CARD",
      secret: {
        cardholder_name: "Owner",
        card_number: "4111111111111111",
        card_brand: "Visa",
      },
    });

    expect(updated.item_type).toBe("CARD");
    expect(updated.secret.card_number).toBe("4111111111111111");
    expect(updated.secret.username).toBeUndefined();
    expect(updated.secret.email).toBeUndefined();
    expect(updated.secret.password).toBeUndefined();
    expect(updated.secret.urls).toBeUndefined();
    expect(updated.secret.totp_secret).toBeUndefined();
    expect(updated.secret.notes).toBe("Shared note");
  });

  it("preserves used flags when recovery codes are edited", async () => {
    const db = await setupLocalDb();
    const vault = new VaultService(db);
    const dek = randomBytes(32);
    const created = await vault.createItem(dek, {
      item_type: "RECOVERY_CODES",
      secret: {
        title: "Recovery codes",
        service_name: "Example",
        recovery_codes: [
          { code: "AAAA-BBBB", used: true },
          { code: "CCCC-DDDD", used: false },
        ],
      },
    });

    const updated = await vault.updateItem(dek, created.id, {
      secret: {
        recovery_codes: [
          { code: "AAAABBBB", used: false },
          { code: "EEEE-FFFF", used: false },
        ],
      },
    });

    expect(updated.secret.recovery_codes?.[0]?.used).toBe(true);
    expect(updated.secret.recovery_codes?.[1]?.used).toBe(false);
  });

  it("searches decrypted identifiers without indexing them in FTS", async () => {
    const db = await setupLocalDb();
    const vault = new VaultService(db);
    const dek = randomBytes(32);
    await vault.createItem(dek, {
      item_type: "CARD",
      secret: { title: "Primary card", card_number: "4111111111111111" },
    });
    await vault.createItem(dek, {
      item_type: "BANK_ACCOUNT",
      secret: { title: "Primary bank", account_number: "ACCT-998877" },
    });
    await vault.createItem(dek, {
      item_type: "PASSKEY",
      secret: { title: "Primary passkey", credential_id: "credential-123" },
    });

    expect(await vault.listItems(dek, { query: "4111111111111111" })).toHaveLength(1);
    expect(await vault.listItems(dek, { query: "ACCT-998877" })).toHaveLength(1);
    expect(await vault.listItems(dek, { query: "credential-123" })).toHaveLength(1);
    expect(await db.searchFts("4111111111111111")).toHaveLength(0);
    expect(await db.searchFts("credential-123")).toHaveLength(0);
  });

  it("penalizes repeated and patterned passwords in entropy estimates", () => {
    expect(estimatePasswordEntropyBits("aaaaaaaa")).toBe(0);
    expect(estimatePasswordEntropyBits("abababababab")).toBeLessThan(
      estimatePasswordEntropyBits("aB3dF7hJ9kL2"),
    );
    expect(estimatePasswordEntropyBits("abcdefgh")).toBeLessThan(30);
    expect(estimatePasswordEntropyBits("aB3dF7hJ9kL2")).toBeGreaterThan(40);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const sqliteMocks = vi.hoisted(() => ({
  deleteDatabaseAsync: vi.fn(),
  openDatabaseAsync: vi.fn(),
}));

const secureStoreMocks = vi.hoisted(() => {
  const store = new Map<string, string>();
  return {
    store,
    getItemAsync: vi.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

vi.mock("expo-sqlite", () => sqliteMocks);

vi.mock("expo-secure-store", () => ({
  getItemAsync: secureStoreMocks.getItemAsync,
  setItemAsync: secureStoreMocks.setItemAsync,
  deleteItemAsync: secureStoreMocks.deleteItemAsync,
}));

vi.mock("@spine/core", () => ({
  LocalDatabase: class {},
  initLocalDatabase: vi.fn(),
}));

import { createAccountScopeId } from "../lib/account-scope";
import { getLocalDb, isLocalDbScopeBlocked, purgeLocalDbScope } from "../lib/local-db";

const scope = { serverUrl: "https://spine.example", userId: "user-1" };
const scopeId = createAccountScopeId(scope);
const QUARANTINE_KEY = "spine.localdb.quarantine.v1";
const scopeDatabaseName = `spine-${scopeId}.db`;

describe("local database deletion quarantine", () => {
  beforeEach(() => {
    sqliteMocks.deleteDatabaseAsync.mockReset();
    sqliteMocks.openDatabaseAsync.mockReset();
    secureStoreMocks.store.clear();
  });

  it("keeps a failed account purge quarantined until a retry succeeds", async () => {
    let scopeDeleteAttempts = 0;
    sqliteMocks.deleteDatabaseAsync.mockImplementation(async (name: string) => {
      if (name !== scopeDatabaseName) return;
      scopeDeleteAttempts += 1;
      if (scopeDeleteAttempts === 1) throw new Error("database is locked");
    });

    await expect(purgeLocalDbScope(scope)).rejects.toThrow("Failed to purge");
    expect(isLocalDbScopeBlocked(scopeId)).toBe(true);
    expect(secureStoreMocks.setItemAsync).toHaveBeenCalledWith(
      QUARANTINE_KEY,
      JSON.stringify([scopeId]),
    );
    await expect(getLocalDb(scopeId)).rejects.toThrow("quarantined");

    await expect(purgeLocalDbScope(scope)).resolves.toBeUndefined();
    expect(secureStoreMocks.deleteItemAsync).toHaveBeenCalledWith(QUARANTINE_KEY);
  });

  it("restores the quarantine marker after a process restart", async () => {
    secureStoreMocks.store.set(QUARANTINE_KEY, JSON.stringify([scopeId]));
    vi.resetModules();

    const freshLocalDb = await import("../lib/local-db");

    await expect(freshLocalDb.getLocalDb(scopeId)).rejects.toThrow("quarantined");
  });
});

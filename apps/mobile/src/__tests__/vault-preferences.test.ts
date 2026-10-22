import { describe, expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({
  deleteItemAsync: vi.fn(),
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
}));

import { DEFAULT_VAULT_PREFERENCES, normalizeVaultPreferences } from "../lib/vault-preferences";

describe("vault preferences", () => {
  it("keeps the documented clipboard range", () => {
    expect(normalizeVaultPreferences({ clipboardClearSec: 14 }).clipboardClearSec).toBe(20);
    expect(normalizeVaultPreferences({ clipboardClearSec: 31 }).clipboardClearSec).toBe(20);
    expect(normalizeVaultPreferences({ clipboardClearSec: 15 }).clipboardClearSec).toBe(15);
    expect(normalizeVaultPreferences({ clipboardClearSec: 30 }).clipboardClearSec).toBe(30);
  });

  it("accepts only whole, non-negative auto-lock intervals", () => {
    expect(normalizeVaultPreferences({ autoLockTimeoutSec: -1 }).autoLockTimeoutSec).toBe(
      DEFAULT_VAULT_PREFERENCES.autoLockTimeoutSec,
    );
    expect(normalizeVaultPreferences({ autoLockTimeoutSec: 1.5 }).autoLockTimeoutSec).toBe(
      DEFAULT_VAULT_PREFERENCES.autoLockTimeoutSec,
    );
    expect(normalizeVaultPreferences({ autoLockTimeoutSec: 0 }).autoLockTimeoutSec).toBe(0);
    expect(normalizeVaultPreferences({ autoLockTimeoutSec: 900 }).autoLockTimeoutSec).toBe(900);
  });
});

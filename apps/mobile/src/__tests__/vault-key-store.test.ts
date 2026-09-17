import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cryptoMocks = vi.hoisted(() => ({
  createVaultKeyBundleAsync: vi.fn(),
  rewrapDekWithNewMasterPasswordAsync: vi.fn(),
  unwrapDekWithMasterPasswordAsync: vi.fn(),
}));

const cacheMocks = vi.hoisted(() => ({
  clearRecoveryKeyDraft: vi.fn(),
  fingerprintVaultRecoveryBundle: vi.fn(() => "a".repeat(64)),
  loadRecoveryKeyDraft: vi.fn(),
  saveCachedVaultKeyBundle: vi.fn(),
  saveRecoveryKeyDraft: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  serverUrl: "https://spine.example",
  user: { id: "user-1" } as { id: string } | null,
  tokens: { access_token: "access", refresh_token: "refresh" } as {
    access_token: string;
    refresh_token: string;
  } | null,
}));

vi.mock("@spine/crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@spine/crypto")>();
  return {
    ...actual,
    createVaultKeyBundleAsync: cryptoMocks.createVaultKeyBundleAsync,
    rewrapDekWithNewMasterPasswordAsync: cryptoMocks.rewrapDekWithNewMasterPasswordAsync,
    unwrapDekWithMasterPasswordAsync: cryptoMocks.unwrapDekWithMasterPasswordAsync,
  };
});

vi.mock("../state/auth-store", () => ({
  useAuthStore: {
    getState: () => authState,
    setState: (patch: Record<string, unknown>) => Object.assign(authState, patch),
  },
}));

vi.mock("../lib/clipboard", () => ({
  clearSensitiveClipboard: vi.fn(),
  setSensitiveClipboardClearDuration: vi.fn(),
}));

vi.mock("../lib/secure-storage", () => ({
  clearTokens: vi.fn(),
  saveTokens: vi.fn(),
}));

vi.mock("../lib/vault-key-cache", () => ({
  clearCachedVaultKeyBundle: vi.fn(),
  clearRecoveryKeyDraft: cacheMocks.clearRecoveryKeyDraft,
  fingerprintVaultRecoveryBundle: cacheMocks.fingerprintVaultRecoveryBundle,
  loadCachedVaultKeyBundle: vi.fn(),
  loadRecoveryKeyDraft: cacheMocks.loadRecoveryKeyDraft,
  saveCachedVaultKeyBundle: cacheMocks.saveCachedVaultKeyBundle,
  saveRecoveryKeyDraft: cacheMocks.saveRecoveryKeyDraft,
}));

vi.mock("../lib/vault-dek-storage", () => ({
  clearBiometricVaultDek: vi.fn(),
  isBiometricVaultDekStored: vi.fn(),
  loadBiometricVaultDek: vi.fn(),
  saveBiometricVaultDek: vi.fn(),
}));

vi.mock("../lib/vault-kdf", () => ({
  NativeVaultKdfError: class NativeVaultKdfError extends Error {},
  deriveVaultKeyNative: vi.fn(),
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

import { useVaultKeyStore } from "../state/vault-key-store";

describe("vault key lifecycle", () => {
  beforeEach(() => {
    authState.serverUrl = "https://spine.example";
    authState.user = { id: "user-1" };
    authState.tokens = { access_token: "access", refresh_token: "refresh" };
    cryptoMocks.createVaultKeyBundleAsync.mockReset();
    cryptoMocks.rewrapDekWithNewMasterPasswordAsync.mockReset();
    cryptoMocks.unwrapDekWithMasterPasswordAsync.mockReset();
    cacheMocks.clearRecoveryKeyDraft.mockReset();
    cacheMocks.fingerprintVaultRecoveryBundle.mockClear();
    cacheMocks.loadRecoveryKeyDraft.mockReset();
    cacheMocks.loadRecoveryKeyDraft.mockResolvedValue(null);
    cacheMocks.saveCachedVaultKeyBundle.mockReset();
    cacheMocks.saveCachedVaultKeyBundle.mockResolvedValue(undefined);
    cacheMocks.saveRecoveryKeyDraft.mockReset();
    useVaultKeyStore.setState({
      configured: true,
      configurationStatus: "configured",
      unlocked: false,
      bundle: null,
      dek: null,
      pendingRecoveryWords: [],
      recoveryAcknowledged: true,
      recoveryDraftMatchesBundle: null,
      loading: false,
      error: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("never exposes the mutable store-owned DEK", () => {
    const original = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
    useVaultKeyStore.setState({ dek: original, unlocked: true });

    const operationKey = useVaultKeyStore.getState().requireDek();
    useVaultKeyStore.getState().lockVault();

    expect(operationKey).not.toBe(original);
    expect(operationKey.some((byte) => byte !== 0)).toBe(true);
    expect(original.every((byte) => byte === 0)).toBe(true);
    expect(useVaultKeyStore.getState().dek).toBeNull();
    expect(useVaultKeyStore.getState().unlocked).toBe(false);
  });

  it("preserves the recovery key when Vault creation fails after the request is sent", async () => {
    const recoveryWords = Array.from({ length: 24 }, (_, index) => `word-${index + 1}`);
    cryptoMocks.createVaultKeyBundleAsync.mockResolvedValue({
      bundle: { v: 1 },
      dek: Uint8Array.from({ length: 32 }, () => 7),
      recoveryKey: recoveryWords.join(" "),
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network lost")));
    useVaultKeyStore.setState({
      configured: false,
      configurationStatus: "unconfigured",
    });

    await expect(
      useVaultKeyStore.getState().setupVaultMasterPassword("VaultPassword#1"),
    ).resolves.toBe(false);

    expect(cacheMocks.saveRecoveryKeyDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        version: 1,
        words: recoveryWords,
        bundleFingerprint: "a".repeat(64),
      }),
      expect.any(String),
    );
    expect(cacheMocks.clearRecoveryKeyDraft).not.toHaveBeenCalled();
    expect(useVaultKeyStore.getState().pendingRecoveryWords).toEqual(recoveryWords);
    expect(useVaultKeyStore.getState().recoveryAcknowledged).toBe(false);
    expect(useVaultKeyStore.getState().error).toContain("Recovery Key is preserved");
  });

  it("does not reopen the Vault when an async unlock finishes after lock", async () => {
    let resolveUnlock!: (value: Uint8Array) => void;
    cryptoMocks.unwrapDekWithMasterPasswordAsync.mockImplementation(
      () =>
        new Promise<Uint8Array>((resolve) => {
          resolveUnlock = resolve;
        }),
    );
    useVaultKeyStore.setState({
      bundle: { v: 1 } as never,
    });

    const unlock = useVaultKeyStore.getState().unlockWithMasterPassword("VaultPassword#1");
    await new Promise((resolve) => setTimeout(resolve, 25));
    useVaultKeyStore.getState().lockVault();
    resolveUnlock(Uint8Array.from({ length: 32 }, () => 7));

    await expect(unlock).resolves.toBe(false);
    expect(useVaultKeyStore.getState().unlocked).toBe(false);
    expect(useVaultKeyStore.getState().dek).toBeNull();
  });

  it("refuses to acknowledge a Recovery Key that does not match the current Vault", async () => {
    const words = Array.from({ length: 24 }, (_, index) => `word-${index + 1}`);
    useVaultKeyStore.setState({
      bundle: { v: 1 } as never,
      pendingRecoveryWords: words,
      recoveryAcknowledged: false,
    });
    cacheMocks.loadRecoveryKeyDraft.mockResolvedValue({
      version: 1,
      words,
      bundleFingerprint: "b".repeat(64),
      createdAtMs: 1,
    });

    await useVaultKeyStore.getState().acknowledgeRecoveryKey();

    expect(cacheMocks.clearRecoveryKeyDraft).not.toHaveBeenCalled();
    expect(useVaultKeyStore.getState().recoveryDraftMatchesBundle).toBe(false);
    expect(useVaultKeyStore.getState().pendingRecoveryWords).toEqual(words);
    expect(useVaultKeyStore.getState().error).toContain("does not match");
  });

  it("discards a mismatched Recovery Key only when explicitly requested", async () => {
    const words = Array.from({ length: 24 }, (_, index) => `word-${index + 1}`);
    useVaultKeyStore.setState({
      bundle: { v: 1 } as never,
      pendingRecoveryWords: words,
      recoveryAcknowledged: false,
      recoveryDraftMatchesBundle: false,
    });

    await useVaultKeyStore.getState().discardRecoveryKeyDraft();

    expect(cacheMocks.clearRecoveryKeyDraft).toHaveBeenCalledWith(expect.any(String));
    expect(useVaultKeyStore.getState().pendingRecoveryWords).toEqual([]);
    expect(useVaultKeyStore.getState().recoveryAcknowledged).toBe(true);
    expect(useVaultKeyStore.getState().recoveryDraftMatchesBundle).toBeNull();
  });

  it("adopts a server-committed Master Password change after an interrupted response", async () => {
    const oldBundle = { v: 1 } as never;
    const nextBundle = { v: 1, revision: 0, changed: true } as never;
    const serverBundle = { v: 1, revision: 1 } as never;
    const dek = Uint8Array.from({ length: 32 }, () => 3);
    useVaultKeyStore.setState({ bundle: oldBundle });
    cryptoMocks.unwrapDekWithMasterPasswordAsync.mockResolvedValue(dek);
    cryptoMocks.rewrapDekWithNewMasterPasswordAsync.mockResolvedValue(nextBundle);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") throw new Error("connection reset after request");
        return new Response(JSON.stringify({ configured: true, bundle: serverBundle }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    await expect(
      useVaultKeyStore.getState().changeMasterPassword("OldPassword#1", "NewPassword#1"),
    ).resolves.toBe(true);

    expect(useVaultKeyStore.getState().bundle).toEqual(serverBundle);
    expect(useVaultKeyStore.getState().unlocked).toBe(true);
    expect(useVaultKeyStore.getState().loading).toBe(false);
    expect(useVaultKeyStore.getState().error).toContain("confirmed");
  });
});

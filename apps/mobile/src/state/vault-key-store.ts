import { SpineApiClient } from "@spine/api-client";
import {
  ARGON2ID_VAULT_PARAMS,
  createVaultKeyBundleAsync,
  rewrapDekWithNewMasterPasswordAsync,
  unwrapDekWithMasterPasswordAsync,
  unwrapDekWithRecoveryKey,
  zeroizeBytes,
} from "@spine/crypto";
import type { VaultKeyBundle } from "@spine/types";
import { create } from "zustand";
import { clearTokens, saveTokens } from "../lib/secure-storage";
import {
  clearBiometricVaultDek,
  isBiometricVaultDekStored,
  loadBiometricVaultDek,
  saveBiometricVaultDek,
} from "../lib/vault-dek-storage";
import { NativeVaultKdfError, deriveVaultKeyNative } from "../lib/vault-kdf";
import { useAuthStore } from "./auth-store";

interface VaultKeyState {
  configured: boolean;
  unlocked: boolean;
  bundle: VaultKeyBundle | null;
  dek: Uint8Array | null;
  biometricVaultEnabled: boolean;
  pendingRecoveryWords: string[];
  fetching: boolean;
  loading: boolean;
  error: string | null;

  clearError: () => void;
  fetchVaultKeys: () => Promise<void>;
  setupVaultMasterPassword: (masterPassword: string) => Promise<boolean>;
  acknowledgeRecoveryKey: () => void;
  unlockWithMasterPassword: (masterPassword: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  setBiometricVaultEnabled: (enabled: boolean) => Promise<void>;
  changeMasterPassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  recoverWithRecoveryKey: (recoveryKey: string, newMasterPassword: string) => Promise<boolean>;
  lockVault: () => void;
  requireDek: () => Uint8Array;
  resetVaultState: () => Promise<void>;
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 16));
}

function needsVaultKdfUpgrade(bundle: VaultKeyBundle): boolean {
  const current = bundle.kdf_params;
  const target = ARGON2ID_VAULT_PARAMS;
  return (
    current.m !== target.m ||
    current.t !== target.t ||
    current.p !== target.p ||
    current.dkLen !== target.dkLen
  );
}

function vaultOperationError(error: unknown, fallback: string): string {
  return error instanceof NativeVaultKdfError ? error.message : fallback;
}

function makeVaultClient(): SpineApiClient {
  const auth = useAuthStore.getState();
  return new SpineApiClient({
    baseUrl: auth.serverUrl.replace(/\/+$/, ""),
    getAccessToken: () => useAuthStore.getState().tokens?.access_token ?? null,
    getRefreshToken: () => useAuthStore.getState().tokens?.refresh_token ?? null,
    onTokensUpdated: (tokens) => {
      useAuthStore.setState({ tokens });
      if (tokens) {
        void saveTokens(tokens);
      } else {
        void clearTokens();
      }
    },
  });
}

export const useVaultKeyStore = create<VaultKeyState>((set, get) => ({
  configured: false,
  unlocked: false,
  bundle: null,
  dek: null,
  biometricVaultEnabled: false,
  pendingRecoveryWords: [],
  fetching: false,
  loading: false,
  error: null,

  clearError: () => set({ error: null }),

  fetchVaultKeys: async () => {
    const auth = useAuthStore.getState();
    if (!auth.tokens?.access_token) return;
    set({ fetching: true, error: null });
    try {
      const res = await makeVaultClient().getVaultKeys();
      if (!res.ok || !res.data) {
        set({ fetching: false, error: res.error ?? "Failed to load vault keys" });
        return;
      }
      const cachedBiometric = await isBiometricVaultDekStored();
      set({
        configured: res.data.configured,
        bundle: res.data.bundle,
        biometricVaultEnabled: cachedBiometric,
        fetching: false,
      });
    } catch (err) {
      set({
        fetching: false,
        error: err instanceof Error ? err.message : "Failed to load vault keys",
      });
    }
  },

  setupVaultMasterPassword: async (masterPassword) => {
    set({ loading: true, error: null });
    try {
      await yieldToUi();
      const { bundle, dek, recoveryKey } = await createVaultKeyBundleAsync({
        masterPassword,
        kdfParams: ARGON2ID_VAULT_PARAMS,
        deriveKey: deriveVaultKeyNative,
      });
      const res = await makeVaultClient().saveVaultKeys({ bundle });
      if (!res.ok || !res.data) {
        zeroizeBytes(dek);
        set({ loading: false, error: res.error ?? "Failed to save vault key bundle" });
        return false;
      }
      set({
        configured: true,
        unlocked: true,
        bundle: res.data.bundle,
        dek,
        pendingRecoveryWords: recoveryKey.split(" "),
        loading: false,
      });
      return true;
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to set up Vault Master Password",
      });
      return false;
    }
  },

  acknowledgeRecoveryKey: () => set({ pendingRecoveryWords: [] }),

  unlockWithMasterPassword: async (masterPassword) => {
    const bundle = get().bundle;
    if (!bundle) {
      set({ error: "Vault Master Password is not configured yet" });
      return false;
    }
    set({ loading: true, error: null });
    try {
      await yieldToUi();
      const dek = await unwrapDekWithMasterPasswordAsync(
        bundle,
        masterPassword,
        deriveVaultKeyNative,
      );
      let activeBundle = bundle;

      // Upgrade bundles created by older clients once, before exposing the DEK.
      // Awaiting avoids rewrapping a DEK that lockVault() could zeroize mid-task.
      if (needsVaultKdfUpgrade(bundle)) {
        try {
          const nextBundle = await rewrapDekWithNewMasterPasswordAsync(
            bundle,
            dek,
            masterPassword,
            ARGON2ID_VAULT_PARAMS,
            deriveVaultKeyNative,
          );
          const res = await makeVaultClient().saveVaultKeys({ bundle: nextBundle });
          if (res.ok && res.data?.bundle) {
            activeBundle = res.data.bundle;
          }
        } catch {
          // Non-fatal: unlock with the existing bundle and retry next time.
        }
      }

      if (get().biometricVaultEnabled) {
        await saveBiometricVaultDek(dek);
      }
      set({ bundle: activeBundle, dek, unlocked: true, loading: false });
      return true;
    } catch (error) {
      set({
        loading: false,
        error: vaultOperationError(error, "Incorrect Vault Master Password"),
      });
      return false;
    }
  },

  unlockWithBiometrics: async () => {
    set({ loading: true, error: null });
    try {
      if (!(await isBiometricVaultDekStored())) {
        set({
          loading: false,
          biometricVaultEnabled: false,
          error: "Unlock once with your Master Password to re-enable biometrics",
        });
        return false;
      }
      // SecureStore enforces the OS biometric/passcode prompt before releasing
      // the DEK, so there is no separate authenticateBiometric() call here.
      const dek = await loadBiometricVaultDek();
      if (!dek) {
        set({
          loading: false,
          error: "Biometric unlock was cancelled or failed. Use your Master Password.",
        });
        return false;
      }
      set({ dek, unlocked: true, loading: false });
      return true;
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Biometric unlock failed",
      });
      return false;
    }
  },

  setBiometricVaultEnabled: async (enabled) => {
    if (enabled) {
      const dek = get().dek;
      if (!dek) {
        set({ error: "Unlock your vault first to enable biometric unlock" });
        return;
      }
      await saveBiometricVaultDek(dek);
      set({ biometricVaultEnabled: true, error: null });
    } else {
      await clearBiometricVaultDek();
      set({ biometricVaultEnabled: false, error: null });
    }
  },

  changeMasterPassword: async (currentPassword, newPassword) => {
    const bundle = get().bundle;
    if (!bundle) return false;
    set({ loading: true, error: null });
    try {
      await yieldToUi();
      const dek = await unwrapDekWithMasterPasswordAsync(
        bundle,
        currentPassword,
        deriveVaultKeyNative,
      );
      const nextBundle = await rewrapDekWithNewMasterPasswordAsync(
        bundle,
        dek,
        newPassword,
        ARGON2ID_VAULT_PARAMS,
        deriveVaultKeyNative,
      );
      const res = await makeVaultClient().saveVaultKeys({ bundle: nextBundle });
      if (!res.ok || !res.data) {
        zeroizeBytes(dek);
        set({ loading: false, error: res.error ?? "Failed to update Master Password" });
        return false;
      }
      zeroizeBytes(get().dek);
      if (get().biometricVaultEnabled) {
        await saveBiometricVaultDek(dek);
      }
      set({ bundle: res.data.bundle, dek, unlocked: true, loading: false });
      return true;
    } catch (error) {
      set({
        loading: false,
        error: vaultOperationError(error, "Current Vault Master Password is incorrect"),
      });
      return false;
    }
  },

  recoverWithRecoveryKey: async (recoveryKey, newMasterPassword) => {
    const bundle = get().bundle;
    if (!bundle) return false;
    set({ loading: true, error: null });
    try {
      await yieldToUi();
      const dek = unwrapDekWithRecoveryKey(bundle, recoveryKey);
      const nextBundle = await rewrapDekWithNewMasterPasswordAsync(
        bundle,
        dek,
        newMasterPassword,
        ARGON2ID_VAULT_PARAMS,
        deriveVaultKeyNative,
      );
      const res = await makeVaultClient().saveVaultKeys({ bundle: nextBundle });
      if (!res.ok || !res.data) {
        zeroizeBytes(dek);
        set({ loading: false, error: res.error ?? "Failed to save recovered vault bundle" });
        return false;
      }
      zeroizeBytes(get().dek);
      if (get().biometricVaultEnabled) {
        await saveBiometricVaultDek(dek);
      }
      set({ bundle: res.data.bundle, dek, unlocked: true, loading: false });
      return true;
    } catch (error) {
      set({
        loading: false,
        error: vaultOperationError(error, "Invalid 24-word Vault Recovery Key"),
      });
      return false;
    }
  },

  lockVault: () => {
    zeroizeBytes(get().dek);
    set({ dek: null, unlocked: false });
  },

  requireDek: () => {
    const dek = get().dek;
    if (!dek) {
      throw new Error("Vault is locked");
    }
    return dek;
  },

  resetVaultState: async () => {
    zeroizeBytes(get().dek);
    await clearBiometricVaultDek();
    set({
      configured: false,
      unlocked: false,
      bundle: null,
      dek: null,
      biometricVaultEnabled: false,
      pendingRecoveryWords: [],
      fetching: false,
      loading: false,
      error: null,
    });
  },
}));

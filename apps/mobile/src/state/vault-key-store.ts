import { SpineApiClient } from "@spine/api-client";
import {
  ARGON2ID_VAULT_PARAMS,
  createVaultKeyBundleAsync,
  rewrapDekWithNewMasterPasswordAsync,
  unwrapDekWithMasterPasswordAsync,
  unwrapDekWithRecoveryKey,
  zeroizeBytes,
} from "@spine/crypto";
import { type VaultKeyBundle, getVaultKeyBundleRevision } from "@spine/types";
import { create } from "zustand";
import { createAccountScopeId } from "../lib/account-scope";
import { clearSensitiveClipboard, setSensitiveClipboardClearDuration } from "../lib/clipboard";
import { clearTokens, saveTokens } from "../lib/secure-storage";
import {
  clearBiometricVaultDek,
  isBiometricVaultDekStored,
  loadBiometricVaultDek,
  saveBiometricVaultDek,
} from "../lib/vault-dek-storage";
import { NativeVaultKdfError, deriveVaultKeyNative } from "../lib/vault-kdf";
import {
  type VaultRecoveryKeyDraft,
  clearCachedVaultKeyBundle,
  clearRecoveryKeyDraft,
  fingerprintVaultRecoveryBundle,
  loadCachedVaultKeyBundle,
  loadRecoveryKeyDraft,
  saveCachedVaultKeyBundle,
  saveRecoveryKeyDraft,
} from "../lib/vault-key-cache";
import {
  DEFAULT_VAULT_PREFERENCES,
  type VaultPreferences,
  clearVaultPreferences,
  loadVaultPreferences,
  normalizeVaultPreferences,
  saveVaultPreferences,
} from "../lib/vault-preferences";
import { useAuthStore } from "./auth-store";

export type VaultConfigurationStatus = "unknown" | "unconfigured" | "configured";

export interface VaultOperationContext {
  scopeId: string;
  lockEpoch: number;
  loadGeneration: number;
}

interface VaultSessionSnapshot extends VaultOperationContext {
  serverUrl: string;
  accessToken: string | null;
  refreshToken: string | null;
}

interface VaultKeyState {
  configured: boolean;
  configurationStatus: VaultConfigurationStatus;
  unlocked: boolean;
  bundle: VaultKeyBundle | null;
  dek: Uint8Array | null;
  biometricVaultEnabled: boolean;
  recoveryAcknowledged: boolean;
  pendingRecoveryWords: string[];
  /** Whether the pending draft belongs to the currently configured server bundle. */
  recoveryDraftMatchesBundle: boolean | null;
  autoLockTimeoutSec: number;
  clipboardClearSec: number;
  preventScreenCapture: boolean;
  fetching: boolean;
  loading: boolean;
  error: string | null;

  clearError: () => void;
  fetchVaultKeys: () => Promise<void>;
  setupVaultMasterPassword: (masterPassword: string) => Promise<boolean>;
  acknowledgeRecoveryKey: () => Promise<void>;
  discardRecoveryKeyDraft: () => Promise<void>;
  unlockWithMasterPassword: (masterPassword: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  setBiometricVaultEnabled: (enabled: boolean) => Promise<void>;
  setVaultPreferences: (patch: Partial<VaultPreferences>) => Promise<void>;
  recordActivity: () => void;
  changeMasterPassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  recoverWithRecoveryKey: (recoveryKey: string, newMasterPassword: string) => Promise<boolean>;
  lockVault: () => void;
  requireDek: () => Uint8Array;
  resetVaultState: (options?: {
    preserveBundleCache?: boolean;
    preserveRecoveryDraft?: boolean;
    preservePreferences?: boolean;
    scopeId?: string | null;
  }) => Promise<void>;
}

let lockEpoch = 0;
let loadGeneration = 0;
let autoLockTimer: ReturnType<typeof setTimeout> | null = null;
const vaultOperationQueues = new Map<string, Promise<void>>();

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

function vaultKeyMutationError(
  error: string | undefined,
  code: string | undefined,
  fallback: string,
): string {
  if (code === "VAULT_KEY_REVISION_CONFLICT") {
    return "The Vault key was changed on another device. Unlock with the current credentials and retry.";
  }
  if (code === "VAULT_KEY_DEK_MISMATCH") {
    return "The Vault key update does not match the current encrypted Vault key.";
  }
  if (code === "VAULT_KEY_BUNDLE_ALREADY_EXISTS") {
    return "This account already has a Vault key. Refresh the Vault before making changes.";
  }
  return error ?? fallback;
}

function currentScopeId(): string | null {
  const auth = useAuthStore.getState();
  if (!auth.user) return null;
  return createAccountScopeId({ serverUrl: auth.serverUrl, userId: auth.user.id });
}

function requireScopeId(): string {
  const scopeId = currentScopeId();
  if (!scopeId) throw new Error("Vault requires an authenticated account");
  return scopeId;
}

function isCurrentContext(context: VaultOperationContext): boolean {
  return (
    context.lockEpoch === lockEpoch &&
    currentScopeId() === context.scopeId &&
    context.loadGeneration === loadGeneration
  );
}

export function captureVaultOperationContext(): VaultOperationContext {
  return { scopeId: requireScopeId(), lockEpoch, loadGeneration };
}

export function isVaultOperationContextCurrent(context: VaultOperationContext): boolean {
  return isCurrentContext(context);
}

export function incrementVaultLoadGeneration(): void {
  loadGeneration += 1;
}

function captureVaultSession(scopeId: string): VaultSessionSnapshot {
  const auth = useAuthStore.getState();
  if (currentScopeId() !== scopeId) {
    throw new Error("The authenticated Vault account changed");
  }
  return {
    scopeId,
    lockEpoch,
    loadGeneration,
    serverUrl: auth.serverUrl,
    accessToken: auth.tokens?.access_token ?? null,
    refreshToken: auth.tokens?.refresh_token ?? null,
  };
}

function makeVaultClient(snapshot: VaultSessionSnapshot): SpineApiClient {
  let activeAccessToken = snapshot.accessToken;
  let activeRefreshToken = snapshot.refreshToken;
  return new SpineApiClient({
    baseUrl: snapshot.serverUrl.replace(/\/+$/, ""),
    getAccessToken: () => activeAccessToken,
    getRefreshToken: () => activeRefreshToken,
    onTokensUpdated: (tokens) => {
      activeAccessToken = tokens?.access_token ?? null;
      activeRefreshToken = tokens?.refresh_token ?? null;
      if (currentScopeId() !== snapshot.scopeId) return;
      useAuthStore.setState({ tokens });
      if (tokens) {
        void saveTokens(tokens);
      } else {
        void clearTokens();
      }
    },
  });
}

/** Serializes Vault setup/fetch/credential mutations for one account scope. */
async function withVaultOperationLock<T>(scopeId: string, operation: () => Promise<T>): Promise<T> {
  const previous = vaultOperationQueues.get(scopeId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.catch(() => {}).then(() => gate);
  vaultOperationQueues.set(scopeId, tail);
  await previous.catch(() => {});
  try {
    return await operation();
  } finally {
    release();
    if (vaultOperationQueues.get(scopeId) === tail) vaultOperationQueues.delete(scopeId);
  }
}

function sameRecoveryDek(a: VaultKeyBundle, b: VaultKeyBundle): boolean {
  return fingerprintVaultRecoveryBundle(a) === fingerprintVaultRecoveryBundle(b);
}

async function persistBundle(bundle: VaultKeyBundle, scopeId: string): Promise<boolean> {
  try {
    await saveCachedVaultKeyBundle(bundle, scopeId);
    return true;
  } catch {
    await clearCachedVaultKeyBundle(scopeId).catch(() => {});
    return false;
  }
}

async function fetchServerBundle(client: SpineApiClient): Promise<VaultKeyBundle | null> {
  try {
    const response = await client.getVaultKeys();
    return response.ok && response.data?.configured && response.data.bundle
      ? response.data.bundle
      : null;
  } catch {
    return null;
  }
}

async function tryUnwrapWithMasterPassword(
  bundle: VaultKeyBundle,
  password: string,
): Promise<Uint8Array | null> {
  try {
    return await unwrapDekWithMasterPasswordAsync(bundle, password, deriveVaultKeyNative);
  } catch {
    return null;
  }
}

type VaultMutationReconciliation = "committed" | "not-committed" | "unverifiable";

/**
 * Resolves a Vault credential mutation whose response was lost or ambiguous.
 *
 * A network failure after `updateVaultKeys` may mean the server committed the
 * new bundle while the client saw an error. Adopting the old local bundle would
 * then leave the user unable to unlock. This re-reads the server bundle and
 * only reports "committed" when the new Master Password actually unwraps it.
 */
async function reconcileVaultMutation(
  client: SpineApiClient,
  attemptedBundle: VaultKeyBundle,
  newMasterPassword: string,
  context: VaultOperationContext,
): Promise<{ outcome: VaultMutationReconciliation; bundle: VaultKeyBundle | null }> {
  let serverBundle: VaultKeyBundle | null;
  try {
    const response = await client.getVaultKeys();
    if (!isCurrentContext(context)) return { outcome: "unverifiable", bundle: null };
    if (!response.ok || !response.data) return { outcome: "unverifiable", bundle: null };
    if (!response.data.configured || !response.data.bundle) {
      return { outcome: "not-committed", bundle: null };
    }
    serverBundle = response.data.bundle;
  } catch {
    return { outcome: "unverifiable", bundle: null };
  }

  if (!sameRecoveryDek(serverBundle, attemptedBundle)) {
    return { outcome: "not-committed", bundle: serverBundle };
  }

  const dek = await tryUnwrapWithMasterPassword(serverBundle, newMasterPassword);
  if (!isCurrentContext(context)) {
    zeroizeBytes(dek);
    return { outcome: "unverifiable", bundle: null };
  }
  if (!dek) return { outcome: "not-committed", bundle: serverBundle };
  zeroizeBytes(dek);
  return { outcome: "committed", bundle: serverBundle };
}

function reconciledMutationError(outcome: VaultMutationReconciliation): string {
  return outcome === "unverifiable"
    ? "Spine could not confirm whether the Vault credential change reached the server. Reconnect and try unlocking with the new credential before retrying."
    : "The Vault credential change did not reach the server. Unlock with the current credential and retry.";
}

/**
 * Converts a transport failure into an explicit "unconfirmed" result so callers
 * reconcile against the server instead of assuming the mutation did not commit.
 */
async function updateVaultKeysSafely(
  client: SpineApiClient,
  bundle: VaultKeyBundle,
  expectedRevision: number,
): Promise<Awaited<ReturnType<SpineApiClient["updateVaultKeys"]>>> {
  try {
    return await client.updateVaultKeys({ bundle, expected_revision: expectedRevision });
  } catch {
    return {
      ok: false,
      error: "Network request failed before the server response was received",
      code: "VAULT_KEY_UPDATE_UNCONFIRMED",
      status: 0,
    };
  }
}

function clearAutoLockTimer(): void {
  if (autoLockTimer !== null) {
    clearTimeout(autoLockTimer);
    autoLockTimer = null;
  }
}

function scheduleAutoLock(): void {
  clearAutoLockTimer();
  const state = useVaultKeyStore.getState();
  if (!state.unlocked || state.autoLockTimeoutSec <= 0) return;
  autoLockTimer = setTimeout(() => {
    autoLockTimer = null;
    if (useVaultKeyStore.getState().unlocked) {
      useVaultKeyStore.getState().lockVault();
    }
  }, state.autoLockTimeoutSec * 1000);
}

function recoveryDraftPatch(draft: VaultRecoveryKeyDraft | null, bundle: VaultKeyBundle | null) {
  return {
    pendingRecoveryWords: draft?.words ?? [],
    recoveryAcknowledged: draft === null,
    recoveryDraftMatchesBundle:
      draft === null || bundle === null
        ? null
        : draft.bundleFingerprint === fingerprintVaultRecoveryBundle(bundle),
  };
}

export const useVaultKeyStore = create<VaultKeyState>((set, get) => ({
  configured: false,
  configurationStatus: "unknown",
  unlocked: false,
  bundle: null,
  dek: null,
  biometricVaultEnabled: false,
  recoveryAcknowledged: true,
  pendingRecoveryWords: [],
  recoveryDraftMatchesBundle: null,
  autoLockTimeoutSec: DEFAULT_VAULT_PREFERENCES.autoLockTimeoutSec,
  clipboardClearSec: DEFAULT_VAULT_PREFERENCES.clipboardClearSec,
  preventScreenCapture: DEFAULT_VAULT_PREFERENCES.preventScreenCapture,
  fetching: false,
  loading: false,
  error: null,

  clearError: () => set({ error: null }),

  fetchVaultKeys: async () => {
    const auth = useAuthStore.getState();
    if (!auth.tokens?.access_token) return;
    const scopeId = currentScopeId();
    if (!scopeId) {
      set({
        fetching: false,
        configurationStatus: "unknown",
        error: "Unable to identify the authenticated Vault account",
      });
      return;
    }
    set({ fetching: true, error: null });

    await withVaultOperationLock(scopeId, async () => {
      const snapshot = captureVaultSession(scopeId);
      const [cachedBundle, recoveryDraft, biometricStored, preferences] = await Promise.all([
        loadCachedVaultKeyBundle(scopeId),
        loadRecoveryKeyDraft(scopeId),
        isBiometricVaultDekStored(scopeId),
        loadVaultPreferences(scopeId),
      ]);
      if (!isCurrentContext(snapshot)) return;
      setSensitiveClipboardClearDuration(preferences.clipboardClearSec);
      set({
        autoLockTimeoutSec: preferences.autoLockTimeoutSec,
        clipboardClearSec: preferences.clipboardClearSec,
        preventScreenCapture: preferences.preventScreenCapture,
      });
      if (cachedBundle) {
        set({
          configured: true,
          configurationStatus: "configured",
          bundle: cachedBundle,
          biometricVaultEnabled: biometricStored,
          ...recoveryDraftPatch(recoveryDraft, cachedBundle),
        });
      } else {
        set({
          configured: false,
          configurationStatus: "unknown",
          biometricVaultEnabled: biometricStored,
          ...recoveryDraftPatch(recoveryDraft, null),
        });
      }

      try {
        const client = makeVaultClient(snapshot);
        const response = await client.getVaultKeys();
        if (!isCurrentContext(snapshot)) return;
        if (!response.ok || !response.data) {
          set({
            fetching: false,
            error:
              get().configurationStatus === "unknown"
                ? (response.error ?? "Unable to determine Vault configuration status")
                : null,
          });
          return;
        }

        if (response.data.configured && response.data.bundle) {
          await persistBundle(response.data.bundle, scopeId);
          if (!isCurrentContext(snapshot)) return;
          const draftMatches = recoveryDraft
            ? recoveryDraft.bundleFingerprint ===
              fingerprintVaultRecoveryBundle(response.data.bundle)
            : null;
          set({
            configured: true,
            configurationStatus: "configured",
            bundle: response.data.bundle,
            ...recoveryDraftPatch(recoveryDraft, response.data.bundle),
            fetching: false,
            error:
              draftMatches === false
                ? "The pending Recovery Key does not match this Vault. Do not continue with it; discard it only after confirming you have another recovery method."
                : null,
          });
          return;
        }

        await clearCachedVaultKeyBundle(scopeId).catch(() => {});
        if (!isCurrentContext(snapshot)) return;
        if (recoveryDraft) {
          set({
            configured: false,
            configurationStatus: "unknown",
            bundle: null,
            ...recoveryDraftPatch(recoveryDraft, null),
            fetching: false,
            error:
              "A local Recovery Key draft is still awaiting acknowledgement. Refresh after resolving it before creating a Vault.",
          });
          return;
        }
        set({
          configured: false,
          configurationStatus: "unconfigured",
          bundle: null,
          pendingRecoveryWords: [],
          recoveryAcknowledged: true,
          recoveryDraftMatchesBundle: null,
          fetching: false,
          error: null,
        });
      } catch (error) {
        if (!isCurrentContext(snapshot)) return;
        set({
          fetching: false,
          error:
            get().configurationStatus === "unknown"
              ? error instanceof Error
                ? error.message
                : "Unable to determine Vault configuration status"
              : null,
        });
      }
    });
  },

  setupVaultMasterPassword: async (masterPassword) => {
    const scopeId = requireScopeId();
    if (get().configurationStatus !== "unconfigured") {
      set({ error: "Vault configuration status is unknown. Reconnect before creating a Vault." });
      return false;
    }

    return withVaultOperationLock(scopeId, async () => {
      if (get().configurationStatus !== "unconfigured") {
        set({ error: "Vault configuration status is unknown. Reconnect before creating a Vault." });
        return false;
      }
      const snapshot = captureVaultSession(scopeId);
      if (!snapshot.accessToken) {
        set({ error: "Sign in to the server before creating a Vault." });
        return false;
      }

      set({ loading: true, error: null });
      let dek: Uint8Array | null = null;
      let recoveryWords: string[] = [];

      try {
        const existingDraft = await loadRecoveryKeyDraft(scopeId);
        if (!isCurrentContext(snapshot)) return false;
        if (existingDraft) {
          set({
            configurationStatus: "unknown",
            ...recoveryDraftPatch(existingDraft, get().bundle),
            loading: false,
            error:
              "An unacknowledged Vault Recovery Key already exists. Resolve that draft before creating another Vault.",
          });
          return false;
        }

        await yieldToUi();
        if (!isCurrentContext(snapshot)) return false;
        const created = await createVaultKeyBundleAsync({
          masterPassword,
          kdfParams: ARGON2ID_VAULT_PARAMS,
          deriveKey: deriveVaultKeyNative,
        });
        dek = created.dek;
        recoveryWords = created.recoveryKey.split(" ");
        if (!isCurrentContext(snapshot)) {
          zeroizeBytes(dek);
          return false;
        }

        // Persist the only copy of the recovery key before making the server-side
        // bundle authoritative. A crash after this point must not destroy it.
        const draft: VaultRecoveryKeyDraft = {
          version: 1,
          words: recoveryWords,
          bundleFingerprint: fingerprintVaultRecoveryBundle(created.bundle),
          createdAtMs: Date.now(),
        };
        await saveRecoveryKeyDraft(draft, scopeId);
        if (!isCurrentContext(snapshot)) {
          zeroizeBytes(dek);
          return false;
        }

        const response = await makeVaultClient(snapshot).createVaultKeys({
          bundle: created.bundle,
        });
        if (!response.ok || !response.data || !response.data.bundle) {
          zeroizeBytes(dek);
          if (isCurrentContext(snapshot)) {
            set({
              configurationStatus: "unknown",
              pendingRecoveryWords: recoveryWords,
              recoveryAcknowledged: false,
              recoveryDraftMatchesBundle: null,
              loading: false,
              error:
                response.code === "VAULT_KEY_BUNDLE_ALREADY_EXISTS"
                  ? "This account already has a Vault key. Your Recovery Key is preserved, but it may not match the existing Vault. Refresh the Vault and resolve the draft explicitly."
                  : "The Vault may not have been created. Your Recovery Key is preserved; reconnect and refresh before retrying.",
            });
          }
          return false;
        }

        const cachePersisted = await persistBundle(response.data.bundle, scopeId);
        if (!isCurrentContext(snapshot)) {
          zeroizeBytes(dek);
          return false;
        }

        set({
          configured: true,
          configurationStatus: "configured",
          unlocked: true,
          bundle: response.data.bundle,
          dek,
          pendingRecoveryWords: recoveryWords,
          recoveryAcknowledged: false,
          recoveryDraftMatchesBundle: true,
          loading: false,
          error: cachePersisted
            ? null
            : "The Vault was created, but its offline key cache could not be saved. Reconnect before relying on offline unlock.",
        });
        scheduleAutoLock();
        return true;
      } catch (error) {
        zeroizeBytes(dek);
        if (!isCurrentContext(snapshot)) return false;
        set({
          configurationStatus: recoveryWords.length > 0 ? "unknown" : get().configurationStatus,
          pendingRecoveryWords: recoveryWords,
          recoveryAcknowledged: recoveryWords.length === 0,
          recoveryDraftMatchesBundle: null,
          loading: false,
          error:
            recoveryWords.length > 0
              ? "The Vault may not have been created. Your Recovery Key is preserved; reconnect and refresh before retrying."
              : error instanceof Error
                ? error.message
                : "Failed to set up Vault Master Password",
        });
        return false;
      }
    });
  },

  acknowledgeRecoveryKey: async () => {
    const scopeId = currentScopeId();
    if (!scopeId) return;
    await withVaultOperationLock(scopeId, async () => {
      const context: VaultOperationContext = { scopeId, lockEpoch, loadGeneration };
      if (!isCurrentContext(context)) return;

      const draft = await loadRecoveryKeyDraft(scopeId);
      if (!isCurrentContext(context)) return;

      if (get().recoveryDraftMatchesBundle === false) {
        set({
          error:
            "This Recovery Key does not match the current Vault. Do not rely on it. Discard it only after confirming you have another recovery method.",
        });
        return;
      }

      const bundle = get().bundle;
      if (draft && bundle && draft.bundleFingerprint !== fingerprintVaultRecoveryBundle(bundle)) {
        set({
          recoveryDraftMatchesBundle: false,
          error:
            "This Recovery Key does not match the current Vault. Do not rely on it. Discard it only after confirming you have another recovery method.",
        });
        return;
      }

      if (draft) {
        await clearRecoveryKeyDraft(scopeId);
        if (!isCurrentContext(context)) return;
      }
      set({
        pendingRecoveryWords: [],
        recoveryAcknowledged: true,
        recoveryDraftMatchesBundle: null,
        error: null,
      });
    });
  },

  discardRecoveryKeyDraft: async () => {
    const scopeId = currentScopeId();
    if (!scopeId) return;
    await withVaultOperationLock(scopeId, async () => {
      const context: VaultOperationContext = { scopeId, lockEpoch, loadGeneration };
      if (!isCurrentContext(context)) return;
      await clearRecoveryKeyDraft(scopeId);
      if (!isCurrentContext(context)) return;
      set({
        pendingRecoveryWords: [],
        recoveryAcknowledged: true,
        recoveryDraftMatchesBundle: null,
        error: null,
      });
    });
  },

  unlockWithMasterPassword: async (masterPassword) => {
    const scopeId = requireScopeId();
    return withVaultOperationLock(scopeId, async () => {
      const snapshot = captureVaultSession(scopeId);
      let bundle = get().bundle;
      if (!bundle) {
        bundle = await loadCachedVaultKeyBundle(scopeId);
        if (!isCurrentContext(snapshot)) return false;
      }
      if (!bundle) {
        set({ error: "Vault key bundle is not available offline" });
        return false;
      }

      set({ loading: true, error: null });
      let dek: Uint8Array | null = null;
      try {
        await yieldToUi();
        if (!isCurrentContext(snapshot)) return false;
        dek = await unwrapDekWithMasterPasswordAsync(bundle, masterPassword, deriveVaultKeyNative);
        if (!isCurrentContext(snapshot)) {
          zeroizeBytes(dek);
          return false;
        }

        let activeBundle = bundle;
        let warning: string | null = null;

        if (needsVaultKdfUpgrade(bundle)) {
          let nextBundle: VaultKeyBundle;
          try {
            nextBundle = await rewrapDekWithNewMasterPasswordAsync(
              bundle,
              dek,
              masterPassword,
              ARGON2ID_VAULT_PARAMS,
              deriveVaultKeyNative,
            );
          } catch (error) {
            zeroizeBytes(dek);
            if (!isCurrentContext(snapshot)) return false;
            set({
              loading: false,
              error: vaultOperationError(error, "Failed to prepare KDF upgrade"),
            });
            return false;
          }
          if (!isCurrentContext(snapshot)) {
            zeroizeBytes(dek);
            return false;
          }
          const client = makeVaultClient(snapshot);
          const response = await client.updateVaultKeys({
            bundle: nextBundle,
            expected_revision: getVaultKeyBundleRevision(bundle),
          });

          if (response.ok && response.data?.bundle) {
            activeBundle = response.data.bundle;
          } else if (response.code === "VAULT_KEY_REVISION_CONFLICT") {
            const currentBundle = await fetchServerBundle(client);
            if (!isCurrentContext(snapshot)) {
              zeroizeBytes(dek);
              return false;
            }
            if (!currentBundle || !sameRecoveryDek(currentBundle, bundle)) {
              zeroizeBytes(dek);
              set({
                loading: false,
                error:
                  "The Vault key changed on another device. Unlock with the current Master Password.",
              });
              return false;
            }
            const currentDek = await tryUnwrapWithMasterPassword(currentBundle, masterPassword);
            if (!currentDek || !isCurrentContext(snapshot)) {
              zeroizeBytes(currentDek);
              zeroizeBytes(dek);
              set({
                loading: false,
                error:
                  "The Vault Master Password changed on another device. Unlock with the current credentials.",
              });
              return false;
            }
            if (needsVaultKdfUpgrade(currentBundle)) {
              let rebasedBundle: VaultKeyBundle;
              try {
                rebasedBundle = await rewrapDekWithNewMasterPasswordAsync(
                  currentBundle,
                  currentDek,
                  masterPassword,
                  ARGON2ID_VAULT_PARAMS,
                  deriveVaultKeyNative,
                );
              } catch (error) {
                zeroizeBytes(currentDek);
                zeroizeBytes(dek);
                if (!isCurrentContext(snapshot)) return false;
                set({
                  loading: false,
                  error: vaultOperationError(error, "Failed to prepare KDF upgrade after conflict"),
                });
                return false;
              }
              zeroizeBytes(currentDek);
              if (!isCurrentContext(snapshot)) {
                zeroizeBytes(dek);
                return false;
              }
              const retry = await client.updateVaultKeys({
                bundle: rebasedBundle,
                expected_revision: getVaultKeyBundleRevision(currentBundle),
              });
              if (!retry.ok || !retry.data?.bundle) {
                zeroizeBytes(dek);
                set({
                  loading: false,
                  error: vaultKeyMutationError(
                    retry.error,
                    retry.code,
                    "The Vault KDF upgrade could not be completed",
                  ),
                });
                return false;
              }
              activeBundle = retry.data.bundle;
            } else {
              zeroizeBytes(currentDek);
              activeBundle = currentBundle;
            }
          } else {
            zeroizeBytes(dek);
            set({
              loading: false,
              error: vaultKeyMutationError(
                response.error,
                response.code,
                "The Vault KDF upgrade could not be completed",
              ),
            });
            return false;
          }

          const cachePersisted = await persistBundle(activeBundle, scopeId);
          if (!isCurrentContext(snapshot)) {
            zeroizeBytes(dek);
            return false;
          }
          if (!cachePersisted) {
            warning = "The Vault KDF was upgraded, but its offline key cache could not be saved.";
          }
        }

        if (get().biometricVaultEnabled && !(await isBiometricVaultDekStored(scopeId))) {
          await saveBiometricVaultDek(dek, scopeId).catch(() => {});
        }
        if (!isCurrentContext(snapshot)) {
          zeroizeBytes(dek);
          return false;
        }
        set({
          bundle: activeBundle,
          dek,
          unlocked: true,
          loading: false,
          error: warning,
        });
        scheduleAutoLock();
        return true;
      } catch (error) {
        zeroizeBytes(dek);
        if (!isCurrentContext(snapshot)) return false;
        set({
          loading: false,
          error: vaultOperationError(error, "Incorrect Vault Master Password"),
        });
        return false;
      }
    });
  },

  unlockWithBiometrics: async () => {
    const scopeId = requireScopeId();
    const snapshot = captureVaultSession(scopeId);
    set({ loading: true, error: null });
    let dek: Uint8Array | null = null;
    try {
      if (!(await isBiometricVaultDekStored(scopeId))) {
        if (!isCurrentContext(snapshot)) return false;
        set({
          loading: false,
          biometricVaultEnabled: false,
          error: "Unlock once with your Master Password to re-enable biometrics",
        });
        return false;
      }
      dek = await loadBiometricVaultDek(scopeId);
      if (!dek) {
        if (!isCurrentContext(snapshot)) return false;
        set({
          loading: false,
          error: "Biometric unlock was cancelled or failed. Use your Master Password.",
        });
        return false;
      }
      if (!isCurrentContext(snapshot)) {
        zeroizeBytes(dek);
        return false;
      }
      set({ dek, unlocked: true, loading: false });
      scheduleAutoLock();
      return true;
    } catch (err) {
      zeroizeBytes(dek);
      if (!isCurrentContext(snapshot)) return false;
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Biometric unlock failed",
      });
      return false;
    }
  },

  setBiometricVaultEnabled: async (enabled) => {
    const scopeId = requireScopeId();
    const snapshot = captureVaultSession(scopeId);
    if (enabled) {
      const dek = get().dek;
      if (!dek) {
        set({ error: "Unlock your vault first to enable biometric unlock" });
        return;
      }
      await saveBiometricVaultDek(dek, scopeId);
      if (!isCurrentContext(snapshot)) return;
      set({ biometricVaultEnabled: true, error: null });
    } else {
      await clearBiometricVaultDek(scopeId);
      if (!isCurrentContext(snapshot)) return;
      set({ biometricVaultEnabled: false, error: null });
    }
  },

  setVaultPreferences: async (patch) => {
    const scopeId = requireScopeId();
    await withVaultOperationLock(scopeId, async () => {
      const snapshot = captureVaultSession(scopeId);
      const current = get();
      const next = normalizeVaultPreferences({
        autoLockTimeoutSec: patch.autoLockTimeoutSec ?? current.autoLockTimeoutSec,
        clipboardClearSec: patch.clipboardClearSec ?? current.clipboardClearSec,
        preventScreenCapture: patch.preventScreenCapture ?? current.preventScreenCapture,
      });
      await saveVaultPreferences(scopeId, next);
      if (!isCurrentContext(snapshot)) return;
      setSensitiveClipboardClearDuration(next.clipboardClearSec);
      set({
        autoLockTimeoutSec: next.autoLockTimeoutSec,
        clipboardClearSec: next.clipboardClearSec,
        preventScreenCapture: next.preventScreenCapture,
        error: null,
      });
      scheduleAutoLock();
    });
  },

  recordActivity: () => {
    if (!get().unlocked) return;
    scheduleAutoLock();
  },

  changeMasterPassword: async (currentPassword, newPassword) => {
    const scopeId = requireScopeId();
    return withVaultOperationLock(scopeId, async () => {
      const snapshot = captureVaultSession(scopeId);
      const bundle = get().bundle;
      if (!bundle) {
        set({ error: "Vault key bundle is not available" });
        return false;
      }
      set({ loading: true, error: null });

      let dek: Uint8Array | null = null;
      try {
        dek = await unwrapDekWithMasterPasswordAsync(bundle, currentPassword, deriveVaultKeyNative);
      } catch {
        if (!isCurrentContext(snapshot)) return false;
        set({ loading: false, error: "Current Vault Master Password is incorrect" });
        return false;
      }
      if (!isCurrentContext(snapshot)) {
        zeroizeBytes(dek);
        return false;
      }

      let nextBundle: VaultKeyBundle;
      try {
        nextBundle = await rewrapDekWithNewMasterPasswordAsync(
          bundle,
          dek,
          newPassword,
          ARGON2ID_VAULT_PARAMS,
          deriveVaultKeyNative,
        );
      } catch (error) {
        zeroizeBytes(dek);
        if (!isCurrentContext(snapshot)) return false;
        set({
          loading: false,
          error: vaultOperationError(error, "Failed to prepare new Master Password"),
        });
        return false;
      }
      if (!isCurrentContext(snapshot)) {
        zeroizeBytes(dek);
        return false;
      }

      const client = makeVaultClient(snapshot);
      let response = await updateVaultKeysSafely(
        client,
        nextBundle,
        getVaultKeyBundleRevision(bundle),
      );

      if (!response.ok && response.code === "VAULT_KEY_REVISION_CONFLICT") {
        const currentBundle = await fetchServerBundle(client);
        if (!isCurrentContext(snapshot)) {
          zeroizeBytes(dek);
          return false;
        }
        if (!currentBundle || !sameRecoveryDek(currentBundle, bundle)) {
          zeroizeBytes(dek);
          set({
            loading: false,
            error:
              "The Vault key changed on another device. Unlock with the current credentials and retry.",
          });
          return false;
        }
        const currentDek = await tryUnwrapWithMasterPassword(currentBundle, currentPassword);
        if (!currentDek) {
          zeroizeBytes(dek);
          set({
            loading: false,
            error:
              "The Vault Master Password changed on another device. Unlock with the current credentials and retry.",
          });
          return false;
        }
        let nextBundle: VaultKeyBundle;
        try {
          nextBundle = await rewrapDekWithNewMasterPasswordAsync(
            currentBundle,
            currentDek,
            newPassword,
            ARGON2ID_VAULT_PARAMS,
            deriveVaultKeyNative,
          );
        } catch (error) {
          zeroizeBytes(currentDek);
          zeroizeBytes(dek);
          if (!isCurrentContext(snapshot)) return false;
          set({
            loading: false,
            error: vaultOperationError(
              error,
              "Failed to prepare Master Password change after conflict",
            ),
          });
          return false;
        }
        zeroizeBytes(currentDek);
        if (!isCurrentContext(snapshot)) {
          zeroizeBytes(dek);
          return false;
        }
        response = await updateVaultKeysSafely(
          client,
          nextBundle,
          getVaultKeyBundleRevision(currentBundle),
        );
      }

      if (!response.ok || !response.data?.bundle) {
        const reconciled = await reconcileVaultMutation(client, nextBundle, newPassword, snapshot);
        if (reconciled.outcome === "committed" && reconciled.bundle) {
          const cachePersisted = await persistBundle(reconciled.bundle, scopeId);
          if (!isCurrentContext(snapshot)) {
            zeroizeBytes(dek);
            return false;
          }
          zeroizeBytes(get().dek);
          set({
            bundle: reconciled.bundle,
            dek,
            unlocked: true,
            loading: false,
            error: cachePersisted
              ? "The Master Password change was confirmed on the server after an interrupted response."
              : "The Master Password change was confirmed on the server, but the offline key cache could not be updated. Reconnect before relying on offline unlock.",
          });
          scheduleAutoLock();
          return true;
        }
        zeroizeBytes(dek);
        if (!isCurrentContext(snapshot)) return false;
        set({
          loading: false,
          error:
            reconciled.outcome === "not-committed"
              ? vaultKeyMutationError(
                  response.error,
                  response.code,
                  "Failed to update Master Password",
                )
              : reconciledMutationError(reconciled.outcome),
        });
        return false;
      }

      const cachePersisted = await persistBundle(response.data.bundle, scopeId);
      if (!isCurrentContext(snapshot)) {
        zeroizeBytes(dek);
        return false;
      }

      zeroizeBytes(get().dek);
      set({
        bundle: response.data.bundle,
        dek,
        unlocked: true,
        loading: false,
        error: cachePersisted
          ? null
          : "The Master Password changed on the server, but the offline key cache could not be updated. Reconnect before relying on offline unlock.",
      });
      scheduleAutoLock();
      return true;
    });
  },

  recoverWithRecoveryKey: async (recoveryKey, newMasterPassword) => {
    const scopeId = requireScopeId();
    return withVaultOperationLock(scopeId, async () => {
      const snapshot = captureVaultSession(scopeId);
      const bundle = get().bundle;
      if (!bundle) {
        set({ error: "Vault key bundle is not available" });
        return false;
      }
      set({ loading: true, error: null });

      let dek: Uint8Array | null = null;
      try {
        dek = unwrapDekWithRecoveryKey(bundle, recoveryKey);
      } catch {
        if (!isCurrentContext(snapshot)) return false;
        set({ loading: false, error: "Invalid 24-word Vault Recovery Key" });
        return false;
      }
      if (!isCurrentContext(snapshot)) {
        zeroizeBytes(dek);
        return false;
      }

      let nextBundle: VaultKeyBundle;
      try {
        nextBundle = await rewrapDekWithNewMasterPasswordAsync(
          bundle,
          dek,
          newMasterPassword,
          ARGON2ID_VAULT_PARAMS,
          deriveVaultKeyNative,
        );
      } catch (error) {
        zeroizeBytes(dek);
        if (!isCurrentContext(snapshot)) return false;
        set({
          loading: false,
          error: vaultOperationError(error, "Failed to prepare recovered Vault key"),
        });
        return false;
      }
      if (!isCurrentContext(snapshot)) {
        zeroizeBytes(dek);
        return false;
      }

      const client = makeVaultClient(snapshot);
      let response = await updateVaultKeysSafely(
        client,
        nextBundle,
        getVaultKeyBundleRevision(bundle),
      );

      if (!response.ok && response.code === "VAULT_KEY_REVISION_CONFLICT") {
        const currentBundle = await fetchServerBundle(client);
        if (!isCurrentContext(snapshot)) {
          zeroizeBytes(dek);
          return false;
        }
        if (!currentBundle || !sameRecoveryDek(currentBundle, bundle)) {
          zeroizeBytes(dek);
          set({
            loading: false,
            error: "The Vault key changed on another device. Refresh before recovering it again.",
          });
          return false;
        }
        let nextBundle: VaultKeyBundle;
        try {
          nextBundle = await rewrapDekWithNewMasterPasswordAsync(
            currentBundle,
            dek,
            newMasterPassword,
            ARGON2ID_VAULT_PARAMS,
            deriveVaultKeyNative,
          );
        } catch (error) {
          zeroizeBytes(dek);
          if (!isCurrentContext(snapshot)) return false;
          set({
            loading: false,
            error: vaultOperationError(
              error,
              "Failed to prepare recovered Vault key after conflict",
            ),
          });
          return false;
        }
        response = await updateVaultKeysSafely(
          client,
          nextBundle,
          getVaultKeyBundleRevision(currentBundle),
        );
      }

      if (!response.ok || !response.data?.bundle) {
        const reconciled = await reconcileVaultMutation(
          client,
          nextBundle,
          newMasterPassword,
          snapshot,
        );
        if (reconciled.outcome === "committed" && reconciled.bundle) {
          const cachePersisted = await persistBundle(reconciled.bundle, scopeId);
          if (!isCurrentContext(snapshot)) {
            zeroizeBytes(dek);
            return false;
          }
          zeroizeBytes(get().dek);
          set({
            bundle: reconciled.bundle,
            dek,
            unlocked: true,
            loading: false,
            error: cachePersisted
              ? "The Vault recovery was confirmed on the server after an interrupted response."
              : "The Vault recovery was confirmed on the server, but the offline key cache could not be updated. Reconnect before relying on offline unlock.",
          });
          scheduleAutoLock();
          return true;
        }
        zeroizeBytes(dek);
        if (!isCurrentContext(snapshot)) return false;
        set({
          loading: false,
          error:
            reconciled.outcome === "not-committed"
              ? vaultKeyMutationError(
                  response.error,
                  response.code,
                  "Failed to save recovered vault bundle",
                )
              : reconciledMutationError(reconciled.outcome),
        });
        return false;
      }

      const cachePersisted = await persistBundle(response.data.bundle, scopeId);
      if (!isCurrentContext(snapshot)) {
        zeroizeBytes(dek);
        return false;
      }

      zeroizeBytes(get().dek);
      set({
        bundle: response.data.bundle,
        dek,
        unlocked: true,
        loading: false,
        error: cachePersisted
          ? null
          : "The Vault was recovered, but the offline key cache could not be updated. Reconnect before relying on offline unlock.",
      });
      scheduleAutoLock();
      return true;
    });
  },

  lockVault: () => {
    lockEpoch += 1;
    clearAutoLockTimer();
    zeroizeBytes(get().dek);
    void clearSensitiveClipboard();
    set({
      dek: null,
      unlocked: false,
      loading: false,
      pendingRecoveryWords: [], // Clear plaintext recovery words on lock
    });
  },

  requireDek: () => {
    const dek = get().dek;
    if (!dek) {
      throw new Error("Vault is locked");
    }
    // Never expose the mutable store-owned buffer. Locking zeroizes that
    // buffer; in-flight operations retain a valid key instead of encrypting
    // with an all-zero DEK.
    return new Uint8Array(dek);
  },

  resetVaultState: async (
    options: {
      preserveBundleCache?: boolean;
      preserveRecoveryDraft?: boolean;
      preservePreferences?: boolean;
      scopeId?: string | null;
    } = {},
  ) => {
    const scopeId = options.scopeId ?? currentScopeId();
    lockEpoch += 1;
    clearAutoLockTimer();
    zeroizeBytes(get().dek);
    void clearSensitiveClipboard();

    const cleanupTasks: Promise<void>[] = [];
    if (scopeId) {
      cleanupTasks.push(clearBiometricVaultDek(scopeId));
      if (!options.preserveBundleCache) {
        cleanupTasks.push(clearCachedVaultKeyBundle(scopeId));
      }
      if (!options.preserveRecoveryDraft) {
        cleanupTasks.push(clearRecoveryKeyDraft(scopeId));
      }
      if (!options.preservePreferences) {
        cleanupTasks.push(clearVaultPreferences(scopeId));
      }
    }

    set({
      configured: false,
      configurationStatus: "unknown",
      unlocked: false,
      bundle: null,
      dek: null,
      biometricVaultEnabled: false,
      recoveryAcknowledged: true,
      pendingRecoveryWords: [],
      recoveryDraftMatchesBundle: null,
      autoLockTimeoutSec: DEFAULT_VAULT_PREFERENCES.autoLockTimeoutSec,
      clipboardClearSec: DEFAULT_VAULT_PREFERENCES.clipboardClearSec,
      preventScreenCapture: DEFAULT_VAULT_PREFERENCES.preventScreenCapture,
      fetching: false,
      loading: false,
      error: null,
    });

    const cleanupResults = await Promise.allSettled(cleanupTasks);
    const failures = cleanupResults.filter((result) => result.status === "rejected");
    if (failures.length > 0) {
      throw new Error(`Failed to clear ${failures.length} local Vault data entries`);
    }
  },
}));

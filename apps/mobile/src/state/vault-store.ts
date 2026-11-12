import {
  type CreateVaultItemInput,
  type DecryptedVaultHistoryEntry,
  type DecryptedVaultItem,
  type UpdateVaultItemPatch,
  VaultService,
  type VaultSortField,
  type WatchtowerReport,
  analyzeVaultHealth,
  checkPasswordBreaches,
  createHibpRangeFetcher,
} from "@spine/core";
import { zeroizeBytes } from "@spine/crypto";
import type { VaultItemType } from "@spine/types";
import { create } from "zustand";
import { getLocalDb } from "../lib/local-db";
import { clearVaultAutofill, syncVaultToAutofill } from "../lib/system-hooks";
import {
  type AuditInterval,
  DEFAULT_AUDIT_SCHEDULE,
  type VaultAuditSchedule,
  isBreachCheckDue,
  isLocalAuditDue,
  loadAuditSchedule,
  saveAuditSchedule,
} from "../lib/vault-audit-schedule";
import { useAlertStore } from "./alert-store";
import { registerPostSyncHook, useSyncStore } from "./sync-store";
import {
  type VaultOperationContext,
  captureVaultOperationContext,
  incrementVaultLoadGeneration,
  isVaultOperationContextCurrent,
  useVaultKeyStore,
} from "./vault-key-store";

export interface GeneratorHistoryItem {
  id: string;
  mode: "password" | "passphrase" | "pin";
  value: string;
  createdAtMs: number;
}

interface VaultState {
  items: DecryptedVaultItem[];
  historyByItemId: Record<string, DecryptedVaultHistoryEntry[]>;
  travelMode: boolean;
  searchQuery: string;
  typeFilters: VaultItemType[];
  vaultFilter: string | null;
  favoritesOnly: boolean;
  sortBy: VaultSortField;
  sortDir: "asc" | "desc";
  healthReport: WatchtowerReport | null;
  generatorHistory: GeneratorHistoryItem[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  auditSchedule: VaultAuditSchedule;

  clearError: () => void;
  clearDecryptedMemory: () => void;
  loadItems: () => Promise<void>;
  createItem: (input: CreateVaultItemInput) => Promise<DecryptedVaultItem | null>;
  updateItem: (id: string, patch: UpdateVaultItemPatch) => Promise<DecryptedVaultItem | null>;
  rotateItemPassword: (
    id: string,
    newPassword: string,
    rotationIntervalDays?: number | null,
  ) => Promise<DecryptedVaultItem | null>;
  toggleFavorite: (id: string) => Promise<void>;
  deleteItem: (id: string) => Promise<boolean>;
  loadItemHistory: (vaultItemId: string) => Promise<void>;
  importLoginsJson: (rawText: string) => Promise<{ imported: number; skipped: number } | null>;
  setSearchQuery: (query: string) => void;
  toggleTypeFilter: (type: VaultItemType) => void;
  setVaultFilter: (vaultName: string | null) => void;
  toggleFavoritesOnly: () => void;
  setSort: (sortBy: VaultSortField, sortDir: "asc" | "desc") => void;
  resetFilters: () => void;
  setTravelMode: (enabled: boolean) => Promise<void>;
  recordGeneratedValue: (mode: "password" | "passphrase" | "pin", value: string) => void;
  setAuditInterval: (interval: AuditInterval) => Promise<void>;
  runScheduledAudits: () => Promise<void>;
}

async function getVaultService(
  scopeId: string,
): Promise<{ service: VaultService; scopeId: string }> {
  const db = await getLocalDb(scopeId);
  return { service: new VaultService(db), scopeId };
}

function isVaultStillUnlocked(context: VaultOperationContext): boolean {
  const state = useVaultKeyStore.getState();
  return isVaultOperationContextCurrent(context) && state.unlocked && state.dek !== null;
}

function triggerBackgroundSync(): void {
  void useSyncStore
    .getState()
    .hydrateSyncStatus()
    .then(() => useSyncStore.getState().syncNow())
    .catch(() => {});
}

export const useVaultStore = create<VaultState>((set, get) => ({
  items: [],
  historyByItemId: {},
  travelMode: false,
  searchQuery: "",
  typeFilters: [],
  vaultFilter: null,
  favoritesOnly: false,
  sortBy: "updated_at_ms",
  sortDir: "desc",
  healthReport: null,
  generatorHistory: [],
  loading: false,
  saving: false,
  error: null,
  auditSchedule: DEFAULT_AUDIT_SCHEDULE,

  clearError: () => set({ error: null }),

  clearDecryptedMemory: () => {
    void clearVaultAutofill();
    set({
      items: [],
      historyByItemId: {},
      healthReport: null,
      generatorHistory: [],
      loading: false,
      saving: false,
      error: null,
      auditSchedule: DEFAULT_AUDIT_SCHEDULE,
      searchQuery: "",
      typeFilters: [],
      vaultFilter: null,
      favoritesOnly: false,
      sortBy: "updated_at_ms",
      sortDir: "desc",
    });
  },

  loadItems: async () => {
    const keyState = useVaultKeyStore.getState();
    if (!keyState.unlocked || !keyState.dek) {
      get().clearDecryptedMemory();
      return;
    }

    // Increment load generation to invalidate any in-flight loads from previous generations
    incrementVaultLoadGeneration();
    const context = captureVaultOperationContext();
    set({ loading: true, error: null });
    let dek: Uint8Array | null = null;
    try {
      dek = keyState.requireDek();
      const { service } = await getVaultService(context.scopeId);
      if (!isVaultStillUnlocked(context)) return;
      const { travelMode, searchQuery, typeFilters, vaultFilter, favoritesOnly, sortBy, sortDir } =
        get();

      const allItems = await service.listItems(dek, { travelMode });
      if (!isVaultStillUnlocked(context)) return;
      const filtered = await service.listItems(dek, {
        travelMode,
        query: searchQuery,
        types: typeFilters,
        vaultName: vaultFilter ?? undefined,
        favoritesOnly,
        sortBy,
        sortDir,
      });

      if (!isVaultStillUnlocked(context)) return;
      const { auditSchedule } = get();
      const nowMs = Date.now();
      const localAuditDue = isLocalAuditDue(auditSchedule, nowMs);
      const breachCheckDue = isBreachCheckDue(auditSchedule, nowMs);
      const breachCounts = new Map<string, number>();

      if (localAuditDue || breachCheckDue) {
        let needBreachCheck = breachCheckDue;
        if (localAuditDue) {
          // Breach check is part of the local audit
          needBreachCheck = true;
        }
        if (needBreachCheck) {
          const passwords = allItems
            .filter((item) => item.item_type === "LOGIN" && item.secret.password)
            .map((item) => item.secret.password as string);
          const fetcher = createHibpRangeFetcher();
          try {
            const counts = await checkPasswordBreaches(passwords, fetcher);
            // Check load generation again after network request
            if (!isVaultStillUnlocked(context)) return;
            for (const [password, count] of counts) {
              breachCounts.set(password, count);
            }
          } catch {
            // Network failure: keep breachCounts empty and rely on the
            // last successful check. The due flag will be retried later.
          }
        }
        // Check load generation after breach check before updating state
        if (!isVaultStillUnlocked(context)) return;
        const updatedSchedule: typeof auditSchedule = { ...auditSchedule };
        if (localAuditDue) updatedSchedule.lastLocalAuditAtMs = nowMs;
        if (breachCheckDue) updatedSchedule.lastBreachCheckAtMs = nowMs;
        if (localAuditDue || breachCheckDue) {
          set({ auditSchedule: updatedSchedule });
          void saveAuditSchedule(context.scopeId, updatedSchedule);
        }
      }

      // Final check before publishing results
      if (!isVaultStillUnlocked(context)) return;
      const healthReport = analyzeVaultHealth(allItems, nowMs, breachCounts);
      set({ items: filtered, healthReport, loading: false });
      void syncVaultToAutofill(allItems);

      // Fire blocking alerts for critical breach findings that don't already have one
      const criticalBreachFindings = healthReport.findings.filter(
        (f) => f.kind === "breached_password" && f.severity === "critical",
      );
      if (criticalBreachFindings.length > 0) {
        for (const finding of criticalBreachFindings) {
          const alertState = useAlertStore.getState();
          const hasExisting = alertState.alerts?.some(
            (a) =>
              a.required_entity_type === "vault_item" &&
              a.required_entity_id === finding.item_id &&
              ["ACTIVE", "SNOOZED"].includes(a.status),
          );
          if (!hasExisting) {
            void alertState.createAlert({
              title: "Breached Password Detected",
              message: finding.message,
              severity: "HARD_BLOCK",
              required_action_type: "rotate_vault_password",
              required_entity_type: "vault_item" as const,
              required_entity_id: finding.item_id,
              max_snoozes: 2,
            });
          }
        }
      }
    } catch (err) {
      if (!isVaultStillUnlocked(context)) return;
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to decrypt vault items",
      });
    } finally {
      zeroizeBytes(dek);
    }
  },

  createItem: async (input) => {
    const context = captureVaultOperationContext();
    set({ saving: true, error: null });
    let dek: Uint8Array | null = null;
    try {
      dek = useVaultKeyStore.getState().requireDek();
      const { service } = await getVaultService(context.scopeId);
      if (!isVaultStillUnlocked(context)) return null;
      const created = await service.createItem(dek, input);
      if (!isVaultStillUnlocked(context)) return null;
      await get().loadItems();
      if (!isVaultStillUnlocked(context)) return null;
      triggerBackgroundSync();
      set({ saving: false });
      return created;
    } catch (err) {
      if (!isVaultStillUnlocked(context)) return null;
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to save vault item",
      });
      return null;
    } finally {
      zeroizeBytes(dek);
    }
  },

  updateItem: async (id, patch) => {
    const context = captureVaultOperationContext();
    set({ saving: true, error: null });
    let dek: Uint8Array | null = null;
    try {
      dek = useVaultKeyStore.getState().requireDek();
      const { service } = await getVaultService(context.scopeId);
      if (!isVaultStillUnlocked(context)) return null;
      const updated = await service.updateItem(dek, id, patch);
      if (!isVaultStillUnlocked(context)) return null;
      await get().loadItems();
      if (!isVaultStillUnlocked(context)) return null;
      await get().loadItemHistory(id);
      if (!isVaultStillUnlocked(context)) return null;
      triggerBackgroundSync();
      set({ saving: false });
      return updated;
    } catch (err) {
      if (!isVaultStillUnlocked(context)) return null;
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update vault item",
      });
      return null;
    } finally {
      zeroizeBytes(dek);
    }
  },

  rotateItemPassword: async (id, newPassword, rotationIntervalDays) => {
    const context = captureVaultOperationContext();
    set({ saving: true, error: null });
    let dek: Uint8Array | null = null;
    try {
      dek = useVaultKeyStore.getState().requireDek();
      const { service } = await getVaultService(context.scopeId);
      if (!isVaultStillUnlocked(context)) return null;
      const updated = await service.rotatePassword(dek, id, newPassword, rotationIntervalDays);
      if (!isVaultStillUnlocked(context)) return null;
      await get().loadItems();
      if (!isVaultStillUnlocked(context)) return null;
      await get().loadItemHistory(id);
      if (!isVaultStillUnlocked(context)) return null;
      triggerBackgroundSync();
      set({ saving: false });
      return updated;
    } catch (err) {
      if (!isVaultStillUnlocked(context)) return null;
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to rotate password",
      });
      return null;
    } finally {
      zeroizeBytes(dek);
    }
  },

  toggleFavorite: async (id) => {
    const context = captureVaultOperationContext();
    let dek: Uint8Array | null = null;
    try {
      dek = useVaultKeyStore.getState().requireDek();
      const { service } = await getVaultService(context.scopeId);
      if (!isVaultStillUnlocked(context)) return;
      await service.toggleFavorite(dek, id);
      if (!isVaultStillUnlocked(context)) return;
      await get().loadItems();
      if (!isVaultStillUnlocked(context)) return;
      triggerBackgroundSync();
    } catch (err) {
      if (!isVaultStillUnlocked(context)) return;
      set({ error: err instanceof Error ? err.message : "Failed to toggle favorite" });
    } finally {
      zeroizeBytes(dek);
    }
  },

  deleteItem: async (id) => {
    const context = captureVaultOperationContext();
    set({ saving: true, error: null });
    try {
      const { service } = await getVaultService(context.scopeId);
      if (!isVaultStillUnlocked(context)) return false;
      await service.deleteItem(id);
      if (!isVaultStillUnlocked(context)) return false;
      await get().loadItems();
      if (!isVaultStillUnlocked(context)) return false;
      triggerBackgroundSync();
      set({ saving: false });
      return true;
    } catch (err) {
      if (!isVaultStillUnlocked(context)) return false;
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete vault item",
      });
      return false;
    }
  },

  loadItemHistory: async (vaultItemId) => {
    const context = captureVaultOperationContext();
    let dek: Uint8Array | null = null;
    try {
      dek = useVaultKeyStore.getState().requireDek();
      const { service } = await getVaultService(context.scopeId);
      if (!isVaultStillUnlocked(context)) return;
      const entries = await service.getItemHistory(dek, vaultItemId);
      if (!isVaultStillUnlocked(context)) return;
      set((state) => ({
        historyByItemId: {
          ...state.historyByItemId,
          [vaultItemId]: entries,
        },
      }));
    } catch {
      // Ignore if locked or unavailable.
    } finally {
      zeroizeBytes(dek);
    }
  },

  importLoginsJson: async (rawJson) => {
    const context = captureVaultOperationContext();
    set({ saving: true, error: null });
    let dek: Uint8Array | null = null;
    try {
      dek = useVaultKeyStore.getState().requireDek();
      const { service } = await getVaultService(context.scopeId);
      if (!isVaultStillUnlocked(context)) return null;
      const result = await service.importLoginsJson(dek, rawJson);
      if (!isVaultStillUnlocked(context)) return null;
      await get().loadItems();
      if (!isVaultStillUnlocked(context)) return null;
      triggerBackgroundSync();
      set({ saving: false });
      return result;
    } catch (err) {
      if (!isVaultStillUnlocked(context)) return null;
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Invalid JSON import format",
      });
      return null;
    } finally {
      zeroizeBytes(dek);
    }
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query });
    void get().loadItems();
  },

  toggleTypeFilter: (type) => {
    set((state) => {
      const exists = state.typeFilters.includes(type);
      return {
        typeFilters: exists
          ? state.typeFilters.filter((t) => t !== type)
          : [...state.typeFilters, type],
      };
    });
    void get().loadItems();
  },

  setVaultFilter: (vaultName) => {
    set({ vaultFilter: vaultName });
    void get().loadItems();
  },

  toggleFavoritesOnly: () => {
    set((state) => ({ favoritesOnly: !state.favoritesOnly }));
    void get().loadItems();
  },

  setSort: (sortBy, sortDir) => {
    set({ sortBy, sortDir });
    void get().loadItems();
  },

  resetFilters: () => {
    set({
      searchQuery: "",
      typeFilters: [],
      vaultFilter: null,
      favoritesOnly: false,
      sortBy: "updated_at_ms",
      sortDir: "desc",
    });
    void get().loadItems();
  },

  setTravelMode: async (enabled) => {
    set({ travelMode: enabled });
    await get().loadItems();
  },

  recordGeneratedValue: (mode, value) => {
    set((state) => ({
      generatorHistory: [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          mode,
          value,
          createdAtMs: Date.now(),
        },
        ...state.generatorHistory,
      ].slice(0, 15),
    }));
  },

  setAuditInterval: async (interval: AuditInterval) => {
    const context = captureVaultOperationContext();
    const { auditSchedule } = get();
    const updated = { ...auditSchedule, interval };
    set({ auditSchedule: updated });
    await saveAuditSchedule(context.scopeId, updated);
  },

  runScheduledAudits: async () => {
    const keyState = useVaultKeyStore.getState();
    if (!keyState.unlocked || !keyState.dek) return;
    const context = captureVaultOperationContext();
    let dek: Uint8Array | null = null;
    try {
      dek = keyState.requireDek();
      const { service } = await getVaultService(context.scopeId);
      if (!isVaultStillUnlocked(context)) return;
      const allItems = await service.listItems(dek, { travelMode: false });
      if (!isVaultStillUnlocked(context)) return;
      const { auditSchedule } = get();
      const nowMs = Date.now();
      const localAuditDue = isLocalAuditDue(auditSchedule, nowMs);
      const breachCheckDue = isBreachCheckDue(auditSchedule, nowMs);
      if (!localAuditDue && !breachCheckDue) return;
      const breachCounts = new Map<string, number>();
      if (breachCheckDue) {
        const passwords = allItems
          .filter((item) => item.item_type === "LOGIN" && item.secret.password)
          .map((item) => item.secret.password as string);
        const fetcher = createHibpRangeFetcher();
        try {
          const counts = await checkPasswordBreaches(passwords, fetcher);
          for (const [password, count] of counts) {
            breachCounts.set(password, count);
          }
        } catch {
          // Network failure; keep empty and retry on next load.
        }
      }
      const updatedSchedule: typeof auditSchedule = { ...auditSchedule };
      if (localAuditDue) updatedSchedule.lastLocalAuditAtMs = nowMs;
      if (breachCheckDue) updatedSchedule.lastBreachCheckAtMs = nowMs;
      set({ auditSchedule: updatedSchedule });
      await saveAuditSchedule(context.scopeId, updatedSchedule);
      void get().loadItems();
    } finally {
      zeroizeBytes(dek);
    }
  },
}));

// Immediately wipe all decrypted secrets from JS memory whenever the Vault locks.
useVaultKeyStore.subscribe((state, prevState) => {
  if ((prevState.unlocked && !state.unlocked) || (prevState.dek !== null && state.dek === null)) {
    useVaultStore.getState().clearDecryptedMemory();
  }
});

registerPostSyncHook(() => {
  if (useVaultKeyStore.getState().unlocked) {
    return useVaultStore.getState().loadItems();
  }
});

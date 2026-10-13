import {
  type CreateVaultItemInput,
  type DecryptedVaultHistoryEntry,
  type DecryptedVaultItem,
  type UpdateVaultItemPatch,
  VaultService,
  type VaultSortField,
  type WatchtowerReport,
  analyzeVaultHealth,
} from "@spine/core";
import type { VaultItemType } from "@spine/types";
import { create } from "zustand";
import { getLocalDb } from "../lib/local-db";
import { useSyncStore } from "./sync-store";
import { useVaultKeyStore } from "./vault-key-store";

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
  importLoginsJson: (rawJson: string) => Promise<{ imported: number; skipped: number } | null>;
  setSearchQuery: (query: string) => void;
  toggleTypeFilter: (type: VaultItemType) => void;
  setVaultFilter: (vaultName: string | null) => void;
  toggleFavoritesOnly: () => void;
  setSort: (sortBy: VaultSortField, sortDir: "asc" | "desc") => void;
  resetFilters: () => void;
  setTravelMode: (enabled: boolean) => Promise<void>;
  recordGeneratedValue: (mode: "password" | "passphrase" | "pin", value: string) => void;
}

async function getVaultService(): Promise<VaultService> {
  const db = await getLocalDb();
  return new VaultService(db);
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

  clearError: () => set({ error: null }),

  clearDecryptedMemory: () =>
    set({
      items: [],
      historyByItemId: {},
      healthReport: null,
      generatorHistory: [],
      error: null,
    }),

  loadItems: async () => {
    const keyState = useVaultKeyStore.getState();
    if (!keyState.unlocked || !keyState.dek) {
      get().clearDecryptedMemory();
      return;
    }

    set({ loading: true, error: null });
    try {
      const dek = keyState.requireDek();
      const service = await getVaultService();
      const { travelMode, searchQuery, typeFilters, vaultFilter, favoritesOnly, sortBy, sortDir } =
        get();

      const allItems = await service.listItems(dek, { travelMode });
      const filtered = await service.listItems(dek, {
        travelMode,
        query: searchQuery,
        types: typeFilters,
        vaultName: vaultFilter ?? undefined,
        favoritesOnly,
        sortBy,
        sortDir,
      });

      const healthReport = analyzeVaultHealth(allItems);
      set({ items: filtered, healthReport, loading: false });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to decrypt vault items",
      });
    }
  },

  createItem: async (input) => {
    set({ saving: true, error: null });
    try {
      const dek = useVaultKeyStore.getState().requireDek();
      const service = await getVaultService();
      const created = await service.createItem(dek, input);
      await get().loadItems();
      void useSyncStore.getState().hydrateSyncStatus();
      set({ saving: false });
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to save vault item",
      });
      return null;
    }
  },

  updateItem: async (id, patch) => {
    set({ saving: true, error: null });
    try {
      const dek = useVaultKeyStore.getState().requireDek();
      const service = await getVaultService();
      const updated = await service.updateItem(dek, id, patch);
      await get().loadItems();
      await get().loadItemHistory(id);
      void useSyncStore.getState().hydrateSyncStatus();
      set({ saving: false });
      return updated;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update vault item",
      });
      return null;
    }
  },

  rotateItemPassword: async (id, newPassword, rotationIntervalDays) => {
    set({ saving: true, error: null });
    try {
      const dek = useVaultKeyStore.getState().requireDek();
      const service = await getVaultService();
      const updated = await service.rotatePassword(dek, id, newPassword, rotationIntervalDays);
      await get().loadItems();
      await get().loadItemHistory(id);
      void useSyncStore.getState().hydrateSyncStatus();
      set({ saving: false });
      return updated;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to rotate password",
      });
      return null;
    }
  },

  toggleFavorite: async (id) => {
    try {
      const dek = useVaultKeyStore.getState().requireDek();
      const service = await getVaultService();
      await service.toggleFavorite(dek, id);
      await get().loadItems();
      void useSyncStore.getState().hydrateSyncStatus();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : "Failed to toggle favorite" });
    }
  },

  deleteItem: async (id) => {
    set({ saving: true, error: null });
    try {
      const service = await getVaultService();
      await service.deleteItem(id);
      await get().loadItems();
      void useSyncStore.getState().hydrateSyncStatus();
      set({ saving: false });
      return true;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete vault item",
      });
      return false;
    }
  },

  loadItemHistory: async (vaultItemId) => {
    try {
      const dek = useVaultKeyStore.getState().requireDek();
      const service = await getVaultService();
      const entries = await service.getItemHistory(dek, vaultItemId);
      set((state) => ({
        historyByItemId: {
          ...state.historyByItemId,
          [vaultItemId]: entries,
        },
      }));
    } catch {
      // Ignore if locked or unavailable.
    }
  },

  importLoginsJson: async (rawJson) => {
    set({ saving: true, error: null });
    try {
      const dek = useVaultKeyStore.getState().requireDek();
      const service = await getVaultService();
      const result = await service.importLoginsJson(dek, rawJson);
      await get().loadItems();
      void useSyncStore.getState().hydrateSyncStatus();
      set({ saving: false });
      return result;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Invalid JSON import format",
      });
      return null;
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
}));

// Immediately wipe all decrypted secrets from JS memory whenever the Vault locks.
useVaultKeyStore.subscribe((state, prevState) => {
  if ((prevState.unlocked && !state.unlocked) || (prevState.dek !== null && state.dek === null)) {
    useVaultStore.getState().clearDecryptedMemory();
  }
});

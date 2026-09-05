import { type AlertSortDirection, type AlertSortField, BlockingAlertService } from "@spine/core";
import type { BlockingAlertRecord, BlockingAlertSeverity, BlockingAlertStatus } from "@spine/types";
import { create } from "zustand";
import { getLocalDb } from "../lib/local-db";
import { toggleFacetValue } from "../lib/table-filter";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

interface AlertState {
  alerts: BlockingAlertRecord[];
  activeHardBlock: BlockingAlertRecord | null;
  statuses: BlockingAlertStatus[];
  severities: BlockingAlertSeverity[];
  sortBy: AlertSortField;
  sortDir: AlertSortDirection;
  searchQuery: string;
  loading: boolean;
  saving: boolean;
  error: string | null;

  loadAlerts: () => Promise<void>;
  toggleStatus: (status: BlockingAlertStatus) => Promise<void>;
  toggleSeverity: (severity: BlockingAlertSeverity) => Promise<void>;
  setSort: (sortBy: AlertSortField, sortDir: AlertSortDirection) => Promise<void>;
  setSearchQuery: (q: string) => Promise<void>;
  resetFilters: () => Promise<void>;
  createAlert: (input: {
    title: string;
    message: string;
    severity?: BlockingAlertSeverity;
    required_action_type: string;
    max_snoozes?: number;
  }) => Promise<BlockingAlertRecord | null>;
  snoozeAlert: (id: string, durationMins?: number) => Promise<boolean>;
  completeAlert: (id: string) => Promise<boolean>;
  overrideAlert: (id: string, phrase: string, reason: string) => Promise<boolean>;
  clearError: () => void;
}

function triggerBackgroundSync() {
  void useSyncStore
    .getState()
    .hydrateSyncStatus()
    .then(() => useSyncStore.getState().syncNow())
    .catch(() => {});
}

export const useAlertStore = create<AlertState>((set, get) => ({
  alerts: [],
  activeHardBlock: null,
  statuses: ["ACTIVE", "SNOOZED"],
  severities: [],
  sortBy: "triggered_at_ms",
  sortDir: "desc",
  searchQuery: "",
  loading: false,
  saving: false,
  error: null,

  clearError: () => set({ error: null }),

  loadAlerts: async () => {
    set({ loading: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockingAlertService(db);
      const { statuses, severities, sortBy, sortDir, searchQuery } = get();
      await service.reactivateExpiredSnoozes();
      const [alerts, activeHardBlock] = await Promise.all([
        service.listAlerts({
          statuses: statuses.length > 0 ? statuses : undefined,
          severities: severities.length > 0 ? severities : undefined,
          query: searchQuery,
          sortBy,
          sortDir,
        }),
        service.getActiveBlockingAlert(),
      ]);
      set({ alerts, activeHardBlock, loading: false });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to load alerts",
      });
    }
  },

  toggleStatus: async (status) => {
    set({ statuses: toggleFacetValue(get().statuses, status) });
    await get().loadAlerts();
  },

  toggleSeverity: async (severity) => {
    set({ severities: toggleFacetValue(get().severities, severity) });
    await get().loadAlerts();
  },

  setSort: async (sortBy, sortDir) => {
    set({ sortBy, sortDir });
    await get().loadAlerts();
  },

  setSearchQuery: async (searchQuery) => {
    set({ searchQuery });
    await get().loadAlerts();
  },

  resetFilters: async () => {
    set({
      statuses: ["ACTIVE", "SNOOZED"],
      severities: [],
      sortBy: "triggered_at_ms",
      sortDir: "desc",
      searchQuery: "",
    });
    await get().loadAlerts();
  },

  createAlert: async (input) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockingAlertService(db);
      const created = await service.createAlert(input);
      await get().loadAlerts();
      set({ saving: false });
      triggerBackgroundSync();
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to create alert",
      });
      return null;
    }
  },

  snoozeAlert: async (id, durationMins = 10) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockingAlertService(db);
      await service.snooze(id, durationMins);
      await get().loadAlerts();
      set({ saving: false });
      triggerBackgroundSync();
      return true;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to snooze alert",
      });
      return false;
    }
  },

  completeAlert: async (id) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockingAlertService(db);
      await service.complete(id);
      await get().loadAlerts();
      set({ saving: false });
      triggerBackgroundSync();
      return true;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to complete alert",
      });
      return false;
    }
  },

  overrideAlert: async (id, phrase, reason) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockingAlertService(db);
      await service.emergencyOverride(id, { confirmationPhrase: phrase, reason });
      await get().loadAlerts();
      set({ saving: false });
      triggerBackgroundSync();
      return true;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Emergency override failed",
      });
      return false;
    }
  },
}));

registerPostSyncHook(() => useAlertStore.getState().loadAlerts());

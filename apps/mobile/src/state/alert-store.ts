import { type AlertSortDirection, type AlertSortField, BlockingAlertService } from "@spine/core";
import type {
  BlockingAlertRecord,
  BlockingAlertSeverity,
  BlockingAlertStatus,
  SyncEntityType,
} from "@spine/types";
import { create } from "zustand";
import { syncBlockerToNative } from "../lib/blocker-sync";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { toggleFacetValue } from "../lib/table-filter";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

const DEFAULT_STATUSES: BlockingAlertStatus[] = ["ACTIVE", "SNOOZED"];

interface AlertAccountState {
  /** Local database scope that owns the records currently held in memory. */
  scopeId: string | null;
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
}

interface AlertState extends AlertAccountState {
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
    required_entity_type?: SyncEntityType | null;
    required_entity_id?: string | null;
    max_snoozes?: number;
  }) => Promise<BlockingAlertRecord | null>;
  snoozeAlert: (id: string, durationMins?: number) => Promise<boolean>;
  completeAlert: (id: string) => Promise<boolean>;
  overrideAlert: (id: string, phrase: string, reason: string) => Promise<boolean>;
  clearError: () => void;
  /** Clears all account-owned in-memory state and invalidates pending operations. */
  resetAlertState: () => void;
}

interface ScopeOperation {
  scopeId: string;
  epoch: number;
}

export function isBlockingAlertForAccount(
  alertScopeId: string | null,
  accountScopeId: string | null,
): boolean {
  return Boolean(alertScopeId && accountScopeId && alertScopeId === accountScopeId);
}

function emptyAccountState(scopeId: string | null): AlertAccountState {
  return {
    scopeId,
    alerts: [],
    activeHardBlock: null,
    statuses: [...DEFAULT_STATUSES],
    severities: [],
    sortBy: "triggered_at_ms",
    sortDir: "desc",
    searchQuery: "",
    loading: false,
    saving: false,
    error: null,
  };
}

function triggerBackgroundSync(scopeId: string): void {
  void useSyncStore
    .getState()
    .hydrateSyncStatus()
    .then(() => {
      if (getLocalDbScopeId() !== scopeId) return;
      return useSyncStore.getState().syncNow();
    })
    .catch(() => {});
}

export const useAlertStore = create<AlertState>((set, get) => {
  let scopeEpoch = 0;

  function captureScopeOperation(): ScopeOperation {
    return { scopeId: getLocalDbScopeId(), epoch: scopeEpoch };
  }

  function isScopeOperationCurrent(operation: ScopeOperation): boolean {
    return operation.epoch === scopeEpoch && getLocalDbScopeId() === operation.scopeId;
  }

  function bindScope(scopeId: string): void {
    if (get().scopeId === scopeId) return;
    set(emptyAccountState(scopeId));
  }

  function discardStaleScope(operation: ScopeOperation): void {
    if (operation.epoch !== scopeEpoch) return;

    const currentScopeId = getLocalDbScopeId();
    if (currentScopeId === operation.scopeId || get().scopeId !== operation.scopeId) return;

    // No operation for the new scope has started yet. Drop the old account's
    // records and transient state instead of leaving them visible or stuck.
    set(emptyAccountState(currentScopeId));
  }

  return {
    ...emptyAccountState(null),

    clearError: () => set({ error: null }),

    resetAlertState: () => {
      scopeEpoch += 1;
      set(emptyAccountState(null));
    },

    loadAlerts: async () => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ loading: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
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
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({ alerts, activeHardBlock, loading: false });
        void syncBlockerToNative().catch(() => {});
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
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
        statuses: [...DEFAULT_STATUSES],
        severities: [],
        sortBy: "triggered_at_ms",
        sortDir: "desc",
        searchQuery: "",
      });
      await get().loadAlerts();
    },

    createAlert: async (input) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new BlockingAlertService(db);
        const created = await service.createAlert(input);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return null;
        }
        await get().loadAlerts();
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return null;
        }
        set({ saving: false });
        void syncBlockerToNative().catch(() => {});
        triggerBackgroundSync(operation.scopeId);
        return created;
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return null;
        }
        set({
          saving: false,
          error: err instanceof Error ? err.message : "Failed to create alert",
        });
        return null;
      }
    },

    snoozeAlert: async (id, durationMins = 10) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new BlockingAlertService(db);
        await service.snooze(id, durationMins);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return false;
        }
        await get().loadAlerts();
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return false;
        }
        set({ saving: false });
        void syncBlockerToNative().catch(() => {});
        triggerBackgroundSync(operation.scopeId);
        return true;
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return false;
        }
        set({
          saving: false,
          error: err instanceof Error ? err.message : "Failed to snooze alert",
        });
        return false;
      }
    },

    completeAlert: async (id) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new BlockingAlertService(db);
        await service.complete(id);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return false;
        }
        await get().loadAlerts();
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return false;
        }
        set({ saving: false });
        void syncBlockerToNative().catch(() => {});
        triggerBackgroundSync(operation.scopeId);
        return true;
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return false;
        }
        set({
          saving: false,
          error: err instanceof Error ? err.message : "Failed to complete alert",
        });
        return false;
      }
    },

    overrideAlert: async (id, phrase, reason) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new BlockingAlertService(db);
        await service.emergencyOverride(id, { confirmationPhrase: phrase, reason });
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return false;
        }
        await get().loadAlerts();
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return false;
        }
        set({ saving: false });
        void syncBlockerToNative().catch(() => {});
        triggerBackgroundSync(operation.scopeId);
        return true;
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return false;
        }
        set({
          saving: false,
          error: err instanceof Error ? err.message : "Emergency override failed",
        });
        return false;
      }
    },
  };
});

registerPostSyncHook(() => useAlertStore.getState().loadAlerts());

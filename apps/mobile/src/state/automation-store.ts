import {
  AutomationEngine,
  type AutomationSortDirection,
  type AutomationSortField,
} from "@spine/core";
import type {
  AutomationAction,
  AutomationConditionGroup,
  AutomationRuleRecord,
  AutomationRunRecord,
  AutomationTriggerEvent,
} from "@spine/types";
import { create } from "zustand";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { toggleFacetValue } from "../lib/table-filter";
import { useAlertStore } from "./alert-store";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

export type EnabledFacetValue = "ENABLED" | "PAUSED";

interface AutomationAccountState {
  /** Local database scope that owns the records currently held in memory. */
  scopeId: string | null;
  rules: AutomationRuleRecord[];
  runs: AutomationRunRecord[];
  enabledFilter: EnabledFacetValue[];
  triggerFilter: AutomationTriggerEvent[];
  sortBy: AutomationSortField;
  sortDir: AutomationSortDirection;
  searchQuery: string;
  loading: boolean;
  saving: boolean;
  error: string | null;
}

interface AutomationState extends AutomationAccountState {
  loadAutomations: () => Promise<void>;
  toggleEnabledFilter: (val: EnabledFacetValue) => Promise<void>;
  toggleTriggerFilter: (trigger: AutomationTriggerEvent) => Promise<void>;
  setSort: (sortBy: AutomationSortField, sortDir: AutomationSortDirection) => Promise<void>;
  setSearchQuery: (q: string) => Promise<void>;
  resetFilters: () => Promise<void>;
  createRule: (input: {
    name: string;
    trigger_event: AutomationTriggerEvent;
    condition?: AutomationConditionGroup;
    action: AutomationAction;
  }) => Promise<AutomationRuleRecord | null>;
  toggleRule: (id: string, isEnabled: boolean) => Promise<void>;
  deleteRule: (id: string) => Promise<void>;
  testRunRule: (rule: AutomationRuleRecord) => Promise<void>;
  clearError: () => void;
  /** Clears all account-owned in-memory state and invalidates pending operations. */
  resetAutomationState: () => void;
}

interface ScopeOperation {
  scopeId: string;
  epoch: number;
}

function emptyAccountState(scopeId: string | null): AutomationAccountState {
  return {
    scopeId,
    rules: [],
    runs: [],
    enabledFilter: [],
    triggerFilter: [],
    sortBy: "updated_at_ms",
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

export const useAutomationStore = create<AutomationState>((set, get) => {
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

    resetAutomationState: () => {
      scopeEpoch += 1;
      set(emptyAccountState(null));
    },

    loadAutomations: async () => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ loading: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const engine = new AutomationEngine(db);
        const { enabledFilter, triggerFilter, sortBy, sortDir, searchQuery } = get();
        const enabled = enabledFilter.length === 1 ? enabledFilter[0] === "ENABLED" : undefined;

        const [rules, runs] = await Promise.all([
          engine.listRules({
            enabled,
            triggers: triggerFilter.length > 0 ? triggerFilter : undefined,
            query: searchQuery,
            sortBy,
            sortDir,
          }),
          engine.listRuns(undefined, 25),
        ]);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({ rules, runs, loading: false });
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load automations",
        });
      }
    },

    toggleEnabledFilter: async (val) => {
      set({ enabledFilter: toggleFacetValue(get().enabledFilter, val) });
      await get().loadAutomations();
    },

    toggleTriggerFilter: async (trigger) => {
      set({ triggerFilter: toggleFacetValue(get().triggerFilter, trigger) });
      await get().loadAutomations();
    },

    setSort: async (sortBy, sortDir) => {
      set({ sortBy, sortDir });
      await get().loadAutomations();
    },

    setSearchQuery: async (searchQuery) => {
      set({ searchQuery });
      await get().loadAutomations();
    },

    resetFilters: async () => {
      set({
        enabledFilter: [],
        triggerFilter: [],
        sortBy: "updated_at_ms",
        sortDir: "desc",
        searchQuery: "",
      });
      await get().loadAutomations();
    },

    createRule: async (input) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const engine = new AutomationEngine(db);
        const created = await engine.createRule(input);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return null;
        }
        await Promise.all([get().loadAutomations(), useAlertStore.getState().loadAlerts()]);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return null;
        }
        set({ saving: false });
        triggerBackgroundSync(operation.scopeId);
        return created;
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return null;
        }
        set({
          saving: false,
          error: err instanceof Error ? err.message : "Failed to create rule",
        });
        return null;
      }
    },

    toggleRule: async (id, isEnabled) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const engine = new AutomationEngine(db);
        await engine.toggleRule(id, isEnabled);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        await Promise.all([get().loadAutomations(), useAlertStore.getState().loadAlerts()]);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({ saving: false });
        triggerBackgroundSync(operation.scopeId);
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({
          saving: false,
          error: err instanceof Error ? err.message : "Failed to update rule",
        });
      }
    },

    deleteRule: async (id) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const engine = new AutomationEngine(db);
        await engine.deleteRule(id);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        await Promise.all([get().loadAutomations(), useAlertStore.getState().loadAlerts()]);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({ saving: false });
        triggerBackgroundSync(operation.scopeId);
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({
          saving: false,
          error: err instanceof Error ? err.message : "Failed to delete rule",
        });
      }
    },

    testRunRule: async (rule) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const engine = new AutomationEngine(db);
        await engine.dispatchEvent(rule.trigger_event, {
          entity_type: "universal_inbox_item",
          entity_id: "test_run",
          raw_text: "Test automation event",
        });
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        await Promise.all([get().loadAutomations(), useAlertStore.getState().loadAlerts()]);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({ saving: false });
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({
          saving: false,
          error: err instanceof Error ? err.message : "Test run failed",
        });
      }
    },
  };
});

registerPostSyncHook(() => useAutomationStore.getState().loadAutomations());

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
import { getLocalDb } from "../lib/local-db";
import { toggleFacetValue } from "../lib/table-filter";
import { useAlertStore } from "./alert-store";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

export type EnabledFacetValue = "ENABLED" | "PAUSED";

interface AutomationState {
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
}

function triggerBackgroundSync() {
  void useSyncStore
    .getState()
    .hydrateSyncStatus()
    .then(() => useSyncStore.getState().syncNow())
    .catch(() => {});
}

export const useAutomationStore = create<AutomationState>((set, get) => ({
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

  clearError: () => set({ error: null }),

  loadAutomations: async () => {
    set({ loading: true, error: null });
    try {
      const db = await getLocalDb();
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
      set({ rules, runs, loading: false });
    } catch (err) {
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
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const engine = new AutomationEngine(db);
      const created = await engine.createRule(input);
      await Promise.all([get().loadAutomations(), useAlertStore.getState().loadAlerts()]);
      set({ saving: false });
      triggerBackgroundSync();
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to create rule",
      });
      return null;
    }
  },

  toggleRule: async (id, isEnabled) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const engine = new AutomationEngine(db);
      await engine.toggleRule(id, isEnabled);
      await Promise.all([get().loadAutomations(), useAlertStore.getState().loadAlerts()]);
      set({ saving: false });
      triggerBackgroundSync();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update rule",
      });
    }
  },

  deleteRule: async (id) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const engine = new AutomationEngine(db);
      await engine.deleteRule(id);
      await Promise.all([get().loadAutomations(), useAlertStore.getState().loadAlerts()]);
      set({ saving: false });
      triggerBackgroundSync();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete rule",
      });
    }
  },

  testRunRule: async (rule) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const engine = new AutomationEngine(db);
      await engine.dispatchEvent(rule.trigger_event, {
        entity_type: "universal_inbox_item",
        entity_id: "test_run",
        raw_text: "Test automation event",
      });
      await Promise.all([get().loadAutomations(), useAlertStore.getState().loadAlerts()]);
      set({ saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Test run failed",
      });
    }
  },
}));

registerPostSyncHook(() => useAutomationStore.getState().loadAutomations());

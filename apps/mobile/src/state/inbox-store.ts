import {
  AutomationEngine,
  type CaptureInboxInput,
  EntityLinkService,
  type InboxCounts,
  InboxService,
  type InboxSortField,
  type InboxTriageTarget,
  type SortDirection,
} from "@spine/core";
import type {
  UniversalInboxContentType,
  UniversalInboxItemRecord,
  UniversalInboxStatus,
} from "@spine/types";
import { create } from "zustand";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { toggleFacetValue } from "../lib/table-filter";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

const EMPTY_COUNTS: InboxCounts = { pending: 0, triaged: 0, archived: 0, total: 0 };

interface InboxAccountState {
  /** Local database scope that owns the records currently held in memory. */
  scopeId: string | null;
  items: UniversalInboxItemRecord[];
  counts: InboxCounts;
  statuses: UniversalInboxStatus[];
  contentTypes: UniversalInboxContentType[];
  sortBy: InboxSortField;
  sortDir: SortDirection;
  searchQuery: string;
  loading: boolean;
  saving: boolean;
  error: string | null;
}

interface InboxState extends InboxAccountState {
  loadInbox: () => Promise<void>;
  toggleStatus: (status: UniversalInboxStatus) => Promise<void>;
  toggleContentType: (contentType: UniversalInboxContentType) => Promise<void>;
  setSort: (sortBy: InboxSortField, sortDir: SortDirection) => Promise<void>;
  setSearchQuery: (query: string) => Promise<void>;
  resetFilters: () => Promise<void>;
  captureItem: (input: CaptureInboxInput) => Promise<UniversalInboxItemRecord | null>;
  triageItem: (id: string, targetType: InboxTriageTarget) => Promise<void>;
  archiveItem: (id: string) => Promise<void>;
  reopenItem: (id: string) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  clearError: () => void;
  /** Clears all account-owned in-memory state and invalidates pending operations. */
  resetInboxState: () => void;
}

interface ScopeOperation {
  scopeId: string;
  epoch: number;
}

function emptyAccountState(scopeId: string | null): InboxAccountState {
  return {
    scopeId,
    items: [],
    counts: { ...EMPTY_COUNTS },
    statuses: ["PENDING"],
    contentTypes: [],
    sortBy: "updated_at_ms",
    sortDir: "desc",
    searchQuery: "",
    loading: false,
    saving: false,
    error: null,
  };
}

function refreshTriagedDestinationStore(targetType: InboxTriageTarget): void {
  switch (targetType) {
    case "task":
      void import("./tasks-store")
        .then((m) => m.useTasksStore.getState().loadTasks())
        .catch(() => {});
      return;
    case "note":
    case "bookmark":
      void import("./knowledge-store")
        .then((m) => m.useKnowledgeStore.getState().loadKnowledge())
        .catch(() => {});
      return;
    case "job_app":
      void import("./career-crm-store")
        .then((m) => m.useCareerCrmStore.getState().loadCareerCrm())
        .catch(() => {});
      return;
    case "calendar_event":
      void import("./calendar-store")
        .then((m) => m.useCalendarStore.getState().loadEvents())
        .catch(() => {});
      return;
    case "ledger_entry":
      void import("./finance-store")
        .then((m) => m.useFinanceStore.getState().loadData())
        .catch(() => {});
      return;
  }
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

export const useInboxStore = create<InboxState>((set, get) => {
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

    resetInboxState: () => {
      scopeEpoch += 1;
      set(emptyAccountState(null));
    },

    loadInbox: async () => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ loading: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new InboxService(db, {
          automations: new AutomationEngine(db),
          links: new EntityLinkService(db),
        });
        const { statuses, contentTypes, sortBy, sortDir, searchQuery } = get();
        const [items, counts] = await Promise.all([
          service.list({
            status: statuses.length === 0 ? "ALL" : undefined,
            statuses: statuses.length > 0 ? statuses : undefined,
            contentTypes: contentTypes.length > 0 ? contentTypes : undefined,
            query: searchQuery,
            sortBy,
            sortDir,
          }),
          service.getCounts(),
        ]);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({ items, counts, loading: false });
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load inbox",
        });
      }
    },

    toggleStatus: async (status) => {
      set({ statuses: toggleFacetValue(get().statuses, status) });
      await get().loadInbox();
    },

    toggleContentType: async (contentType) => {
      set({ contentTypes: toggleFacetValue(get().contentTypes, contentType) });
      await get().loadInbox();
    },

    setSort: async (sortBy, sortDir) => {
      set({ sortBy, sortDir });
      await get().loadInbox();
    },

    setSearchQuery: async (searchQuery) => {
      set({ searchQuery });
      await get().loadInbox();
    },

    resetFilters: async () => {
      set({
        statuses: ["PENDING"],
        contentTypes: [],
        sortBy: "updated_at_ms",
        sortDir: "desc",
        searchQuery: "",
      });
      await get().loadInbox();
    },

    captureItem: async (input) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new InboxService(db, {
          automations: new AutomationEngine(db),
          links: new EntityLinkService(db),
        });
        const created = await service.capture(input);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return null;
        }
        await get().loadInbox();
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
          error: err instanceof Error ? err.message : "Failed to capture item",
        });
        return null;
      }
    },

    triageItem: async (id, targetType) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new InboxService(db, {
          automations: new AutomationEngine(db),
          links: new EntityLinkService(db),
        });
        await service.triage(id, { targetType });
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        await get().loadInbox();
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({ saving: false });
        refreshTriagedDestinationStore(targetType);
        triggerBackgroundSync(operation.scopeId);
      } catch (err) {
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        set({
          saving: false,
          error: err instanceof Error ? err.message : "Failed to triage item",
        });
      }
    },

    archiveItem: async (id) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new InboxService(db, {
          automations: new AutomationEngine(db),
          links: new EntityLinkService(db),
        });
        await service.archive(id);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        await get().loadInbox();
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
          error: err instanceof Error ? err.message : "Failed to archive item",
        });
      }
    },

    reopenItem: async (id) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new InboxService(db, {
          automations: new AutomationEngine(db),
          links: new EntityLinkService(db),
        });
        await service.reopen(id);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        await get().loadInbox();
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
          error: err instanceof Error ? err.message : "Failed to reopen item",
        });
      }
    },

    deleteItem: async (id) => {
      const operation = captureScopeOperation();
      bindScope(operation.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(operation.scopeId);
        const service = new InboxService(db, {
          automations: new AutomationEngine(db),
          links: new EntityLinkService(db),
        });
        await service.delete(id);
        if (!isScopeOperationCurrent(operation)) {
          discardStaleScope(operation);
          return;
        }
        await get().loadInbox();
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
          error: err instanceof Error ? err.message : "Failed to delete item",
        });
      }
    },
  };
});

registerPostSyncHook(() => useInboxStore.getState().loadInbox());

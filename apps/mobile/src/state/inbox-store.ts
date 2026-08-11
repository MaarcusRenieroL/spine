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
import { getLocalDb } from "../lib/local-db";
import { toggleFacetValue } from "../lib/table-filter";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

interface InboxState {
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
}

const EMPTY_COUNTS: InboxCounts = { pending: 0, triaged: 0, archived: 0, total: 0 };

function triggerBackgroundSync() {
  void useSyncStore
    .getState()
    .hydrateSyncStatus()
    .then(() => useSyncStore.getState().syncNow())
    .catch(() => {});
}

export const useInboxStore = create<InboxState>((set, get) => ({
  items: [],
  counts: EMPTY_COUNTS,
  statuses: ["PENDING"],
  contentTypes: [],
  sortBy: "updated_at_ms",
  sortDir: "desc",
  searchQuery: "",
  loading: false,
  saving: false,
  error: null,

  clearError: () => set({ error: null }),

  loadInbox: async () => {
    set({ loading: true, error: null });
    try {
      const db = await getLocalDb();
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
      set({ items, counts, loading: false });
    } catch (err) {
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
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new InboxService(db, {
        automations: new AutomationEngine(db),
        links: new EntityLinkService(db),
      });
      const created = await service.capture(input);
      await get().loadInbox();
      set({ saving: false });
      triggerBackgroundSync();
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to capture item",
      });
      return null;
    }
  },

  triageItem: async (id, targetType) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new InboxService(db, {
        automations: new AutomationEngine(db),
        links: new EntityLinkService(db),
      });
      await service.triage(id, { targetType });
      await get().loadInbox();
      set({ saving: false });
      triggerBackgroundSync();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to triage item",
      });
    }
  },

  archiveItem: async (id) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new InboxService(db, {
        automations: new AutomationEngine(db),
        links: new EntityLinkService(db),
      });
      await service.archive(id);
      await get().loadInbox();
      set({ saving: false });
      triggerBackgroundSync();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to archive item",
      });
    }
  },

  reopenItem: async (id) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new InboxService(db, {
        automations: new AutomationEngine(db),
        links: new EntityLinkService(db),
      });
      await service.reopen(id);
      await get().loadInbox();
      set({ saving: false });
      triggerBackgroundSync();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to reopen item",
      });
    }
  },

  deleteItem: async (id) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new InboxService(db, {
        automations: new AutomationEngine(db),
        links: new EntityLinkService(db),
      });
      await service.delete(id);
      await get().loadInbox();
      set({ saving: false });
      triggerBackgroundSync();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete item",
      });
    }
  },
}));

registerPostSyncHook(() => useInboxStore.getState().loadInbox());

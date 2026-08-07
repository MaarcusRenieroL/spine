import {
  type CaptureInboxInput,
  type InboxCounts,
  type InboxFilterStatus,
  InboxService,
  type InboxTriageTarget,
} from "@spine/core";
import type { UniversalInboxItemRecord } from "@spine/types";
import { create } from "zustand";
import { getLocalDb } from "../lib/local-db";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

interface InboxState {
  items: UniversalInboxItemRecord[];
  counts: InboxCounts;
  filter: InboxFilterStatus;
  searchQuery: string;
  loading: boolean;
  saving: boolean;
  error: string | null;

  loadInbox: () => Promise<void>;
  setFilter: (filter: InboxFilterStatus) => Promise<void>;
  setSearchQuery: (query: string) => Promise<void>;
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
  filter: "PENDING",
  searchQuery: "",
  loading: false,
  saving: false,
  error: null,

  clearError: () => set({ error: null }),

  loadInbox: async () => {
    set({ loading: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new InboxService(db);
      const { filter, searchQuery } = get();
      const [items, counts] = await Promise.all([
        service.list({ status: filter, query: searchQuery }),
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

  setFilter: async (filter) => {
    set({ filter });
    await get().loadInbox();
  },

  setSearchQuery: async (searchQuery) => {
    set({ searchQuery });
    await get().loadInbox();
  },

  captureItem: async (input) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new InboxService(db);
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
      const service = new InboxService(db);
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
      const service = new InboxService(db);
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
      const service = new InboxService(db);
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
      const service = new InboxService(db);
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

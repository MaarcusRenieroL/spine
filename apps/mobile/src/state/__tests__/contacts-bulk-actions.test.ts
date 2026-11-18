import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  bulkDeleteMessage,
  emptySelection,
  orderedSelection,
  pruneSelection,
  toggleSelection,
} from "../../components/bulk-actions/selection";

const mocks = vi.hoisted(() => ({
  deleteContact: vi.fn(),
  listContacts: vi.fn(),
  listInteractions: vi.fn(),
  listJobApps: vi.fn(),
  listEmailReminders: vi.fn(),
  listReviewSnapshots: vi.fn(),
  listEntities: vi.fn(),
  syncNow: vi.fn(),
}));

vi.mock("@spine/core", () => ({
  CareerCrmService: class {
    deleteContact = mocks.deleteContact;
    listContacts = mocks.listContacts;
    listInteractions = mocks.listInteractions;
    listJobApps = mocks.listJobApps;
    listEmailReminders = mocks.listEmailReminders;
    listReviews = mocks.listReviewSnapshots;
    listReviewSnapshots = mocks.listReviewSnapshots;
  },
  KnowledgeService: class {},
  getContactInteractionPayload: (r: { payload: unknown }) => r.payload,
  getContactPayload: (r: { payload: unknown }) => r.payload,
  getEmailReminderPayload: (r: { payload: unknown }) => r.payload,
  getJobAppPayload: (r: { payload: unknown }) => r.payload,
  getReviewSnapshotPayload: (r: { payload: unknown }) => r.payload,
}));

vi.mock("react-native", () => ({
  NativeModules: {},
  Platform: {
    OS: "ios",
    select: (opts: { ios?: unknown; default?: unknown }) => opts.ios ?? opts.default,
  },
}));

vi.mock("../../lib/local-db", () => ({
  getLocalDb: vi.fn().mockResolvedValue({
    listEntities: mocks.listEntities,
  }),
  getLocalDbScopeId: vi.fn().mockReturnValue("local"),
}));

vi.mock("../knowledge-store", () => ({
  useKnowledgeStore: {
    getState: () => ({
      loadKnowledge: vi.fn().mockResolvedValue(undefined),
    }),
  },
}));

vi.mock("../sync-store", () => ({
  registerPostSyncHook: vi.fn(),
  useSyncStore: {
    getState: () => ({
      hydrateSyncStatus: vi.fn().mockResolvedValue(undefined),
      resetSyncState: vi.fn(),
      syncNow: mocks.syncNow,
    }),
  },
}));

import { useCareerCrmStore } from "../career-crm-store";

describe("Contacts bulk actions", () => {
  beforeEach(() => {
    mocks.deleteContact.mockReset().mockResolvedValue(undefined);
    mocks.listContacts.mockReset().mockResolvedValue([]);
    mocks.listInteractions.mockReset().mockResolvedValue([]);
    mocks.listJobApps.mockReset().mockResolvedValue([]);
    mocks.listEmailReminders.mockReset().mockResolvedValue([]);
    mocks.listReviewSnapshots.mockReset().mockResolvedValue([]);
    mocks.listEntities.mockReset().mockResolvedValue([]);
    mocks.syncNow.mockReset().mockResolvedValue(true);
    useCareerCrmStore.getState().resetCareerCrmState();
  });

  it("formats singular and plural confirmation messages for contacts", () => {
    expect(bulkDeleteMessage(1, "contact")).toEqual({
      title: "Delete 1 contact?",
      body: "This contact will be deleted. This cannot be undone.",
    });
    expect(bulkDeleteMessage(3, "contact")).toEqual({
      title: "Delete 3 contacts?",
      body: "These 3 contacts will be deleted. This cannot be undone.",
    });
  });

  it("prunes hidden contacts when search narrows visibleContactIds and preserves display order", () => {
    let sel = emptySelection();
    sel = toggleSelection(sel, "c-2");
    sel = toggleSelection(sel, "c-1");
    sel = toggleSelection(sel, "c-hidden");

    const visibleContactIds = ["c-1", "c-2", "c-3"];
    const pruned = pruneSelection(sel, visibleContactIds);

    expect(orderedSelection(pruned, visibleContactIds)).toEqual(["c-1", "c-2"]);
  });

  it("deletes every selected contact through useCareerCrmStore.deleteContact", async () => {
    const selectedIds = ["c-1", "c-2"];
    await Promise.all(selectedIds.map((id) => useCareerCrmStore.getState().deleteContact(id)));

    expect(mocks.deleteContact).toHaveBeenCalledTimes(2);
    expect(mocks.deleteContact).toHaveBeenNthCalledWith(1, "c-1");
    expect(mocks.deleteContact).toHaveBeenNthCalledWith(2, "c-2");
    expect(useCareerCrmStore.getState().error).toBeNull();
  });
});

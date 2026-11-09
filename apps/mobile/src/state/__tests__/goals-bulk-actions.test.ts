import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  bulkDeleteMessage,
  emptySelection,
  orderedSelection,
  pruneSelection,
  toggleSelection,
} from "../../components/bulk-actions/selection";

const mocks = vi.hoisted(() => ({
  deleteGoal: vi.fn(),
  listGoals: vi.fn(),
  listEntities: vi.fn(),
  syncNow: vi.fn(),
}));

vi.mock("@spine/core", () => ({
  GoalService: class {
    deleteGoal = mocks.deleteGoal;
    listGoals = mocks.listGoals;
  },
  computeGoalProgress: () => ({
    currentValue: 0,
    targetValue: 100,
    percent: 0,
    completedMilestones: 0,
    totalMilestones: 0,
    daysRemaining: 30,
    paceStatus: "ON_TRACK",
  }),
  getGoalPayload: (r: { payload: unknown }) => r.payload,
  toDateString: () => "2026-12-14",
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

vi.mock("../finance-store", () => ({
  registerFinanceMutationHook: vi.fn(),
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

import { useGoalsStore } from "../goals-store";

describe("Goals bulk actions", () => {
  beforeEach(() => {
    mocks.deleteGoal.mockReset().mockResolvedValue(undefined);
    mocks.listGoals.mockReset().mockResolvedValue([]);
    mocks.listEntities.mockReset().mockResolvedValue([]);
    mocks.syncNow.mockReset().mockResolvedValue(true);
    useGoalsStore.getState().resetGoalsState();
  });

  it("formats singular and plural confirmation messages for goals", () => {
    expect(bulkDeleteMessage(1, "goal")).toEqual({
      title: "Delete 1 goal?",
      body: "This goal will be deleted. This cannot be undone.",
    });
    expect(bulkDeleteMessage(3, "goal")).toEqual({
      title: "Delete 3 goals?",
      body: "These 3 goals will be deleted. This cannot be undone.",
    });
  });

  it("prunes hidden goals when filter/search narrows visibleGoalIds and preserves display order", () => {
    let sel = emptySelection();
    sel = toggleSelection(sel, "g-2");
    sel = toggleSelection(sel, "g-1");
    sel = toggleSelection(sel, "g-hidden");

    const visibleGoalIds = ["g-1", "g-2", "g-3"];
    const pruned = pruneSelection(sel, visibleGoalIds);

    expect(orderedSelection(pruned, visibleGoalIds)).toEqual(["g-1", "g-2"]);
  });

  it("deletes every selected goal through useGoalsStore.deleteGoal", async () => {
    const selectedIds = ["g-1", "g-2"];
    await Promise.all(selectedIds.map((id) => useGoalsStore.getState().deleteGoal(id)));

    expect(mocks.deleteGoal).toHaveBeenCalledTimes(2);
    expect(mocks.deleteGoal).toHaveBeenNthCalledWith(1, "g-1");
    expect(mocks.deleteGoal).toHaveBeenNthCalledWith(2, "g-2");
    expect(useGoalsStore.getState().error).toBeNull();
  });
});

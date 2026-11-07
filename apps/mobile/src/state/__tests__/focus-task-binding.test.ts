import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * UX feature #8 — "focus from a task". Completing a Focus session must mark the
 * bound task DONE through the tasks store's own action, and must never throw or
 * resurrect anything when the task is gone or already done.
 *
 * These tests target the extracted `completeBoundTask` seam directly, because
 * driving the real store end-to-end would need the whole SQLite + sync graph.
 */

const taskMocks = vi.hoisted(() => ({
  allTasks: [] as Array<{ id: string; payload: unknown }>,
  setTaskStatus: vi.fn(),
}));

vi.mock("@spine/core", () => ({
  BlockerService: class {},
  FocusService: class {},
  computeFocusElapsedSec: () => 0,
  getBlockerRulePayload: (r: { payload: unknown }) => r.payload,
  getFocusSessionPayload: (r: { payload: unknown }) => r.payload,
  getTaskPayload: (r: { payload: unknown }) => r.payload,
  toDateString: () => "2026-12-10",
}));

vi.mock("../tasks-store", () => ({
  useTasksStore: {
    getState: () => ({
      allTasks: taskMocks.allTasks,
      setTaskStatus: taskMocks.setTaskStatus,
    }),
  },
}));

// The store graph reaches `react-native` via lib/local-db + lib/store-scope,
// whose Flow-typed entry point rollup cannot parse under SSR without a mock.
// Same chain as knowledge-fts.test.ts.
vi.mock("react-native", () => ({
  NativeModules: {},
  Platform: {
    OS: "ios",
    select: (opts: { ios?: unknown; default?: unknown }) => opts.ios ?? opts.default,
  },
}));

vi.mock("../../lib/local-db", () => ({
  getLocalDb: vi.fn().mockResolvedValue(null),
  getLocalDbScopeId: vi.fn().mockReturnValue(null),
}));

vi.mock("../sync-store", () => ({
  registerPostSyncHook: vi.fn(),
  useSyncStore: {
    getState: () => ({
      hydrateSyncStatus: vi.fn(),
      resetSyncState: vi.fn(),
      syncNow: vi.fn(),
    }),
  },
}));

import { completeBoundTask } from "../focus-store";

function task(id: string, status: string) {
  return { id, payload: { id, status, title: id } };
}

describe("completeBoundTask", () => {
  beforeEach(() => {
    taskMocks.allTasks = [];
    taskMocks.setTaskStatus.mockReset();
  });

  it("marks a bound, not-yet-done task DONE through the store's own action", async () => {
    taskMocks.allTasks = [task("t1", "TODO"), task("t2", "IN_PROGRESS")];

    await completeBoundTask("t2");

    expect(taskMocks.setTaskStatus).toHaveBeenCalledWith("t2", "DONE");
    expect(taskMocks.setTaskStatus).toHaveBeenCalledTimes(1);
  });

  it("does nothing at all when no task is bound — the common non-feature path", async () => {
    await completeBoundTask(null);

    expect(taskMocks.setTaskStatus).not.toHaveBeenCalled();
  });

  it("never throws when the bound task was deleted mid-session", async () => {
    // Task list no longer contains the id: the row was removed while focusing.
    taskMocks.allTasks = [task("other", "TODO")];

    await expect(completeBoundTask("deleted-task")).resolves.toBeUndefined();
    expect(taskMocks.setTaskStatus).not.toHaveBeenCalled();
  });

  it("does not re-write a task that is already DONE, so it cannot be resurrected", async () => {
    taskMocks.allTasks = [task("t1", "DONE")];

    await completeBoundTask("t1");

    expect(taskMocks.setTaskStatus).not.toHaveBeenCalled();
  });

  it("does not touch any task other than the bound one", async () => {
    taskMocks.allTasks = [task("t1", "TODO"), task("t2", "TODO"), task("t3", "TODO")];

    await completeBoundTask("t2");

    expect(taskMocks.setTaskStatus.mock.calls).toEqual([["t2", "DONE"]]);
  });

  it("propagates a store failure rather than swallowing it silently", async () => {
    // The store's action rejects. The session has already been persisted by the
    // caller, so failing silently here would leave the task open with no signal.
    taskMocks.allTasks = [task("t1", "TODO")];
    taskMocks.setTaskStatus.mockRejectedValue(new Error("db locked"));

    await expect(completeBoundTask("t1")).rejects.toThrow("db locked");
  });
});

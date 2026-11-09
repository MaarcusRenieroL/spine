/**
 * Tests for the notification schedule bootstrap.
 *
 * These exist because of a live bug: `RootLayout` resynced the moment the
 * session became ready, before `TodayView`'s loadTasks/loadEvents/loadHabits
 * had resolved out of SQLite. It read empty arrays and scheduled nothing, so a
 * cold start produced zero reminders. Both failure modes below are that bug's
 * fingerprints.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));

// The scheduling primitives. Each records what it was asked to do so the tests
// can assert the bootstrap drove them rather than merely returning successfully.
const scheduled: Array<{ kind: string; enabled: boolean; hhmm: string }> = [];
const cancelled: string[] = [];
const scheduledTaskIds: string[] = [];

vi.mock("../lib/notifications", () => ({
  readNotificationSyncSnapshot: vi.fn(),
  resyncScheduledNotificationsFromStores: vi.fn(async () => {
    scheduledTaskIds.push("pass");
  }),
  setHydrationReminder: vi.fn(async (enabled: boolean, hhmm = "") => {
    if (!enabled) cancelled.push("hydration");
    else scheduled.push({ kind: "hydration", enabled, hhmm });
    return true;
  }),
  setBedtimeReminder: vi.fn(async (enabled: boolean, hhmm: string) => {
    if (!enabled) cancelled.push("bedtime");
    else scheduled.push({ kind: "bedtime", enabled, hhmm });
    return true;
  }),
  setNightlyJournalReminder: vi.fn(async (enabled: boolean, hhmm: string) => {
    if (!enabled) cancelled.push("journal");
    else scheduled.push({ kind: "journal", enabled, hhmm });
    return true;
  }),
  configureNotifications: vi.fn(async () => {}),
  sanitizeForOsSurface: (kind: string, title: string, fallback: string) =>
    kind === "task" ? title : fallback,
  buildScheduledNotificationDescriptors: vi.fn(() => []),
}));

vi.mock("../state/tasks-store", () => ({ useTasksStore: makeStore() }));
vi.mock("../state/calendar-store", () => ({ useCalendarStore: makeStore() }));
vi.mock("../state/habits-store", () => ({ useHabitsStore: makeStore() }));
vi.mock("../state/finance-store", () => ({ useFinanceStore: makeStore() }));
vi.mock("../state/alert-store", () => ({ useAlertStore: makeStore() }));
vi.mock("../state/focus-store", () => ({ useFocusStore: makeStore() }));
vi.mock("../state/health-store", () => ({ useHealthStore: makeStore() }));
vi.mock("../state/knowledge-store", () => ({ useKnowledgeStore: makeStore() }));

type Listener = () => void;

function makeStore(): {
  getState: () => Record<string, unknown>;
  subscribe: (listener: Listener) => () => void;
  __emit: () => void;
  __liveListeners: () => number;
  __dropListeners: () => void;
  __state: Record<string, unknown>;
} {
  const listeners = new Set<Listener>();
  const state: Record<string, unknown> = { alerts: [], targets: {}, journalPrefs: {} };
  return {
    __state: state,
    getState: () => state,
    subscribe: (listener: Listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    __emit: () => {
      for (const l of [...listeners]) l();
    },
    __liveListeners: () => listeners.size,
    __dropListeners: () => listeners.clear(),
  };
}

import {
  computeScheduleSignature,
  reconcileAlertReminders,
  startNotificationScheduleSync,
} from "../lib/notification-bootstrap";
import { readNotificationSyncSnapshot } from "../lib/notifications";
import { useAlertStore } from "../state/alert-store";
import { useCalendarStore } from "../state/calendar-store";
import { useFinanceStore } from "../state/finance-store";
import { useFocusStore } from "../state/focus-store";
import { useHabitsStore } from "../state/habits-store";
import { useHealthStore } from "../state/health-store";
import { useKnowledgeStore } from "../state/knowledge-store";
import { useTasksStore } from "../state/tasks-store";

const EMPTY_SNAPSHOT = {
  nowMs: 1_700_000_000_000,
  tasks: [],
  events: [],
  habits: [],
  financeDue: [],
  alerts: [],
  activeFocus: null,
};

function snapshotWith(tasks: unknown[], events: unknown[] = []) {
  return { ...EMPTY_SNAPSHOT, tasks, events };
}

/**
 * The snapshot the next `readNotificationSyncSnapshot()` call returns, so a test
 * can model "the data just landed from SQLite". `null` means cold-start empty.
 */
let nextSnapshot: unknown = null;

const TASK = {
  id: "t-1",
  title: "Pay the landlord",
  due_date: "2026-12-11",
  due_time_hhmm: "09:00",
  status: "TODO",
};

// A failing test can throw before its own `stop()` runs, which would leak its
// subscriptions into the next test and make results order-dependent. Clearing
// every listener here keeps each test honest regardless of what failed above it.
afterEach(() => {
  for (const store of [
    useTasksStore,
    useCalendarStore,
    useHabitsStore,
    useFinanceStore,
    useAlertStore,
    useFocusStore,
    useHealthStore,
    useKnowledgeStore,
  ]) {
    (store as unknown as { __dropListeners: () => void }).__dropListeners();
  }
});

beforeEach(() => {
  scheduled.length = 0;
  cancelled.length = 0;
  scheduledTaskIds.length = 0;
  nextSnapshot = null;
  vi.mocked(readNotificationSyncSnapshot).mockReset();
  vi.mocked(readNotificationSyncSnapshot).mockImplementation(
    async () => (nextSnapshot ?? EMPTY_SNAPSHOT) as never,
  );
});

describe("computeScheduleSignature", () => {
  it("changes when a task's due date changes — the schedule follows the data", () => {
    const before = computeScheduleSignature({
      ...EMPTY_SNAPSHOT,
      tasks: [TASK],
      reminders: [],
    });
    const after = computeScheduleSignature({
      ...EMPTY_SNAPSHOT,
      tasks: [{ ...TASK, due_date: "2026-12-12" }],
      reminders: [],
    });
    expect(before).not.toBe(after);
  });

  it("does NOT change when only a title changes — a retitle must not reschedule everything", () => {
    const before = computeScheduleSignature({
      ...EMPTY_SNAPSHOT,
      tasks: [TASK],
      reminders: [],
    });
    const after = computeScheduleSignature({
      ...EMPTY_SNAPSHOT,
      tasks: [{ ...TASK, title: "Pay the landlord today" }],
      reminders: [],
    });
    expect(after).toBe(before);
  });

  it("does NOT change when a task is simply read as DONE — its reminder is dropped", () => {
    const before = computeScheduleSignature({
      ...EMPTY_SNAPSHOT,
      tasks: [TASK],
      reminders: [],
    });
    const after = computeScheduleSignature({
      ...EMPTY_SNAPSHOT,
      tasks: [],
      reminders: [],
    });
    expect(after).not.toBe(before);
  });

  it("ignores sub-minute drift on a running focus session", () => {
    const base = { ...EMPTY_SNAPSHOT, reminders: [] };
    const focusA = {
      id: "f-1",
      label: "Deep Work",
      status: "RUNNING",
      endsAtMs: 1_700_000_000_000,
    };
    const focusB = { ...focusA, endsAtMs: 1_700_000_008_000 };
    expect(computeScheduleSignature({ ...base, activeFocus: focusA })).toBe(
      computeScheduleSignature({ ...base, activeFocus: focusB }),
    );
  });

  it("changes when a reminder preference flips", () => {
    const base = { ...EMPTY_SNAPSHOT };
    expect(
      computeScheduleSignature({
        ...base,
        reminders: [{ kind: "hydration", enabled: false, hhmm: "" }],
      }),
    ).not.toBe(
      computeScheduleSignature({
        ...base,
        reminders: [{ kind: "hydration", enabled: true, hhmm: "" }],
      }),
    );
  });
});

describe("reconcileAlertReminders", () => {
  it("schedules the reminders whose preference is on", async () => {
    const health = await import("../state/health-store");
    const knowledge = await import("../state/knowledge-store");
    const healthState = (health.useHealthStore as unknown as { __state: Record<string, unknown> })
      .__state;
    const knowledgeState = (
      knowledge.useKnowledgeStore as unknown as { __state: Record<string, unknown> }
    ).__state;
    healthState.targets = {
      hydrationAlertEnabled: true,
      bedtimeAlertEnabled: true,
      targetBedtimeHhmm: "23:00",
    };
    knowledgeState.journalPrefs = { nightlyAlertEnabled: true, nightlyCutoffHhmm: "22:00" };

    await reconcileAlertReminders();

    expect(scheduled).toEqual([
      { kind: "hydration", enabled: true, hhmm: "" },
      { kind: "bedtime", enabled: true, hhmm: "23:00" },
      { kind: "journal", enabled: true, hhmm: "22:00" },
    ]);
  });

  it("cancels, not schedules, the reminders whose preference is off", async () => {
    const health = await import("../state/health-store");
    const knowledge = await import("../state/knowledge-store");
    const healthState = (health.useHealthStore as unknown as { __state: Record<string, unknown> })
      .__state;
    const knowledgeState = (
      knowledge.useKnowledgeStore as unknown as { __state: Record<string, unknown> }
    ).__state;
    healthState.targets = {
      hydrationAlertEnabled: false,
      bedtimeAlertEnabled: false,
      targetBedtimeHhmm: "23:00",
    };
    knowledgeState.journalPrefs = { nightlyAlertEnabled: false, nightlyCutoffHhmm: "22:00" };

    await reconcileAlertReminders();

    expect(scheduled).toEqual([]);
    expect(cancelled).toEqual(["hydration", "bedtime", "journal"]);
  });
});

describe("startNotificationScheduleSync", () => {
  it("resyncs once the data lands, not when it is subscribed", async () => {
    const stop = startNotificationScheduleSync();
    // The eager first pass runs against the empty cold-start baseline: exactly
    // one pass, and nothing has arrived yet.
    await new Promise((r) => setTimeout(r, 50));
    expect(scheduledTaskIds).toHaveLength(1);

    // Data lands — this is what TodayView's loadTasks does.
    nextSnapshot = snapshotWith([TASK]);
    (useTasksStore as unknown as { __emit: () => void }).__emit();

    await new Promise((r) => setTimeout(r, 2_000));
    expect(scheduledTaskIds).toHaveLength(2);

    stop();
  });

  it("does not resync again when the data has not meaningfully changed", async () => {
    vi.mocked(readNotificationSyncSnapshot).mockResolvedValue(EMPTY_SNAPSHOT as never);

    const stop = startNotificationScheduleSync();
    // Let the eager first pass finish; it always runs once because it has no
    // prior signature to compare against.
    await new Promise((r) => setTimeout(r, 50));
    const baseline = scheduledTaskIds.length;

    // Two store writes that change nothing the schedule cares about.
    (useTasksStore as unknown as { __emit: () => void }).__emit();
    (useTasksStore as unknown as { __emit: () => void }).__emit();

    await new Promise((r) => setTimeout(r, 2_000));
    expect(scheduledTaskIds.length).toBe(baseline);
    stop();
  });

  it("stops listening after the returned unsubscribe runs", async () => {
    vi.mocked(readNotificationSyncSnapshot).mockResolvedValue(snapshotWith([TASK]) as never);

    const tasksStore = useTasksStore as unknown as {
      __emit: () => void;
      __liveListeners: () => number;
    };

    const stop = startNotificationScheduleSync();
    await vi.waitFor(() => {
      expect(scheduledTaskIds.length).toBeGreaterThan(0);
    });
    const before = scheduledTaskIds.length;
    const liveBefore = tasksStore.__liveListeners();
    expect(liveBefore).toBeGreaterThan(0);

    stop();
    expect(tasksStore.__liveListeners()).toBe(0);

    tasksStore.__emit();
    await new Promise((r) => setTimeout(r, 2_000));
    expect(scheduledTaskIds.length).toBe(before);
  });
});

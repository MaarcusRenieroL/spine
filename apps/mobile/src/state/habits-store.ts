import {
  type CreateHabitInput,
  type DailyRoutineView,
  HabitService,
  type HabitWithStats,
  type HabitsInsights,
  type HeatmapCell,
  type LocalEntityRecord,
  type UpdateHabitInput,
  buildAnnualHeatmap,
  evaluateHabitsAlerts,
  getCheckinPayload,
  getHabitPayload,
  toDateString,
} from "@spine/core";
import type { HabitCheckinPayload } from "@spine/types";
import { create } from "zustand";
import { recordDiagnosticError } from "../lib/diagnostics";
import { getLocalDb } from "../lib/local-db";
import { createScopeGuard, triggerBackgroundSync } from "../lib/store-scope";
import { useAlertStore } from "./alert-store";
import { registerPostSyncHook } from "./sync-store";

export interface RecentCheckinEntry {
  id: string;
  payload: HabitCheckinPayload;
}

interface HabitsAccountState {
  scopeId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  selectedDate: string;
  lastLoadedDate: string;
  routineView: DailyRoutineView;
  allHabits: HabitWithStats[];
  archivedHabits: HabitWithStats[];
  insights: HabitsInsights | null;
}

export interface HabitsState extends HabitsAccountState {
  loadHabits: (dateStr?: string) => Promise<void>;
  setSelectedDate: (dateStr: string) => Promise<void>;
  toggleHabit: (habitId: string, dateOverride?: string) => Promise<void>;
  incrementHabit: (habitId: string, delta: number) => Promise<void>;
  skipHabit: (habitId: string, note?: string | null) => Promise<void>;
  saveCheckinNote: (habitId: string, note: string | null, dateOverride?: string) => Promise<void>;
  logRelapse: (habitId: string, triggerTag?: string | null, note?: string | null) => Promise<void>;
  deleteCheckin: (checkinId: string) => Promise<void>;
  createHabit: (input: CreateHabitInput) => Promise<LocalEntityRecord | null>;
  updateHabit: (habitId: string, input: UpdateHabitInput) => Promise<void>;
  moveHabitOrder: (habitId: string, direction: "up" | "down") => Promise<void>;
  archiveHabit: (habitId: string, archived?: boolean) => Promise<void>;
  deleteHabit: (habitId: string) => Promise<void>;
  getHabitHeatmap: (habitId: string, days?: number) => Promise<HeatmapCell[]>;
  getRecentCheckins: (habitId: string, limit?: number) => Promise<RecentCheckinEntry[]>;
  clearError: () => void;
  resetHabitsState: () => void;
}

function makeEmptyRoutine(date = toDateString()): DailyRoutineView {
  return {
    date,
    groups: [],
    scheduledCount: 0,
    completedCount: 0,
    completionPct: 0,
  };
}

function emptyHabitsState(scopeId: string | null): HabitsAccountState {
  const today = toDateString();
  return {
    scopeId,
    loading: false,
    saving: false,
    error: null,
    selectedDate: today,
    lastLoadedDate: today,
    routineView: makeEmptyRoutine(today),
    allHabits: [],
    archivedHabits: [],
    insights: null,
  };
}

const guard = createScopeGuard<HabitsAccountState>(emptyHabitsState);

async function computeHabitsSnapshot(scopeId: string, dateStr: string) {
  const db = await getLocalDb(scopeId);
  const habitService = new HabitService(db);

  const [routineView, enrichedAll, insights] = await Promise.all([
    habitService.getDailyRoutineView(dateStr),
    habitService.listHabitsWithStats(dateStr, { includeArchived: true }),
    habitService.getHabitsInsights(toDateString()),
  ]);

  const allHabits = enrichedAll.filter((h) => !h.payload.is_archived);
  const archivedHabits = enrichedAll.filter((h) => h.payload.is_archived);

  return {
    routineView,
    allHabits,
    archivedHabits,
    insights,
  };
}

function applyOptimisticHabitToggle(
  routineView: DailyRoutineView,
  allHabits: HabitWithStats[],
  habitId: string,
  targetDate: string,
): { routineView: DailyRoutineView; allHabits: HabitWithStats[] } {
  const toggleItem = (item: HabitWithStats): HabitWithStats => {
    if (item.record.id !== habitId) return item;
    const isCompleted = item.stats.todayCheckin?.payload.status === "COMPLETED";
    const nextCheckin = isCompleted
      ? null
      : {
          id: item.stats.todayCheckin?.id ?? `optimistic-${habitId}`,
          payload: {
            habit_id: habitId,
            checkin_date: targetDate,
            status: "COMPLETED" as const,
            value: item.payload.target_value ?? 1,
            note: item.stats.todayCheckin?.payload.note ?? null,
            trigger_tag: null,
            source: "MANUAL" as const,
          },
        };
    return {
      ...item,
      stats: {
        ...item.stats,
        todayCheckin: nextCheckin,
      },
    };
  };

  return {
    allHabits: allHabits.map(toggleItem),
    routineView: {
      ...routineView,
      groups: routineView.groups.map((g) => ({
        ...g,
        items: g.items.map((gi) => ({ ...gi, stats: toggleItem(gi).stats })),
      })),
    },
  };
}

export const useHabitsStore = create<HabitsState>((set, get) => {
  async function runMutation<T>(
    fallbackMsg: string,
    defaultReturn: T,
    dateStr: string,
    fn: (db: Awaited<ReturnType<typeof getLocalDb>>) => Promise<T>,
  ): Promise<T> {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb(op.scopeId);
      const result = await fn(db);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      const snapshot = await computeHabitsSnapshot(op.scopeId, dateStr);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      set({ ...snapshot, saving: false });
      triggerBackgroundSync(op.scopeId);
      return result;
    } catch (err) {
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      set({
        saving: false,
        error: err instanceof Error ? err.message : fallbackMsg,
      });
      return defaultReturn;
    }
  }

  return {
    ...emptyHabitsState(null),

    clearError: () => set({ error: null }),

    resetHabitsState: () => {
      guard.bumpEpoch();
      set(emptyHabitsState(null));
    },

    loadHabits: async (dateStr) => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      const today = toDateString();
      const current = get();
      // Auto-advance selectedDate after midnight if user hadn't pinned a past date
      const rolledOver =
        !dateStr &&
        current.selectedDate === current.lastLoadedDate &&
        current.lastLoadedDate !== today;
      const targetDate = dateStr ?? (rolledOver ? today : current.selectedDate) ?? today;

      set({ loading: true, error: null, selectedDate: targetDate, lastLoadedDate: today });
      try {
        const db = await getLocalDb(op.scopeId);
        const snapshot = await computeHabitsSnapshot(op.scopeId, targetDate);
        await evaluateHabitsAlerts(db);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        await useAlertStore.getState().loadAlerts();
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({ ...snapshot, loading: false });
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load habits",
        });
      }
    },

    setSelectedDate: async (dateStr) => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ selectedDate: dateStr, error: null });
      try {
        const snapshot = await computeHabitsSnapshot(op.scopeId, dateStr);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({ ...snapshot });
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          error: err instanceof Error ? err.message : "Failed to switch date",
        });
      }
    },

    toggleHabit: async (habitId, dateOverride) => {
      const prev = get();
      const selectedDate = prev.selectedDate;
      const targetDate = dateOverride ?? selectedDate;
      if (!dateOverride) {
        const optimistic = applyOptimisticHabitToggle(
          prev.routineView,
          prev.allHabits,
          habitId,
          targetDate,
        );
        set(optimistic);
      }
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(op.scopeId);
        const checkin = await new HabitService(db).toggleBinaryCheckin(habitId, targetDate);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        const snapshot = await computeHabitsSnapshot(op.scopeId, selectedDate);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({ ...snapshot, saving: false });
        triggerBackgroundSync(op.scopeId);
        if (checkin.completed) {
          const habitRec = snapshot.allHabits.find((h) => h.record.id === habitId);
          const habitTitle = habitRec?.payload.title ?? "Habit";
          void Promise.all([import("./xp-store"), import("@spine/core")])
            .then(([{ useXpStore }, { XP_REWARDS }]) =>
              useXpStore.getState().awardXp({
                sourceType: "HABIT",
                sourceId: habitId,
                baseXp: XP_REWARDS.HABIT,
                label: habitTitle,
                dateStr: targetDate,
              }),
            )
            .catch((err) => recordDiagnosticError("habits.awardXp", err));
        }
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          routineView: prev.routineView,
          allHabits: prev.allHabits,
          saving: false,
          error: err instanceof Error ? err.message : "Failed to update habit",
        });
      }
    },

    incrementHabit: async (habitId, delta) => {
      const dateStr = get().selectedDate;
      await runMutation("Failed to update progress", undefined, dateStr, async (db) => {
        await new HabitService(db).incrementNumericCheckin(habitId, dateStr, delta);
      });
    },

    skipHabit: async (habitId, note = null) => {
      const dateStr = get().selectedDate;
      await runMutation("Failed to skip habit", undefined, dateStr, async (db) => {
        await new HabitService(db).skipCheckin(habitId, dateStr, note);
      });
    },

    saveCheckinNote: async (habitId, note, dateOverride) => {
      const selectedDate = get().selectedDate;
      const targetDate = dateOverride ?? selectedDate;
      await runMutation("Failed to save note", undefined, selectedDate, async (db) => {
        await new HabitService(db).updateCheckinNote(habitId, targetDate, note);
      });
    },

    logRelapse: async (habitId, triggerTag = null, note = null) => {
      const dateStr = get().selectedDate;
      await runMutation("Failed to log relapse", undefined, dateStr, async (db) => {
        await new HabitService(db).logRelapse(habitId, dateStr, { trigger_tag: triggerTag, note });
      });
    },

    deleteCheckin: async (checkinId) => {
      const dateStr = get().selectedDate;
      await runMutation("Failed to delete check-in", undefined, dateStr, async (db) => {
        await new HabitService(db).deleteCheckin(checkinId);
      });
    },

    createHabit: async (input) => {
      const dateStr = get().selectedDate;
      return runMutation<LocalEntityRecord | null>("Failed to create habit", null, dateStr, (db) =>
        new HabitService(db).createHabit(input),
      );
    },

    updateHabit: async (habitId, input) => {
      const dateStr = get().selectedDate;
      await runMutation("Failed to update habit", undefined, dateStr, async (db) => {
        await new HabitService(db).updateHabit(habitId, input);
      });
    },

    moveHabitOrder: async (habitId, direction) => {
      const dateStr = get().selectedDate;
      const ids = get().allHabits.map((h) => h.record.id);
      const idx = ids.indexOf(habitId);
      if (idx < 0) return;
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= ids.length) return;
      const nextIds = [...ids];
      const tmp = nextIds[idx]!;
      nextIds[idx] = nextIds[swapIdx]!;
      nextIds[swapIdx] = tmp;

      await runMutation("Failed to reorder habits", undefined, dateStr, async (db) => {
        await new HabitService(db).reorderHabits(nextIds);
      });
    },

    archiveHabit: async (habitId, archived = true) => {
      const dateStr = get().selectedDate;
      await runMutation("Failed to archive habit", undefined, dateStr, async (db) => {
        await new HabitService(db).archiveHabit(habitId, archived);
      });
    },

    deleteHabit: async (habitId) => {
      const dateStr = get().selectedDate;
      await runMutation("Failed to delete habit", undefined, dateStr, async (db) => {
        await new HabitService(db).deleteHabit(habitId);
      });
    },

    getHabitHeatmap: async (habitId, days = 365) => {
      const op = guard.capture();
      try {
        const db = await getLocalDb(op.scopeId);
        const habitService = new HabitService(db);
        const habitRow = await habitService.getHabit(habitId);
        if (!habitRow || !guard.isCurrent(op)) return [];
        const checkins = await habitService.listCheckins({ habitId });
        if (!guard.isCurrent(op)) return [];
        return buildAnnualHeatmap(
          getHabitPayload(habitRow),
          checkins.map((c) => ({ id: c.id, payload: getCheckinPayload(c) })),
          toDateString(),
          days,
        );
      } catch (err) {
        if (guard.isCurrent(op)) {
          set({ error: err instanceof Error ? err.message : "Failed to load habit heatmap" });
        }
        return [];
      }
    },

    getRecentCheckins: async (habitId, limit = 14) => {
      const op = guard.capture();
      try {
        const db = await getLocalDb(op.scopeId);
        const checkins = await new HabitService(db).listCheckins({ habitId });
        if (!guard.isCurrent(op)) return [];
        return checkins
          .map((c) => ({ id: c.id, payload: getCheckinPayload(c) }))
          .reverse()
          .slice(0, limit);
      } catch (err) {
        if (guard.isCurrent(op)) {
          set({ error: err instanceof Error ? err.message : "Failed to load recent check-ins" });
        }
        return [];
      }
    },
  };
});

registerPostSyncHook(() => useHabitsStore.getState().loadHabits());

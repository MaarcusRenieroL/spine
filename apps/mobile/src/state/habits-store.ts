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
  seedMockHabitsData,
  toDateString,
} from "@spine/core";
import type { HabitCheckinPayload } from "@spine/types";
import { create } from "zustand";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { useAlertStore } from "./alert-store";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

export interface RecentCheckinEntry {
  id: string;
  payload: HabitCheckinPayload;
}

export interface HabitsState {
  loading: boolean;
  saving: boolean;
  error: string | null;
  selectedDate: string;
  routineView: DailyRoutineView;
  allHabits: HabitWithStats[];
  archivedHabits: HabitWithStats[];
  insights: HabitsInsights | null;
  lastScopeId: string | null;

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
  seedMockData: (force?: boolean) => Promise<void>;
}

const EMPTY_ROUTINE: DailyRoutineView = {
  date: toDateString(),
  groups: [],
  scheduledCount: 0,
  completedCount: 0,
  completionPct: 0,
};

async function computeHabitsSnapshot(dateStr: string) {
  const db = await getLocalDb();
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

export const useHabitsStore = create<HabitsState>((set, get) => ({
  loading: false,
  saving: false,
  error: null,
  selectedDate: toDateString(),
  routineView: EMPTY_ROUTINE,
  allHabits: [],
  archivedHabits: [],
  insights: null,
  lastScopeId: null,

  loadHabits: async (dateStr) => {
    const targetDate = dateStr ?? get().selectedDate ?? toDateString();
    set({ loading: true, error: null, selectedDate: targetDate });
    try {
      const db = await getLocalDb();
      const scopeId = getLocalDbScopeId();
      const habitService = new HabitService(db);
      const existing = await habitService.listHabits({ includeArchived: true });
      if (existing.length === 0 && get().lastScopeId !== scopeId) {
        await seedMockHabitsData(db, { todayDate: toDateString() });
      }
      const snapshot = await computeHabitsSnapshot(targetDate);
      await evaluateHabitsAlerts(db);
      await useAlertStore.getState().loadAlerts();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, loading: false, lastScopeId: scopeId });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to load habits",
      });
    }
  },

  setSelectedDate: async (dateStr) => {
    set({ selectedDate: dateStr, error: null });
    try {
      const snapshot = await computeHabitsSnapshot(dateStr);
      set({ ...snapshot });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : "Failed to switch date",
      });
    }
  },

  toggleHabit: async (habitId, dateOverride) => {
    const selectedDate = get().selectedDate;
    const targetDate = dateOverride ?? selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.toggleBinaryCheckin(habitId, targetDate);
      const snapshot = await computeHabitsSnapshot(selectedDate);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update habit",
      });
    }
  },

  incrementHabit: async (habitId, delta) => {
    const dateStr = get().selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.incrementNumericCheckin(habitId, dateStr, delta);
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update progress",
      });
    }
  },

  skipHabit: async (habitId, note = null) => {
    const dateStr = get().selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.skipCheckin(habitId, dateStr, note);
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to skip habit",
      });
    }
  },

  saveCheckinNote: async (habitId, note, dateOverride) => {
    const selectedDate = get().selectedDate;
    const targetDate = dateOverride ?? selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.updateCheckinNote(habitId, targetDate, note);
      const snapshot = await computeHabitsSnapshot(selectedDate);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to save note",
      });
    }
  },

  logRelapse: async (habitId, triggerTag = null, note = null) => {
    const dateStr = get().selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.logRelapse(habitId, dateStr, { trigger_tag: triggerTag, note });
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to log relapse",
      });
    }
  },

  deleteCheckin: async (checkinId) => {
    const dateStr = get().selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.deleteCheckin(checkinId);
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete check-in",
      });
    }
  },

  createHabit: async (input) => {
    const dateStr = get().selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      const created = await service.createHabit(input);
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to create habit",
      });
      return null;
    }
  },

  updateHabit: async (habitId, input) => {
    const dateStr = get().selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.updateHabit(habitId, input);
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update habit",
      });
    }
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

    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.reorderHabits(nextIds);
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to reorder habits",
      });
    }
  },

  archiveHabit: async (habitId, archived = true) => {
    const dateStr = get().selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.archiveHabit(habitId, archived);
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to archive habit",
      });
    }
  },

  deleteHabit: async (habitId) => {
    const dateStr = get().selectedDate;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new HabitService(db);
      await service.deleteHabit(habitId);
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete habit",
      });
    }
  },

  getHabitHeatmap: async (habitId, days = 365) => {
    const db = await getLocalDb();
    const habitService = new HabitService(db);
    const habitRow = await habitService.getHabit(habitId);
    if (!habitRow) return [];
    const checkins = await habitService.listCheckins({ habitId });
    return buildAnnualHeatmap(
      getHabitPayload(habitRow),
      checkins.map((c) => ({ id: c.id, payload: getCheckinPayload(c) })),
      toDateString(),
      days,
    );
  },

  getRecentCheckins: async (habitId, limit = 14) => {
    const db = await getLocalDb();
    const habitService = new HabitService(db);
    const checkins = await habitService.listCheckins({ habitId });
    return checkins
      .map((c) => ({ id: c.id, payload: getCheckinPayload(c) }))
      .reverse()
      .slice(0, limit);
  },

  seedMockData: async (force = false) => {
    const dateStr = get().selectedDate;
    set({ loading: true, error: null });
    try {
      const db = await getLocalDb();
      await seedMockHabitsData(db, { todayDate: toDateString(), force });
      const snapshot = await computeHabitsSnapshot(dateStr);
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, loading: false });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to seed mock data",
      });
    }
  },
}));

registerPostSyncHook(() => useHabitsStore.getState().loadHabits());

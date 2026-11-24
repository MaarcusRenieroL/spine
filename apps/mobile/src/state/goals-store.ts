import {
  type CreateGoalInput,
  type GoalProgressSummary,
  GoalService,
  type LocalEntityRecord,
  type UpdateGoalInput,
  computeGoalProgress,
  getGoalPayload,
  seedMockGoalsData,
  toDateString,
} from "@spine/core";
import type { GoalPayload, LedgerAccountPayload } from "@spine/types";
import { create } from "zustand";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

export interface GoalViewItem {
  record: LocalEntityRecord;
  payload: GoalPayload;
  progress: GoalProgressSummary;
}

export interface GoalsState {
  loading: boolean;
  saving: boolean;
  error: string | null;
  goals: GoalViewItem[];
  lastScopeId: string | null;

  loadGoals: () => Promise<void>;
  createGoal: (input: CreateGoalInput) => Promise<LocalEntityRecord | null>;
  updateGoal: (goalId: string, patch: UpdateGoalInput) => Promise<void>;
  deleteGoal: (goalId: string) => Promise<void>;
  toggleMilestone: (goalId: string, milestoneId: string) => Promise<void>;
  addMilestone: (goalId: string, title: string, targetDate?: string | null) => Promise<void>;
  removeMilestone: (goalId: string, milestoneId: string) => Promise<void>;
  logNumericProgress: (goalId: string, nextValue: number) => Promise<void>;
  seedSampleData: () => Promise<number>;
}

async function computeGoalViews(): Promise<GoalViewItem[]> {
  const db = await getLocalDb();
  const goalService = new GoalService(db);
  const [rawGoals, tasks, habitCheckins, ledgerAccounts] = await Promise.all([
    goalService.listGoals(),
    db.listEntities("task"),
    db.listEntities("habit_checkin"),
    db.listEntities("ledger_account"),
  ]);

  let financeNetWorthPaise = 0;
  const financeAccountBalancesPaise = new Map<string, number>();
  for (const acc of ledgerAccounts) {
    const ap = acc.payload as unknown as LedgerAccountPayload;
    financeAccountBalancesPaise.set(acc.id, ap.balance_paise);
    if (ap.type === "ASSET") {
      financeNetWorthPaise += ap.balance_paise;
    } else if (ap.type === "LIABILITY") {
      financeNetWorthPaise -= Math.abs(ap.balance_paise);
    }
  }

  const todayDate = toDateString();
  return rawGoals.map((record) => {
    const payload = getGoalPayload(record);
    const progress = computeGoalProgress(payload, {
      todayDate,
      tasks,
      habitCheckins,
      financeNetWorthPaise,
      financeAccountBalancesPaise,
    });
    return { record, payload, progress };
  });
}

export const useGoalsStore = create<GoalsState>((set) => ({
  loading: false,
  saving: false,
  error: null,
  goals: [],
  lastScopeId: null,

  loadGoals: async () => {
    set({ loading: true, error: null });
    try {
      const scopeId = getLocalDbScopeId();
      const goals = await computeGoalViews();
      set({ goals, loading: false, lastScopeId: scopeId });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to load goals",
      });
    }
  },

  createGoal: async (input) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new GoalService(db);
      const created = await service.createGoal(input);
      const goals = await computeGoalViews();
      set({ goals, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to create goal",
      });
      return null;
    }
  },

  updateGoal: async (goalId, patch) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new GoalService(db);
      await service.updateGoal(goalId, patch);
      const goals = await computeGoalViews();
      set({ goals, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update goal",
      });
    }
  },

  deleteGoal: async (goalId) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new GoalService(db);
      await service.deleteGoal(goalId);
      const goals = await computeGoalViews();
      set({ goals, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete goal",
      });
    }
  },

  toggleMilestone: async (goalId, milestoneId) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new GoalService(db);
      await service.toggleMilestone(goalId, milestoneId);
      const goals = await computeGoalViews();
      set({ goals, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to toggle milestone",
      });
    }
  },

  addMilestone: async (goalId, title, targetDate) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new GoalService(db);
      await service.addMilestone(goalId, title, { target_date: targetDate ?? null });
      const goals = await computeGoalViews();
      set({ goals, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to add milestone",
      });
    }
  },

  removeMilestone: async (goalId, milestoneId) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new GoalService(db);
      await service.removeMilestone(goalId, milestoneId);
      const goals = await computeGoalViews();
      set({ goals, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to remove milestone",
      });
    }
  },

  logNumericProgress: async (goalId, nextValue) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new GoalService(db);
      await service.logNumericProgress(goalId, nextValue);
      const goals = await computeGoalViews();
      set({ goals, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to log progress",
      });
    }
  },

  seedSampleData: async () => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const res = await seedMockGoalsData(db);
      const goals = await computeGoalViews();
      set({ goals, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
      return res.createdCount;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to seed goals",
      });
      return 0;
    }
  },
}));

registerPostSyncHook(() => useGoalsStore.getState().loadGoals());

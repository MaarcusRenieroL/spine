import {
  type CreateGoalInput,
  type GoalProgressSummary,
  GoalService,
  type LocalEntityRecord,
  type UpdateGoalInput,
  computeGoalProgress,
  getGoalPayload,
  toDateString,
} from "@spine/core";
import type { GoalPayload, LedgerAccountPayload } from "@spine/types";
import { create } from "zustand";
import { getLocalDb } from "../lib/local-db";
import { createScopeGuard, triggerBackgroundSync } from "../lib/store-scope";
import { registerFinanceMutationHook } from "./finance-store";
import { registerPostSyncHook } from "./sync-store";

export interface GoalViewItem {
  record: LocalEntityRecord;
  payload: GoalPayload;
  progress: GoalProgressSummary;
}

interface GoalsAccountState {
  scopeId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  goals: GoalViewItem[];
}

export interface GoalsState extends GoalsAccountState {
  loadGoals: () => Promise<void>;
  createGoal: (input: CreateGoalInput) => Promise<LocalEntityRecord | null>;
  updateGoal: (goalId: string, patch: UpdateGoalInput) => Promise<void>;
  deleteGoal: (goalId: string) => Promise<void>;
  toggleMilestone: (goalId: string, milestoneId: string) => Promise<void>;
  addMilestone: (goalId: string, title: string, targetDate?: string | null) => Promise<void>;
  removeMilestone: (goalId: string, milestoneId: string) => Promise<void>;
  logNumericProgress: (goalId: string, nextValue: number) => Promise<void>;
  clearError: () => void;
  resetGoalsState: () => void;
}

function emptyGoalsState(scopeId: string | null): GoalsAccountState {
  return {
    scopeId,
    loading: false,
    saving: false,
    error: null,
    goals: [],
  };
}

const guard = createScopeGuard<GoalsAccountState>(emptyGoalsState);

async function computeGoalViews(scopeId: string): Promise<GoalViewItem[]> {
  const db = await getLocalDb(scopeId);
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

export const useGoalsStore = create<GoalsState>((set, get) => {
  async function runMutation<T>(
    fallbackMsg: string,
    defaultReturn: T,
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
      const goals = await computeGoalViews(op.scopeId);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      set({ goals, saving: false });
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
    ...emptyGoalsState(null),

    clearError: () => set({ error: null }),

    resetGoalsState: () => {
      guard.bumpEpoch();
      set(emptyGoalsState(null));
    },

    loadGoals: async () => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ loading: true, error: null });
      try {
        const goals = await computeGoalViews(op.scopeId);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({ goals, loading: false });
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load goals",
        });
      }
    },

    createGoal: (input) =>
      runMutation<LocalEntityRecord | null>("Failed to create goal", null, (db) =>
        new GoalService(db).createGoal(input),
      ),

    updateGoal: (goalId, patch) =>
      runMutation<void>("Failed to update goal", undefined, async (db) => {
        await new GoalService(db).updateGoal(goalId, patch);
      }),

    deleteGoal: (goalId) =>
      runMutation<void>("Failed to delete goal", undefined, async (db) => {
        await new GoalService(db).deleteGoal(goalId);
      }),

    toggleMilestone: (goalId, milestoneId) =>
      runMutation<void>("Failed to toggle milestone", undefined, async (db) => {
        await new GoalService(db).toggleMilestone(goalId, milestoneId);
      }),

    addMilestone: (goalId, title, targetDate) =>
      runMutation<void>("Failed to add milestone", undefined, async (db) => {
        await new GoalService(db).addMilestone(goalId, title, { target_date: targetDate ?? null });
      }),

    removeMilestone: (goalId, milestoneId) =>
      runMutation<void>("Failed to remove milestone", undefined, async (db) => {
        await new GoalService(db).removeMilestone(goalId, milestoneId);
      }),

    logNumericProgress: (goalId, nextValue) =>
      runMutation<void>("Failed to log progress", undefined, async (db) => {
        await new GoalService(db).logNumericProgress(goalId, nextValue);
      }),
  };
});

registerPostSyncHook(() => useGoalsStore.getState().loadGoals());
registerFinanceMutationHook(() => useGoalsStore.getState().loadGoals());

import { getFocusSessionPayload, toDateString } from "@spine/core";
import { type WidgetSnapshot, updateWidgetSnapshot } from "../../modules/spine-widgets";
import { sanitizeForOsSurface } from "./notifications";

export interface WidgetSnapshotInput {
  openTasksCount: number;
  habits: Array<{
    id: string;
    title: string;
    isArchived: boolean;
    isCompletedToday: boolean;
  }>;
  hydrationMl: number;
  hydrationTargetMl: number;
  caloriesConsumed: number;
  caloriesTarget: number;
  /** Remaining daily safe-to-spend in paise (never exposed directly to OS widgets). */
  dailySafeToSpendPaise: number;
  activeFocusLabel: string | null;
  weeklyGraceRemainingMins: number;
  nowMs?: number;
}

/**
 * Builds a Zero-Private-Data OS widget snapshot.
 * Never exposes Vault secrets, encrypted Journal text, or raw INR currency amounts.
 */
export function buildWidgetSnapshot(input: WidgetSnapshotInput): WidgetSnapshot {
  const activeHabits = input.habits.filter((h) => !h.isArchived);
  const doneHabits = activeHabits.filter((h) => h.isCompletedToday);
  const nextHabit = activeHabits.find((h) => !h.isCompletedToday) ?? null;

  let financeStatusLabel = "On Budget";
  if (input.dailySafeToSpendPaise < 0) {
    financeStatusLabel = "Over Budget";
  } else if (input.dailySafeToSpendPaise < 20_000) {
    financeStatusLabel = "Tight";
  }

  return {
    openTasksCount: Math.max(0, input.openTasksCount),
    habitsDone: doneHabits.length,
    habitsTotal: activeHabits.length,
    nextHabitId: nextHabit?.id ?? null,
    nextHabitTitle: nextHabit
      ? sanitizeForOsSurface("habit", nextHabit.title, "Next Habit").slice(0, 24)
      : null,
    hydrationMl: Math.max(0, Math.round(input.hydrationMl)),
    hydrationTargetMl: Math.max(1, Math.round(input.hydrationTargetMl)),
    caloriesConsumed: Math.max(0, Math.round(input.caloriesConsumed)),
    caloriesTarget: Math.max(1, Math.round(input.caloriesTarget)),
    financeStatusLabel,
    activeFocusLabel: input.activeFocusLabel
      ? sanitizeForOsSurface("focus", input.activeFocusLabel, "Deep Focus")
      : null,
    weeklyGraceRemainingMins: Math.max(0, Math.round(input.weeklyGraceRemainingMins)),
    updatedAtMs: input.nowMs ?? Date.now(),
  };
}

export async function syncWidgetsFromStores(): Promise<void> {
  const [
    { useTasksStore },
    { useHabitsStore },
    { useHealthStore },
    { useFinanceStore },
    { useFocusStore },
  ] = await Promise.all([
    import("../state/tasks-store"),
    import("../state/habits-store"),
    import("../state/health-store"),
    import("../state/finance-store"),
    import("../state/focus-store"),
  ]);

  const today = toDateString();
  const tasks = useTasksStore.getState().allTasks;
  const openTasksCount = tasks.filter((t) => {
    const p = t.payload as { status?: string; due_date?: string | null };
    return p.status !== "DONE" && p.status !== "CANCELLED" && p.due_date === today;
  }).length;

  const habits = useHabitsStore.getState().allHabits.map((h) => ({
    id: h.record.id,
    title: h.payload.title,
    isArchived: h.payload.is_archived,
    isCompletedToday: h.stats.todayCheckin?.payload.status === "COMPLETED",
  }));

  const health = useHealthStore.getState();
  const hydrationMl = health.hydrationLogs
    .filter((l) => l.payload.log_date === today)
    .reduce((sum, l) => sum + l.payload.amount_ml, 0);
  const caloriesConsumed = health.nutritionLogs
    .filter((l) => l.payload.log_date === today)
    .reduce((sum, l) => sum + l.payload.calories, 0);

  const dailySafeToSpendPaise =
    useFinanceStore.getState().safeToSpend?.daily_safe_to_spend_paise ?? 0;

  const focus = useFocusStore.getState();
  const activeFocusLabel = focus.activeSession
    ? getFocusSessionPayload(focus.activeSession).label
    : null;
  const weeklyGraceRemainingMins = focus.blocker?.remainingGraceMins ?? 0;

  const snapshot = buildWidgetSnapshot({
    openTasksCount,
    habits,
    hydrationMl,
    hydrationTargetMl: health.targets.hydrationTargetMl,
    caloriesConsumed,
    caloriesTarget: health.targets.caloriesTarget,
    dailySafeToSpendPaise,
    activeFocusLabel,
    weeklyGraceRemainingMins,
  });

  await updateWidgetSnapshot(snapshot);
}

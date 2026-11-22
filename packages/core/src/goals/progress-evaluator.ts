import type { GoalPayload, HabitCheckinPayload, TaskPayload } from "@spine/types";
import { parseDateString, toDateString } from "../habits/date-utils.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";

export type GoalPaceStatus = "AHEAD" | "ON_TRACK" | "BEHIND" | "COMPLETED" | "OVERDUE";

export interface GoalProgressContext {
  todayDate?: string;
  tasks?: readonly LocalEntityRecord[];
  habitCheckins?: readonly LocalEntityRecord[];
  financeNetWorthPaise?: number;
  financeAccountBalancesPaise?: ReadonlyMap<string, number>;
}

export interface GoalProgressSummary {
  currentValue: number;
  targetValue: number;
  percent: number;
  expectedPercent: number;
  paceStatus: GoalPaceStatus;
  daysRemaining: number;
  completedMilestones: number;
  totalMilestones: number;
  sourceLabel: string | null;
}

function daysBetween(startDate: string, endDate: string): number {
  const a = parseDateString(startDate).getTime();
  const b = parseDateString(endDate).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function computeGoalProgress(
  goal: GoalPayload,
  ctx: GoalProgressContext = {},
): GoalProgressSummary {
  const today = ctx.todayDate ?? toDateString();
  const completedMilestones = goal.milestones.filter((m) => m.completed).length;
  const totalMilestones = goal.milestones.length;

  let currentValue = goal.current_value;
  let targetValue = Math.max(1, goal.target_value);
  let sourceLabel: string | null = null;

  if (goal.auto_source === "TASKS_PROJECT" && goal.linked_entity_id && ctx.tasks) {
    const projectTasks = ctx.tasks.filter((t) => {
      const tp = t.payload as unknown as TaskPayload;
      return tp.project_id === goal.linked_entity_id && tp.parent_task_id === null;
    });
    const doneCount = projectTasks.filter((t) => {
      const tp = t.payload as unknown as TaskPayload;
      return tp.status === "DONE";
    }).length;
    currentValue = doneCount;
    targetValue = Math.max(1, projectTasks.length);
    sourceLabel = `Project tasks (${doneCount}/${projectTasks.length})`;
  } else if (goal.auto_source === "HABIT" && goal.linked_entity_id && ctx.habitCheckins) {
    const checkins = ctx.habitCheckins.filter((c) => {
      const cp = c.payload as unknown as HabitCheckinPayload;
      return (
        cp.habit_id === goal.linked_entity_id &&
        cp.status === "COMPLETED" &&
        cp.checkin_date >= goal.start_date &&
        cp.checkin_date <= goal.target_date
      );
    }).length;
    currentValue = checkins;
    sourceLabel = `Habit check-ins (${checkins}/${targetValue})`;
  } else if (goal.auto_source === "FINANCE_NET_WORTH" && ctx.financeNetWorthPaise !== undefined) {
    currentValue = Math.max(0, ctx.financeNetWorthPaise);
    sourceLabel = "Synced from Finance Net Worth";
  } else if (
    goal.auto_source === "FINANCE_ACCOUNT" &&
    goal.linked_entity_id &&
    ctx.financeAccountBalancesPaise
  ) {
    currentValue = Math.max(0, ctx.financeAccountBalancesPaise.get(goal.linked_entity_id) ?? 0);
    sourceLabel = "Synced from Finance Account";
  } else if (goal.mode === "MILESTONE") {
    currentValue = completedMilestones;
    targetValue = Math.max(1, totalMilestones);
  }

  const rawPercent =
    goal.mode === "MILESTONE" && goal.auto_source === "NONE" && totalMilestones === 0
      ? goal.status === "COMPLETED"
        ? 100
        : 0
      : Math.round(Math.min(100, Math.max(0, (currentValue / targetValue) * 100)));

  const totalDays = Math.max(1, daysBetween(goal.start_date, goal.target_date));
  const elapsedDays = Math.max(0, Math.min(totalDays, daysBetween(goal.start_date, today)));
  const expectedPercent = Math.round((elapsedDays / totalDays) * 100);
  const daysRemaining = daysBetween(today, goal.target_date);

  let paceStatus: GoalPaceStatus;
  if (goal.status === "COMPLETED" || rawPercent >= 100) {
    paceStatus = "COMPLETED";
  } else if (daysRemaining < 0) {
    paceStatus = "OVERDUE";
  } else if (rawPercent >= expectedPercent + 8) {
    paceStatus = "AHEAD";
  } else if (rawPercent + 10 < expectedPercent) {
    paceStatus = "BEHIND";
  } else {
    paceStatus = "ON_TRACK";
  }

  return {
    currentValue,
    targetValue,
    percent: rawPercent,
    expectedPercent,
    paceStatus,
    daysRemaining,
    completedMilestones,
    totalMilestones,
    sourceLabel,
  };
}

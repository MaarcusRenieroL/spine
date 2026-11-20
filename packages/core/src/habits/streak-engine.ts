import type { HabitCheckinPayload, HabitCheckinStatus, HabitPayload } from "@spine/types";
import { addDays, diffDays, getDayOfWeek, getWeekStartMonday } from "./date-utils.js";

export interface HabitCheckinLike {
  id: string;
  payload: HabitCheckinPayload;
}

export interface TriggerCount {
  tag: string;
  count: number;
}

export interface HabitStats {
  currentStreak: number;
  longestStreak: number;
  totalCompletions: number;
  thisWeekCompletions: number;
  completionRate30d: number;
  graceDaysUsedThisWeek: number;
  graceDaysRemainingThisWeek: number;
  relapsesCount: number;
  topTriggers: TriggerCount[];
  todayCheckin: HabitCheckinLike | null;
}

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapCell {
  date: string;
  level: HeatmapLevel;
  status: HabitCheckinStatus | null;
  value: number | null;
}

export function isHabitScheduledOnDate(habit: HabitPayload, dateStr: string): boolean {
  if (habit.habit_type === "QUIT") return true;
  if (habit.frequency_type === "WEEKDAYS") {
    const dow = getDayOfWeek(dateStr);
    return habit.weekdays.includes(dow);
  }
  return true;
}

function isPositiveCheckin(habit: HabitPayload, checkin: HabitCheckinPayload | undefined): boolean {
  if (!checkin) return false;
  if (habit.habit_type === "QUIT") {
    return checkin.status === "COMPLETED" || checkin.status === "SKIPPED";
  }
  return checkin.status === "COMPLETED";
}

function buildCheckinMap(checkins: readonly HabitCheckinLike[]): Map<string, HabitCheckinLike> {
  const map = new Map<string, HabitCheckinLike>();
  for (const item of checkins) {
    map.set(item.payload.checkin_date, item);
  }
  return map;
}

function computeQuitStats(
  checkins: readonly HabitCheckinLike[],
  checkinByDate: Map<string, HabitCheckinLike>,
  todayDateStr: string,
): Pick<HabitStats, "currentStreak" | "longestStreak" | "relapsesCount" | "topTriggers"> {
  const relapses = checkins
    .filter((c) => c.payload.status === "RELAPSED" && c.payload.checkin_date <= todayDateStr)
    .sort((a, b) => a.payload.checkin_date.localeCompare(b.payload.checkin_date));

  const triggerMap = new Map<string, number>();
  for (const r of relapses) {
    const tag = r.payload.trigger_tag?.trim();
    if (tag) {
      triggerMap.set(tag, (triggerMap.get(tag) ?? 0) + 1);
    }
  }
  const topTriggers: TriggerCount[] = [...triggerMap.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count);

  const sortedDates = checkins
    .map((c) => c.payload.checkin_date)
    .filter((d) => d <= todayDateStr)
    .sort();

  const earliestDate = sortedDates[0] ?? todayDateStr;
  const lastRelapse = relapses[relapses.length - 1];

  let currentStreak = 0;
  if (lastRelapse) {
    if (lastRelapse.payload.checkin_date === todayDateStr) {
      currentStreak = 0;
    } else {
      currentStreak = Math.max(0, diffDays(lastRelapse.payload.checkin_date, todayDateStr));
    }
  } else {
    // No relapses: count from earliest logged clean day (or 0 if no checkins at all)
    if (sortedDates.length > 0) {
      currentStreak = Math.max(1, diffDays(earliestDate, todayDateStr) + 1);
    }
  }

  // Longest clean streak across recorded history
  let longestStreak = currentStreak;
  if (sortedDates.length > 0) {
    let runStart = earliestDate;
    for (const r of relapses) {
      const span = Math.max(0, diffDays(runStart, r.payload.checkin_date));
      if (span > longestStreak) longestStreak = span;
      runStart = addDays(r.payload.checkin_date, 1);
    }
    const tailSpan = Math.max(0, diffDays(runStart, todayDateStr) + 1);
    if (
      tailSpan > longestStreak &&
      (!lastRelapse || lastRelapse.payload.checkin_date < todayDateStr)
    ) {
      longestStreak = tailSpan;
    }
  }

  // Also ensure single clean check-in without history counts at least 1
  const todayCheckin = checkinByDate.get(todayDateStr);
  if (todayCheckin?.payload.status === "COMPLETED" && currentStreak === 0) {
    currentStreak = 1;
    if (longestStreak < 1) longestStreak = 1;
  }

  return {
    currentStreak,
    longestStreak,
    relapsesCount: relapses.length,
    topTriggers,
  };
}

function computeWeeklyTargetStats(
  habit: HabitPayload,
  checkinByDate: Map<string, HabitCheckinLike>,
  todayDateStr: string,
): { currentStreak: number; longestStreak: number } {
  const target = habit.target_per_week ?? 3;
  const allDates = [...checkinByDate.keys()].filter((d) => d <= todayDateStr).sort();
  if (allDates.length === 0) return { currentStreak: 0, longestStreak: 0 };

  const weekCounts = new Map<string, number>();
  for (const [dateStr, c] of checkinByDate.entries()) {
    if (dateStr > todayDateStr) continue;
    if (isPositiveCheckin(habit, c.payload)) {
      const wk = getWeekStartMonday(dateStr);
      weekCounts.set(wk, (weekCounts.get(wk) ?? 0) + 1);
    }
  }

  const earliestDate = allDates[0];
  if (!earliestDate) return { currentStreak: 0, longestStreak: 0 };
  const currentWeek = getWeekStartMonday(todayDateStr);
  const earliestWeek = getWeekStartMonday(earliestDate);

  let currentStreak = 0;
  let wkCursor = currentWeek;
  const currentWeekCount = weekCounts.get(currentWeek) ?? 0;
  if (currentWeekCount >= target) {
    currentStreak = currentWeekCount;
    wkCursor = addDays(currentWeek, -7);
  } else {
    // Current week still in progress; start streak check from previous week
    wkCursor = addDays(currentWeek, -7);
    currentStreak = currentWeekCount;
  }

  while (wkCursor >= earliestWeek) {
    const count = weekCounts.get(wkCursor) ?? 0;
    if (count >= target) {
      currentStreak += count;
      wkCursor = addDays(wkCursor, -7);
    } else {
      break;
    }
  }

  let longestStreak = currentStreak;
  let running = 0;
  let scanWeek = earliestWeek;
  while (scanWeek <= currentWeek) {
    const count = weekCounts.get(scanWeek) ?? 0;
    if (count >= target) {
      running += count;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
    scanWeek = addDays(scanWeek, 7);
  }

  return { currentStreak, longestStreak };
}

function computeDailyOrWeekdayStats(
  habit: HabitPayload,
  checkinByDate: Map<string, HabitCheckinLike>,
  todayDateStr: string,
): {
  currentStreak: number;
  longestStreak: number;
  graceDaysUsedThisWeek: number;
} {
  const graceAllowance = habit.grace_days_per_week ?? 0;
  const currentWeekStart = getWeekStartMonday(todayDateStr);

  // Count grace days used this week (past scheduled days in current week that were missed or SKIPPED)
  let graceDaysUsedThisWeek = 0;
  let wkScan = currentWeekStart;
  while (wkScan < todayDateStr) {
    if (isHabitScheduledOnDate(habit, wkScan)) {
      const c = checkinByDate.get(wkScan);
      if (!c || c.payload.status === "SKIPPED" || c.payload.status === "PARTIAL") {
        graceDaysUsedThisWeek += 1;
      }
    }
    wkScan = addDays(wkScan, 1);
  }

  const allDates = [...checkinByDate.keys()].filter((d) => d <= todayDateStr).sort();
  if (allDates.length === 0) {
    return { currentStreak: 0, longestStreak: 0, graceDaysUsedThisWeek: 0 };
  }
  const earliestDate = allDates[0];
  if (!earliestDate) {
    return { currentStreak: 0, longestStreak: 0, graceDaysUsedThisWeek: 0 };
  }

  // Current streak: walk backwards from today (or yesterday if today not yet done)
  let cursor = todayDateStr;
  const todayC = checkinByDate.get(todayDateStr);
  if (!isPositiveCheckin(habit, todayC?.payload)) {
    cursor = addDays(todayDateStr, -1);
  }

  let currentStreak = 0;
  const graceUsedPerWeek = new Map<string, number>();

  while (cursor >= earliestDate) {
    if (!isHabitScheduledOnDate(habit, cursor)) {
      cursor = addDays(cursor, -1);
      continue;
    }

    const c = checkinByDate.get(cursor);
    if (isPositiveCheckin(habit, c?.payload)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
      continue;
    }

    const wk = getWeekStartMonday(cursor);
    const used = graceUsedPerWeek.get(wk) ?? 0;
    if (used < graceAllowance) {
      graceUsedPerWeek.set(wk, used + 1);
      cursor = addDays(cursor, -1);
      continue;
    }
    break;
  }

  // Longest streak: scan forward from earliestDate to todayDateStr
  let longestStreak = currentStreak;
  let running = 0;
  const forwardGracePerWeek = new Map<string, number>();
  let scan: string = earliestDate;
  while (scan <= todayDateStr) {
    if (!isHabitScheduledOnDate(habit, scan)) {
      scan = addDays(scan, 1);
      continue;
    }
    const c = checkinByDate.get(scan);
    if (isPositiveCheckin(habit, c?.payload)) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else if (scan < todayDateStr) {
      const wk = getWeekStartMonday(scan);
      const used = forwardGracePerWeek.get(wk) ?? 0;
      if (used < graceAllowance) {
        forwardGracePerWeek.set(wk, used + 1);
      } else {
        running = 0;
      }
    }
    scan = addDays(scan, 1);
  }

  return { currentStreak, longestStreak, graceDaysUsedThisWeek };
}

export function calculateHabitStats(
  habit: HabitPayload,
  checkins: readonly HabitCheckinLike[],
  todayDateStr: string,
): HabitStats {
  const checkinByDate = buildCheckinMap(checkins);
  const todayCheckin = checkinByDate.get(todayDateStr) ?? null;

  const totalCompletions = checkins.filter((c) => isPositiveCheckin(habit, c.payload)).length;

  const weekStart = getWeekStartMonday(todayDateStr);
  const weekEnd = addDays(weekStart, 6);
  const thisWeekCompletions = checkins.filter(
    (c) =>
      c.payload.checkin_date >= weekStart &&
      c.payload.checkin_date <= weekEnd &&
      isPositiveCheckin(habit, c.payload),
  ).length;

  // 30-day completion rate
  let scheduled30d = 0;
  let completed30d = 0;
  for (let i = 0; i < 30; i += 1) {
    const d = addDays(todayDateStr, -i);
    if (!isHabitScheduledOnDate(habit, d)) continue;
    scheduled30d += 1;
    const c = checkinByDate.get(d);
    if (habit.habit_type === "QUIT") {
      if (c?.payload.status !== "RELAPSED" && (c !== undefined || i === 0)) {
        if (c && isPositiveCheckin(habit, c.payload)) completed30d += 1;
      }
    } else if (isPositiveCheckin(habit, c?.payload)) {
      completed30d += 1;
    }
  }
  const completionRate30d = scheduled30d > 0 ? Math.round((completed30d / scheduled30d) * 100) : 0;

  if (habit.habit_type === "QUIT") {
    const quit = computeQuitStats(checkins, checkinByDate, todayDateStr);
    return {
      ...quit,
      totalCompletions,
      thisWeekCompletions,
      completionRate30d,
      graceDaysUsedThisWeek: 0,
      graceDaysRemainingThisWeek: 0,
      todayCheckin,
    };
  }

  if (habit.frequency_type === "X_PER_WEEK") {
    const weekly = computeWeeklyTargetStats(habit, checkinByDate, todayDateStr);
    return {
      currentStreak: weekly.currentStreak,
      longestStreak: weekly.longestStreak,
      totalCompletions,
      thisWeekCompletions,
      completionRate30d,
      graceDaysUsedThisWeek: 0,
      graceDaysRemainingThisWeek: 0,
      relapsesCount: 0,
      topTriggers: [],
      todayCheckin,
    };
  }

  const daily = computeDailyOrWeekdayStats(habit, checkinByDate, todayDateStr);
  const graceAllowance = habit.grace_days_per_week ?? 0;
  return {
    currentStreak: daily.currentStreak,
    longestStreak: daily.longestStreak,
    totalCompletions,
    thisWeekCompletions,
    completionRate30d,
    graceDaysUsedThisWeek: daily.graceDaysUsedThisWeek,
    graceDaysRemainingThisWeek: Math.max(0, graceAllowance - daily.graceDaysUsedThisWeek),
    relapsesCount: 0,
    topTriggers: [],
    todayCheckin,
  };
}

export function buildAnnualHeatmap(
  habit: HabitPayload,
  checkins: readonly HabitCheckinLike[],
  todayDateStr: string,
  days = 365,
): HeatmapCell[] {
  const checkinByDate = buildCheckinMap(checkins);
  const cells: HeatmapCell[] = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDays(todayDateStr, -offset);
    const entry = checkinByDate.get(date);
    if (!entry) {
      cells.push({ date, level: 0, status: null, value: null });
      continue;
    }

    const { status, value } = entry.payload;
    let level: HeatmapLevel = 0;

    if (status === "COMPLETED") {
      level = 4;
    } else if (status === "PARTIAL") {
      if (habit.measurement_type === "NUMERIC" && habit.target_value && value !== null) {
        const ratio = value / habit.target_value;
        level = ratio >= 0.75 ? 3 : ratio >= 0.4 ? 2 : 1;
      } else {
        level = 2;
      }
    } else if (status === "SKIPPED") {
      level = 1;
    } else if (status === "RELAPSED") {
      level = 0;
    }

    cells.push({ date, level, status, value });
  }

  return cells;
}

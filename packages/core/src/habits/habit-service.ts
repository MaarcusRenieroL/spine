import type {
  HabitCheckinPayload,
  HabitCheckinSource,
  HabitCheckinStatus,
  HabitFrequencyType,
  HabitMeasurementType,
  HabitPayload,
  HabitRoutineSlot,
  HabitType,
} from "@spine/types";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { addDays, getWeekStartMonday, toDateString } from "./date-utils.js";
import {
  type HabitCheckinLike,
  type HabitStats,
  type TriggerCount,
  calculateHabitStats,
  isHabitScheduledOnDate,
} from "./streak-engine.js";

export interface CreateHabitInput {
  title: string;
  description?: string | null;
  habit_type?: HabitType;
  frequency_type?: HabitFrequencyType;
  target_per_week?: number | null;
  weekdays?: number[];
  measurement_type?: HabitMeasurementType;
  target_value?: number | null;
  unit?: string | null;
  routine_slot?: HabitRoutineSlot;
  grace_days_per_week?: number;
  cutoff_time_hhmm?: string | null;
  blocking_alert_enabled?: boolean;
  icon?: string | null;
  sort_order?: number;
}

export interface UpdateHabitInput extends Partial<CreateHabitInput> {
  is_archived?: boolean;
}

export interface UpsertCheckinInput {
  habit_id: string;
  checkin_date: string;
  status: HabitCheckinStatus;
  value?: number | null;
  note?: string | null;
  trigger_tag?: string | null;
  source?: HabitCheckinSource;
}

export interface WeekDayDot {
  date: string;
  status: HabitCheckinStatus | null;
}

export interface HabitWithStats {
  record: LocalEntityRecord;
  payload: HabitPayload;
  stats: HabitStats;
  isScheduledToday: boolean;
  weekDays: WeekDayDot[];
}

export interface DailyRoutineGroup {
  slot: HabitRoutineSlot;
  label: string;
  items: HabitWithStats[];
}

export interface DailyRoutineView {
  date: string;
  groups: DailyRoutineGroup[];
  scheduledCount: number;
  completedCount: number;
  completionPct: number;
}

export interface HabitsInsights {
  overallCompletionRate30d: number;
  totalCompletions: number;
  activeHabitCount: number;
  byRoutine: Array<{
    slot: HabitRoutineSlot;
    label: string;
    habitCount: number;
    avgRate30d: number;
  }>;
  topStreaks: Array<{
    habitId: string;
    title: string;
    habitType: HabitType;
    currentStreak: number;
    longestStreak: number;
  }>;
  quitTriggerSummary: TriggerCount[];
}

const ROUTINE_ORDER: ReadonlyArray<{ slot: HabitRoutineSlot; label: string }> = [
  { slot: "MORNING", label: "Morning Routine" },
  { slot: "AFTERNOON", label: "Afternoon Routine" },
  { slot: "EVENING", label: "Evening Routine" },
  { slot: "ANYTIME", label: "Anytime" },
];

export function getHabitPayload(record: LocalEntityRecord): HabitPayload {
  return record.payload as unknown as HabitPayload;
}

export function getCheckinPayload(record: LocalEntityRecord): HabitCheckinPayload {
  return record.payload as unknown as HabitCheckinPayload;
}

function buildWeekDaysForHabit(
  habitCheckins: readonly HabitCheckinLike[],
  weekStart: string,
): WeekDayDot[] {
  const byDate = new Map(habitCheckins.map((c) => [c.payload.checkin_date, c.payload.status]));
  const dots: WeekDayDot[] = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(weekStart, i);
    dots.push({ date, status: byDate.get(date) ?? null });
  }
  return dots;
}

export class HabitService {
  constructor(private db: LocalDatabase) {}

  async createHabit(
    input: CreateHabitInput,
    options: { id?: string; nowMs?: number } = {},
  ): Promise<LocalEntityRecord> {
    const payload: HabitPayload = {
      title: input.title.trim(),
      description: input.description ?? null,
      habit_type: input.habit_type ?? "BUILD",
      frequency_type: input.frequency_type ?? "DAILY",
      target_per_week: input.target_per_week ?? null,
      weekdays: input.weekdays ?? [],
      measurement_type: input.measurement_type ?? "BINARY",
      target_value: input.target_value ?? null,
      unit: input.unit ?? null,
      routine_slot: input.routine_slot ?? "ANYTIME",
      grace_days_per_week: input.grace_days_per_week ?? 0,
      cutoff_time_hhmm: input.cutoff_time_hhmm ?? null,
      blocking_alert_enabled: input.blocking_alert_enabled ?? false,
      icon: input.icon ?? null,
      is_archived: false,
      sort_order: input.sort_order ?? 0,
    };
    return this.db.upsertEntity("habit", payload, options);
  }

  async updateHabit(habitId: string, input: UpdateHabitInput): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("habit", habitId);
    if (!existing) return null;
    const prev = getHabitPayload(existing);
    const merged: HabitPayload = {
      ...prev,
      ...input,
      title: input.title !== undefined ? input.title.trim() : prev.title,
    };
    return this.db.upsertEntity("habit", merged, { id: habitId });
  }

  async archiveHabit(habitId: string, archived = true): Promise<LocalEntityRecord | null> {
    return this.updateHabit(habitId, { is_archived: archived });
  }

  async deleteHabit(habitId: string): Promise<boolean> {
    return this.db.deleteEntity("habit", habitId);
  }

  async getHabit(habitId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("habit", habitId);
  }

  async listHabits(
    options: {
      includeArchived?: boolean;
      routineSlot?: HabitRoutineSlot;
      habitType?: HabitType;
    } = {},
  ): Promise<LocalEntityRecord[]> {
    const all = await this.db.listEntities("habit");
    return all
      .filter((row) => {
        const p = getHabitPayload(row);
        if (!options.includeArchived && p.is_archived) return false;
        if (options.routineSlot && p.routine_slot !== options.routineSlot) return false;
        if (options.habitType && p.habit_type !== options.habitType) return false;
        return true;
      })
      .sort((a, b) => {
        const pa = getHabitPayload(a);
        const pb = getHabitPayload(b);
        if (pa.sort_order !== pb.sort_order) return pa.sort_order - pb.sort_order;
        return a.created_at_ms - b.created_at_ms;
      });
  }

  async listCheckins(
    options: {
      habitId?: string;
      fromDate?: string;
      toDate?: string;
    } = {},
  ): Promise<LocalEntityRecord[]> {
    const all = await this.db.listEntities("habit_checkin");
    return all
      .filter((row) => {
        const p = getCheckinPayload(row);
        if (options.habitId && p.habit_id !== options.habitId) return false;
        if (options.fromDate && p.checkin_date < options.fromDate) return false;
        if (options.toDate && p.checkin_date > options.toDate) return false;
        return true;
      })
      .sort((a, b) =>
        getCheckinPayload(a).checkin_date.localeCompare(getCheckinPayload(b).checkin_date),
      );
  }

  async findCheckinByHabitAndDate(
    habitId: string,
    dateStr: string,
  ): Promise<LocalEntityRecord | null> {
    const list = await this.listCheckins({ habitId, fromDate: dateStr, toDate: dateStr });
    return list[0] ?? null;
  }

  async upsertCheckin(
    input: UpsertCheckinInput,
    options: { nowMs?: number } = {},
  ): Promise<LocalEntityRecord> {
    const existing = await this.findCheckinByHabitAndDate(input.habit_id, input.checkin_date);
    const payload: HabitCheckinPayload = {
      habit_id: input.habit_id,
      checkin_date: input.checkin_date,
      status: input.status,
      value: input.value ?? null,
      note: input.note ?? null,
      trigger_tag: input.trigger_tag ?? null,
      source: input.source ?? "MANUAL",
    };

    if (existing) {
      return this.db.upsertEntity("habit_checkin", payload, {
        id: existing.id,
        nowMs: options.nowMs,
      });
    }
    return this.db.upsertEntity("habit_checkin", payload, { nowMs: options.nowMs });
  }

  async deleteCheckin(checkinId: string): Promise<boolean> {
    return this.db.deleteEntity("habit_checkin", checkinId);
  }

  async updateCheckinNote(
    habitId: string,
    dateStr: string,
    note: string | null,
  ): Promise<LocalEntityRecord> {
    const existing = await this.findCheckinByHabitAndDate(habitId, dateStr);
    const cleanNote = note?.trim() || null;
    if (existing) {
      const prev = getCheckinPayload(existing);
      return this.db.upsertEntity(
        "habit_checkin",
        { ...prev, note: cleanNote },
        { id: existing.id },
      );
    }
    return this.upsertCheckin({
      habit_id: habitId,
      checkin_date: dateStr,
      status: "COMPLETED",
      value: 1,
      note: cleanNote,
      source: "MANUAL",
    });
  }

  async reorderHabits(orderedIds: readonly string[]): Promise<void> {
    for (let i = 0; i < orderedIds.length; i += 1) {
      const id = orderedIds[i];
      if (!id) continue;
      await this.updateHabit(id, { sort_order: i + 1 });
    }
  }

  async toggleBinaryCheckin(
    habitId: string,
    dateStr: string = toDateString(),
  ): Promise<{ completed: boolean; record: LocalEntityRecord | null }> {
    const existing = await this.findCheckinByHabitAndDate(habitId, dateStr);
    if (existing && getCheckinPayload(existing).status === "COMPLETED") {
      await this.db.deleteEntity("habit_checkin", existing.id);
      return { completed: false, record: null };
    }
    const created = await this.upsertCheckin({
      habit_id: habitId,
      checkin_date: dateStr,
      status: "COMPLETED",
      value: 1,
      source: "MANUAL",
    });
    return { completed: true, record: created };
  }

  async incrementNumericCheckin(
    habitId: string,
    dateStr: string,
    delta: number,
  ): Promise<LocalEntityRecord | null> {
    const habitRow = await this.getHabit(habitId);
    if (!habitRow) return null;
    const habit = getHabitPayload(habitRow);
    const target = habit.target_value ?? 1;

    const existing = await this.findCheckinByHabitAndDate(habitId, dateStr);
    const currentValue = existing ? (getCheckinPayload(existing).value ?? 0) : 0;
    const nextValue = Math.max(0, currentValue + delta);

    if (nextValue === 0 && existing) {
      await this.db.deleteEntity("habit_checkin", existing.id);
      return null;
    }

    const status: HabitCheckinStatus = nextValue >= target ? "COMPLETED" : "PARTIAL";
    return this.upsertCheckin({
      habit_id: habitId,
      checkin_date: dateStr,
      status,
      value: nextValue,
      source: "MANUAL",
    });
  }

  async skipCheckin(
    habitId: string,
    dateStr: string = toDateString(),
    note: string | null = null,
  ): Promise<LocalEntityRecord> {
    return this.upsertCheckin({
      habit_id: habitId,
      checkin_date: dateStr,
      status: "SKIPPED",
      value: null,
      note: note?.trim() || null,
      source: "MANUAL",
    });
  }

  async logRelapse(
    habitId: string,
    dateStr: string,
    details: { trigger_tag?: string | null; note?: string | null } = {},
  ): Promise<LocalEntityRecord> {
    return this.upsertCheckin({
      habit_id: habitId,
      checkin_date: dateStr,
      status: "RELAPSED",
      value: 0,
      trigger_tag: details.trigger_tag?.trim() || null,
      note: details.note?.trim() || null,
      source: "MANUAL",
    });
  }

  /**
   * Auto-completion hook for cross-module triggers (Health workouts, Focus sessions,
   * Daily Journal entries).
   */
  async markHabitAutoCompleted(
    habitId: string,
    dateStr: string = toDateString(),
    sourceNote?: string,
  ): Promise<LocalEntityRecord | null> {
    const habitRow = await this.getHabit(habitId);
    if (!habitRow) return null;
    const habit = getHabitPayload(habitRow);

    return this.upsertCheckin({
      habit_id: habitId,
      checkin_date: dateStr,
      status: "COMPLETED",
      value: habit.measurement_type === "NUMERIC" ? (habit.target_value ?? 1) : 1,
      note: sourceNote ?? null,
      source: "AUTO",
    });
  }

  async listHabitsWithStats(
    dateStr: string = toDateString(),
    options: { includeArchived?: boolean } = {},
  ): Promise<HabitWithStats[]> {
    const [habits, allCheckins] = await Promise.all([
      this.listHabits({ includeArchived: options.includeArchived }),
      this.listCheckins(),
    ]);

    const checkinsByHabit = new Map<string, HabitCheckinLike[]>();
    for (const row of allCheckins) {
      const payload = getCheckinPayload(row);
      const bucket = checkinsByHabit.get(payload.habit_id);
      const item: HabitCheckinLike = { id: row.id, payload };
      if (bucket) {
        bucket.push(item);
      } else {
        checkinsByHabit.set(payload.habit_id, [item]);
      }
    }

    const weekStart = getWeekStartMonday(dateStr);

    return habits.map((record) => {
      const payload = getHabitPayload(record);
      const habitCheckins = checkinsByHabit.get(record.id) ?? [];
      const stats = calculateHabitStats(payload, habitCheckins, dateStr);
      const isScheduledToday = isHabitScheduledOnDate(payload, dateStr);
      const weekDays = buildWeekDaysForHabit(habitCheckins, weekStart);
      return { record, payload, stats, isScheduledToday, weekDays };
    });
  }

  async getDailyRoutineView(dateStr: string = toDateString()): Promise<DailyRoutineView> {
    const enriched = await this.listHabitsWithStats(dateStr, { includeArchived: false });

    const groups: DailyRoutineGroup[] = ROUTINE_ORDER.map(({ slot, label }) => ({
      slot,
      label,
      items: enriched.filter((item) => item.payload.routine_slot === slot),
    })).filter((g) => g.items.length > 0);

    const scheduledItems = enriched.filter((item) => item.isScheduledToday);
    const completedCount = scheduledItems.filter(
      (item) => item.stats.todayCheckin?.payload.status === "COMPLETED",
    ).length;
    const scheduledCount = scheduledItems.length;
    const completionPct =
      scheduledCount > 0 ? Math.round((completedCount / scheduledCount) * 100) : 0;

    return {
      date: dateStr,
      groups,
      scheduledCount,
      completedCount,
      completionPct,
    };
  }

  async getHabitsInsights(todayDateStr: string = toDateString()): Promise<HabitsInsights> {
    const active = await this.listHabitsWithStats(todayDateStr, { includeArchived: false });
    const activeHabitCount = active.length;
    const overallCompletionRate30d =
      activeHabitCount > 0
        ? Math.round(
            active.reduce((sum, h) => sum + h.stats.completionRate30d, 0) / activeHabitCount,
          )
        : 0;
    const totalCompletions = active.reduce((sum, h) => sum + h.stats.totalCompletions, 0);

    const byRoutine = ROUTINE_ORDER.map(({ slot, label }) => {
      const items = active.filter((h) => h.payload.routine_slot === slot);
      const avgRate30d =
        items.length > 0
          ? Math.round(items.reduce((sum, h) => sum + h.stats.completionRate30d, 0) / items.length)
          : 0;
      return {
        slot,
        label,
        habitCount: items.length,
        avgRate30d,
      };
    }).filter((r) => r.habitCount > 0);

    const topStreaks = [...active]
      .sort((a, b) => b.stats.currentStreak - a.stats.currentStreak)
      .slice(0, 5)
      .map((h) => ({
        habitId: h.record.id,
        title: h.payload.title,
        habitType: h.payload.habit_type,
        currentStreak: h.stats.currentStreak,
        longestStreak: h.stats.longestStreak,
      }));

    const triggerMap = new Map<string, number>();
    for (const h of active) {
      for (const t of h.stats.topTriggers) {
        triggerMap.set(t.tag, (triggerMap.get(t.tag) ?? 0) + t.count);
      }
    }
    const quitTriggerSummary: TriggerCount[] = [...triggerMap.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);

    return {
      overallCompletionRate30d,
      totalCompletions,
      activeHabitCount,
      byRoutine,
      topStreaks,
      quitTriggerSummary,
    };
  }
}

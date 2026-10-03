import type { HabitCheckinPayload, HabitPayload } from "@spine/types";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { addDays, getDayOfWeek, toDateString } from "./date-utils.js";
import { HabitService } from "./habit-service.js";

export interface MockSeedResult {
  seeded: boolean;
  habitsCreated: number;
  checkinsCreated: number;
}

/** Deterministic pseudo-random number in [0, 1) from two integers. */
function seededUnit(seedA: number, seedB: number): number {
  let x = (seedA * 374761393 + seedB * 668265263) ^ 0x5bd1e995;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x = x ^ (x >>> 16);
  return (x >>> 0) / 4294967296;
}

export async function seedMockHabitsData(
  db: LocalDatabase,
  options: { todayDate?: string; force?: boolean } = {},
): Promise<MockSeedResult> {
  const habitService = new HabitService(db);

  if (!options.force) {
    const existingHabits = await habitService.listHabits({ includeArchived: true });
    if (existingHabits.length > 0) {
      return { seeded: false, habitsCreated: 0, checkinsCreated: 0 };
    }
  }

  const today = options.todayDate ?? toDateString();
  const nowMs = Date.now();

  const habitDefs: Array<{
    key: string;
    payload: Omit<HabitPayload, "is_archived">;
    successRate: number;
  }> = [
    {
      key: "sunlight",
      payload: {
        title: "Morning Sunlight & Walk",
        description: "15 minutes outside within 30 mins of waking up.",
        habit_type: "BUILD",
        frequency_type: "DAILY",
        target_per_week: null,
        weekdays: [],
        measurement_type: "BINARY",
        target_value: null,
        unit: null,
        routine_slot: "MORNING",
        grace_days_per_week: 1,
        cutoff_time_hhmm: null,
        blocking_alert_enabled: false,
        icon: "sunny-outline",
        sort_order: 1,
      },
      successRate: 0.88,
    },
    {
      key: "hydrate",
      payload: {
        title: "Hydrate 3L Water",
        description: "Track daily water intake in 250 ml increments.",
        habit_type: "BUILD",
        frequency_type: "DAILY",
        target_per_week: null,
        weekdays: [],
        measurement_type: "NUMERIC",
        target_value: 3000,
        unit: "ml",
        routine_slot: "ANYTIME",
        grace_days_per_week: 0,
        cutoff_time_hhmm: null,
        blocking_alert_enabled: false,
        icon: "water-outline",
        sort_order: 2,
      },
      successRate: 0.82,
    },
    {
      key: "deepwork",
      payload: {
        title: "Deep Work Block",
        description: "Distraction-free coding or writing before checking feeds.",
        habit_type: "BUILD",
        frequency_type: "WEEKDAYS",
        target_per_week: null,
        weekdays: [1, 2, 3, 4, 5],
        measurement_type: "NUMERIC",
        target_value: 120,
        unit: "mins",
        routine_slot: "MORNING",
        grace_days_per_week: 1,
        cutoff_time_hhmm: "18:00",
        blocking_alert_enabled: true,
        icon: "flash-outline",
        sort_order: 3,
      },
      successRate: 0.85,
    },
    {
      key: "strength",
      payload: {
        title: "Strength Training",
        description: "4 structured lifting sessions per week.",
        habit_type: "BUILD",
        frequency_type: "X_PER_WEEK",
        target_per_week: 4,
        weekdays: [],
        measurement_type: "BINARY",
        target_value: null,
        unit: null,
        routine_slot: "AFTERNOON",
        grace_days_per_week: 0,
        cutoff_time_hhmm: null,
        blocking_alert_enabled: false,
        icon: "barbell-outline",
        sort_order: 4,
      },
      successRate: 0.62,
    },
    {
      key: "reading",
      payload: {
        title: "Read Non-Fiction",
        description: "20 pages before bed instead of screens.",
        habit_type: "BUILD",
        frequency_type: "DAILY",
        target_per_week: null,
        weekdays: [],
        measurement_type: "NUMERIC",
        target_value: 20,
        unit: "pages",
        routine_slot: "EVENING",
        grace_days_per_week: 1,
        cutoff_time_hhmm: null,
        blocking_alert_enabled: false,
        icon: "book-outline",
        sort_order: 5,
      },
      successRate: 0.78,
    },
    {
      key: "shutdown",
      payload: {
        title: "Evening Shutdown & Journal",
        description: "Review today's tasks, set tomorrow's top 3, and log mood.",
        habit_type: "BUILD",
        frequency_type: "DAILY",
        target_per_week: null,
        weekdays: [],
        measurement_type: "BINARY",
        target_value: null,
        unit: null,
        routine_slot: "EVENING",
        grace_days_per_week: 0,
        cutoff_time_hhmm: "22:00",
        blocking_alert_enabled: true,
        icon: "moon-outline",
        sort_order: 6,
      },
      successRate: 0.84,
    },
    {
      key: "no_reels",
      payload: {
        title: "Zero Doomscrolling / Reels",
        description: "Stay off short-form video feeds and infinite scroll.",
        habit_type: "QUIT",
        frequency_type: "DAILY",
        target_per_week: null,
        weekdays: [],
        measurement_type: "BINARY",
        target_value: null,
        unit: null,
        routine_slot: "ANYTIME",
        grace_days_per_week: 0,
        cutoff_time_hhmm: null,
        blocking_alert_enabled: false,
        icon: "ban-outline",
        sort_order: 7,
      },
      successRate: 0.9,
    },
    {
      key: "no_sugar",
      payload: {
        title: "No Sugar / Junk Snacks",
        description: "Avoid refined sugar, pastries, and late-night snacks.",
        habit_type: "QUIT",
        frequency_type: "DAILY",
        target_per_week: null,
        weekdays: [],
        measurement_type: "BINARY",
        target_value: null,
        unit: null,
        routine_slot: "ANYTIME",
        grace_days_per_week: 0,
        cutoff_time_hhmm: null,
        blocking_alert_enabled: false,
        icon: "shield-checkmark-outline",
        sort_order: 8,
      },
      successRate: 0.92,
    },
  ];

  const createdIds = new Map<string, string>();
  for (let i = 0; i < habitDefs.length; i += 1) {
    const def = habitDefs[i];
    if (!def) continue;
    const rec = await habitService.createHabit(def.payload, {
      nowMs: nowMs - (habitDefs.length - i) * 1000,
    });
    createdIds.set(def.key, rec.id);
  }

  let checkinsCreated = 0;
  const historyDays = 180;

  const reelsRelapseOffsets = new Map<number, string>([
    [11, "Late night boredom"],
    [29, "Post-work fatigue"],
    [54, "Stress"],
  ]);
  const sugarRelapseOffsets = new Map<number, string>([
    [16, "Social outing"],
    [43, "Late night cravings"],
  ]);

  for (let hIdx = 0; hIdx < habitDefs.length; hIdx += 1) {
    const def = habitDefs[hIdx];
    if (!def) continue;
    const habitId = createdIds.get(def.key)!;
    const p = def.payload;

    for (let offset = historyDays; offset >= 1; offset -= 1) {
      const dateStr = addDays(today, -offset);

      if (p.frequency_type === "WEEKDAYS") {
        const dow = getDayOfWeek(dateStr);
        if (!p.weekdays.includes(dow)) continue;
      }

      if (def.key === "no_reels") {
        const relapseTrigger = reelsRelapseOffsets.get(offset);
        if (relapseTrigger) {
          await db.upsertEntity("habit_checkin", {
            habit_id: habitId,
            checkin_date: dateStr,
            status: "RELAPSED",
            value: 0,
            note: "Caught myself scrolling after dinner",
            trigger_tag: relapseTrigger,
            source: "MANUAL",
          } satisfies HabitCheckinPayload);
          checkinsCreated += 1;
        } else {
          await db.upsertEntity("habit_checkin", {
            habit_id: habitId,
            checkin_date: dateStr,
            status: "COMPLETED",
            value: 1,
            note: null,
            trigger_tag: null,
            source: "MANUAL",
          } satisfies HabitCheckinPayload);
          checkinsCreated += 1;
        }
        continue;
      }

      if (def.key === "no_sugar") {
        const relapseTrigger = sugarRelapseOffsets.get(offset);
        if (relapseTrigger) {
          await db.upsertEntity("habit_checkin", {
            habit_id: habitId,
            checkin_date: dateStr,
            status: "RELAPSED",
            value: 0,
            note: null,
            trigger_tag: relapseTrigger,
            source: "MANUAL",
          } satisfies HabitCheckinPayload);
          checkinsCreated += 1;
        } else {
          await db.upsertEntity("habit_checkin", {
            habit_id: habitId,
            checkin_date: dateStr,
            status: "COMPLETED",
            value: 1,
            note: null,
            trigger_tag: null,
            source: "MANUAL",
          } satisfies HabitCheckinPayload);
          checkinsCreated += 1;
        }
        continue;
      }

      if (def.key === "sunlight" && offset === 4) {
        await db.upsertEntity("habit_checkin", {
          habit_id: habitId,
          checkin_date: dateStr,
          status: "SKIPPED",
          value: null,
          note: "Heavy rain morning",
          trigger_tag: null,
          source: "MANUAL",
        } satisfies HabitCheckinPayload);
        checkinsCreated += 1;
        continue;
      }

      const roll = seededUnit(hIdx + 17, offset);
      if (roll < def.successRate) {
        const val = p.measurement_type === "NUMERIC" ? (p.target_value ?? 1) : 1;
        await db.upsertEntity("habit_checkin", {
          habit_id: habitId,
          checkin_date: dateStr,
          status: "COMPLETED",
          value: val,
          note: offset === 2 && def.key === "deepwork" ? "Shipped core sync engine" : null,
          trigger_tag: null,
          source: "MANUAL",
        } satisfies HabitCheckinPayload);
        checkinsCreated += 1;
      } else if (p.measurement_type === "NUMERIC" && roll < def.successRate + 0.1) {
        const partialVal = Math.max(1, Math.round((p.target_value ?? 10) * 0.55));
        await db.upsertEntity("habit_checkin", {
          habit_id: habitId,
          checkin_date: dateStr,
          status: "PARTIAL",
          value: partialVal,
          note: null,
          trigger_tag: null,
          source: "MANUAL",
        } satisfies HabitCheckinPayload);
        checkinsCreated += 1;
      }
    }
  }

  // Seed today's realistic in-progress state
  await habitService.upsertCheckin({
    habit_id: createdIds.get("sunlight")!,
    checkin_date: today,
    status: "COMPLETED",
    value: 1,
  });
  await habitService.upsertCheckin({
    habit_id: createdIds.get("hydrate")!,
    checkin_date: today,
    status: "PARTIAL",
    value: 2000,
  });
  await habitService.upsertCheckin({
    habit_id: createdIds.get("deepwork")!,
    checkin_date: today,
    status: "PARTIAL",
    value: 90,
  });
  await habitService.upsertCheckin({
    habit_id: createdIds.get("no_reels")!,
    checkin_date: today,
    status: "COMPLETED",
    value: 1,
  });
  checkinsCreated += 4;

  return {
    seeded: true,
    habitsCreated: habitDefs.length,
    checkinsCreated,
  };
}

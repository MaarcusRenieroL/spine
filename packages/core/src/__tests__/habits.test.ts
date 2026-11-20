import {
  BlockingAlertService,
  HabitService,
  LocalDatabase,
  addDays,
  buildAnnualHeatmap,
  calculateHabitStats,
  evaluateHabitsAlerts,
  getCheckinPayload,
  getHabitPayload,
  initLocalDatabase,
  seedMockHabitsData,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { describe, expect, it } from "vitest";

async function setupHabitsDb() {
  const executor = new NodeSqliteExecutor(":memory:");
  await initLocalDatabase(executor);
  const db = new LocalDatabase(executor);
  const habits = new HabitService(db);
  return { executor, db, habits };
}

describe("Habits core", () => {
  it("supports habit CRUD, idempotent check-ins, binary toggle, and numeric increments", async () => {
    const { executor, habits } = await setupHabitsDb();
    try {
      const water = await habits.createHabit({
        title: "Drink Water",
        measurement_type: "NUMERIC",
        target_value: 3000,
        unit: "ml",
        routine_slot: "ANYTIME",
      });
      const walk = await habits.createHabit({
        title: "Morning Walk",
        measurement_type: "BINARY",
        routine_slot: "MORNING",
      });

      const today = "2026-12-06";
      const firstInc = await habits.incrementNumericCheckin(water.id, today, 1500);
      expect(firstInc && getCheckinPayload(firstInc).status).toBe("PARTIAL");
      expect(firstInc && getCheckinPayload(firstInc).value).toBe(1500);

      const secondInc = await habits.incrementNumericCheckin(water.id, today, 1500);
      expect(secondInc && getCheckinPayload(secondInc).status).toBe("COMPLETED");
      expect(secondInc && getCheckinPayload(secondInc).value).toBe(3000);

      // Idempotent toggle on/off
      const on = await habits.toggleBinaryCheckin(walk.id, today);
      expect(on.completed).toBe(true);
      const off = await habits.toggleBinaryCheckin(walk.id, today);
      expect(off.completed).toBe(false);

      const view = await habits.getDailyRoutineView(today);
      expect(view.scheduledCount).toBe(2);
      expect(view.completedCount).toBe(1);
      expect(view.groups[0]?.items[0]?.weekDays).toHaveLength(7);
    } finally {
      executor.close();
    }
  });

  it("preserves streaks with grace days and breaks when grace allowance is exceeded", async () => {
    const { executor, habits } = await setupHabitsDb();
    try {
      const habit = await habits.createHabit({
        title: "Read 20 pages",
        frequency_type: "DAILY",
        grace_days_per_week: 1,
      });

      const days = [
        "2026-11-30",
        "2026-12-01",
        // 2026-12-02 missed (1 grace day used)
        "2026-12-03",
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
      ];
      for (const d of days) {
        await habits.upsertCheckin({ habit_id: habit.id, checkin_date: d, status: "COMPLETED" });
      }

      const checkins = (await habits.listCheckins({ habitId: habit.id })).map((c) => ({
        id: c.id,
        payload: getCheckinPayload(c),
      }));
      const statsWithGrace = calculateHabitStats(getHabitPayload(habit), checkins, "2026-12-06");
      expect(statsWithGrace.currentStreak).toBe(6);
      expect(statsWithGrace.graceDaysUsedThisWeek).toBe(1);
      expect(statsWithGrace.graceDaysRemainingThisWeek).toBe(0);

      const habit2 = await habits.createHabit({
        title: "No Grace",
        frequency_type: "DAILY",
        grace_days_per_week: 0,
      });
      await habits.upsertCheckin({
        habit_id: habit2.id,
        checkin_date: "2026-12-03",
        status: "COMPLETED",
      });
      await habits.upsertCheckin({
        habit_id: habit2.id,
        checkin_date: "2026-12-05",
        status: "COMPLETED",
      });
      await habits.upsertCheckin({
        habit_id: habit2.id,
        checkin_date: "2026-12-06",
        status: "COMPLETED",
      });
      const checkins2 = (await habits.listCheckins({ habitId: habit2.id })).map((c) => ({
        id: c.id,
        payload: getCheckinPayload(c),
      }));
      const statsNoGrace = calculateHabitStats(getHabitPayload(habit2), checkins2, "2026-12-06");
      expect(statsNoGrace.currentStreak).toBe(2);
    } finally {
      executor.close();
    }
  });

  it("tracks QUIT habit clean streaks, relapses, trigger counts, and heatmaps", async () => {
    const { executor, habits } = await setupHabitsDb();
    try {
      const quit = await habits.createHabit({
        title: "Zero Reels",
        habit_type: "QUIT",
      });
      const today = "2026-12-06";
      await habits.upsertCheckin({
        habit_id: quit.id,
        checkin_date: addDays(today, -10),
        status: "COMPLETED",
      });
      await habits.logRelapse(quit.id, addDays(today, -4), {
        trigger_tag: "Stress",
        note: "Long day",
      });
      await habits.upsertCheckin({
        habit_id: quit.id,
        checkin_date: today,
        status: "COMPLETED",
      });

      const checkins = (await habits.listCheckins({ habitId: quit.id })).map((c) => ({
        id: c.id,
        payload: getCheckinPayload(c),
      }));
      const stats = calculateHabitStats(getHabitPayload(quit), checkins, today);
      expect(stats.currentStreak).toBe(4);
      expect(stats.relapsesCount).toBe(1);
      expect(stats.topTriggers).toEqual([{ tag: "Stress", count: 1 }]);

      const heatmap = buildAnnualHeatmap(getHabitPayload(quit), checkins, today, 30);
      expect(heatmap).toHaveLength(30);
      expect(heatmap[heatmap.length - 1]?.level).toBe(4);
      expect(heatmap.find((c) => c.date === addDays(today, -4))?.status).toBe("RELAPSED");
    } finally {
      executor.close();
    }
  });

  it("supports explicit grace-day skip, check-in deletion, and insights summary", async () => {
    const { executor, habits } = await setupHabitsDb();
    try {
      const h1 = await habits.createHabit({
        title: "Walk",
        routine_slot: "MORNING",
        grace_days_per_week: 1,
      });
      const today = "2026-12-06";
      const skipped = await habits.skipCheckin(h1.id, today, "Traveling");
      expect(getCheckinPayload(skipped).status).toBe("SKIPPED");
      expect(getCheckinPayload(skipped).note).toBe("Traveling");

      const deleted = await habits.deleteCheckin(skipped.id);
      expect(deleted).toBe(true);
      expect(await habits.findCheckinByHabitAndDate(h1.id, today)).toBeNull();

      await habits.toggleBinaryCheckin(h1.id, today);
      const insights = await habits.getHabitsInsights(today);
      expect(insights.activeHabitCount).toBe(1);
      expect(insights.totalCompletions).toBe(1);
      expect(insights.byRoutine).toHaveLength(1);
      expect(insights.topStreaks[0]?.title).toBe("Walk");
    } finally {
      executor.close();
    }
  });

  it("fires deduplicated cutoff Blocking Alerts and supports auto-completion", async () => {
    const { executor, db, habits } = await setupHabitsDb();
    try {
      const h = await habits.createHabit({
        title: "Evening Shutdown",
        cutoff_time_hhmm: "20:00",
        blocking_alert_enabled: true,
      });

      const nightMs = new Date(2026, 11, 6, 21, 30, 0).getTime();
      const firstEval = await evaluateHabitsAlerts(db, { nowMs: nightMs });
      expect(firstEval.habitsPastCutoff).toBe(1);
      expect(firstEval.createdAlertIds).toHaveLength(1);

      const secondEval = await evaluateHabitsAlerts(db, { nowMs: nightMs });
      expect(secondEval.createdAlertIds).toHaveLength(0);

      await habits.markHabitAutoCompleted(h.id, "2026-12-06", "Daily Journal saved");
      const alertService = new BlockingAlertService(db);
      const alertId = firstEval.createdAlertIds[0]!;
      const resolved = await alertService.complete(alertId);
      expect(resolved.status).toBe("COMPLETED");
    } finally {
      executor.close();
    }
  });

  it("seeds realistic mock habits and 180-day check-ins idempotently", async () => {
    const { executor, db, habits } = await setupHabitsDb();
    try {
      const first = await seedMockHabitsData(db, { todayDate: "2026-12-06" });
      expect(first.seeded).toBe(true);
      expect(first.habitsCreated).toBe(8);
      expect(first.checkinsCreated).toBeGreaterThan(500);

      const second = await seedMockHabitsData(db, { todayDate: "2026-12-06" });
      expect(second.seeded).toBe(false);

      const allHabits = await habits.listHabits();
      expect(allHabits).toHaveLength(8);
    } finally {
      executor.close();
    }
  });

  it("tracks thisWeekCompletions, updates check-in notes, and reorders habits", async () => {
    const { executor, habits } = await setupHabitsDb();
    try {
      const gym = await habits.createHabit({
        title: "Gym",
        frequency_type: "X_PER_WEEK",
        target_per_week: 4,
        sort_order: 1,
      });
      const read = await habits.createHabit({
        title: "Read",
        frequency_type: "DAILY",
        sort_order: 2,
      });

      await habits.upsertCheckin({
        habit_id: gym.id,
        checkin_date: "2026-12-01",
        status: "COMPLETED",
      });
      await habits.upsertCheckin({
        habit_id: gym.id,
        checkin_date: "2026-12-03",
        status: "COMPLETED",
      });

      const view = await habits.getDailyRoutineView("2026-12-06");
      const gymStats = view.groups[0]?.items.find((i) => i.record.id === gym.id)?.stats;
      expect(gymStats?.thisWeekCompletions).toBe(2);

      const noted = await habits.updateCheckinNote(gym.id, "2026-12-03", "PR on squats");
      expect(getCheckinPayload(noted).note).toBe("PR on squats");

      await habits.reorderHabits([read.id, gym.id]);
      const reordered = await habits.listHabits();
      expect(reordered[0]?.id).toBe(read.id);
      expect(reordered[1]?.id).toBe(gym.id);
    } finally {
      executor.close();
    }
  });
});

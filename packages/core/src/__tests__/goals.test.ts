import {
  GoalService,
  HabitService,
  LocalDatabase,
  ProjectService,
  TaskService,
  computeGoalProgress,
  getGoalPayload,
  initLocalDatabase,
  seedMockGoalsData,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("goals engine", () => {
  let executor: NodeSqliteExecutor;
  let db: LocalDatabase;
  let goals: GoalService;

  beforeEach(async () => {
    executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    db = new LocalDatabase(executor);
    goals = new GoalService(db);
  });

  afterEach(async () => {
    await executor.close();
  });

  it("manages milestones and marks goal completed when all milestones are done", async () => {
    const rec = await goals.createGoal({
      title: "Launch Portfolio",
      start_date: "2026-12-01",
      target_date: "2026-12-31",
      milestones: [{ title: "Design" }, { title: "Deploy" }],
    });
    const p1 = getGoalPayload(rec);
    expect(p1.milestones).toHaveLength(2);

    await goals.toggleMilestone(rec.id, p1.milestones[0]!.id);
    const afterOne = await db.getEntity("goal", rec.id);
    expect(
      computeGoalProgress(getGoalPayload(afterOne!), { todayDate: "2026-12-10" }).percent,
    ).toBe(50);

    await goals.toggleMilestone(rec.id, p1.milestones[1]!.id);
    const afterTwo = await db.getEntity("goal", rec.id);
    expect(getGoalPayload(afterTwo!).status).toBe("COMPLETED");
    expect(
      computeGoalProgress(getGoalPayload(afterTwo!), { todayDate: "2026-12-10" }).paceStatus,
    ).toBe("COMPLETED");
  });

  it("computes cross-module auto-progress for Tasks projects, Habits, and Finance paise", async () => {
    const projects = new ProjectService(db);
    const tasks = new TaskService(db);
    const habits = new HabitService(db);

    const proj = await projects.createProject({ title: "Q4 Sprint" });
    const t1 = await tasks.createTask({ project_id: proj.id, title: "Task 1" });
    await tasks.createTask({ project_id: proj.id, title: "Task 2" });
    await tasks.updateTask(t1.id, { status: "DONE" });

    const projGoal = await goals.createGoal({
      title: "Finish Q4 Sprint",
      start_date: "2026-12-01",
      target_date: "2026-12-31",
      auto_source: "TASKS_PROJECT",
      linked_entity_id: proj.id,
    });
    const projSummary = computeGoalProgress(getGoalPayload(projGoal), {
      todayDate: "2026-12-10",
      tasks: await tasks.listTasks(),
    });
    expect(projSummary.percent).toBe(50);
    expect(projSummary.sourceLabel).toContain("1/2");

    const habit = await habits.createHabit({ title: "Meditate" });
    await habits.toggleBinaryCheckin(habit.id, "2026-12-05");
    const habitGoal = await goals.createGoal({
      title: "10 Meditations",
      mode: "HABIT_LINKED",
      start_date: "2026-12-01",
      target_date: "2026-12-31",
      target_value: 10,
      auto_source: "HABIT",
      linked_entity_id: habit.id,
    });
    const habitSummary = computeGoalProgress(getGoalPayload(habitGoal), {
      todayDate: "2026-12-10",
      habitCheckins: await db.listEntities("habit_checkin"),
    });
    expect(habitSummary.currentValue).toBe(1);
    expect(habitSummary.percent).toBe(10);

    const financeGoal = await goals.createGoal({
      title: "Save ₹1,00,000",
      mode: "NUMERIC",
      start_date: "2026-12-01",
      target_date: "2026-12-31",
      target_value: 10_000_000,
      unit: "INR",
      is_currency_paise: true,
      auto_source: "FINANCE_NET_WORTH",
    });
    const finSummary = computeGoalProgress(getGoalPayload(financeGoal), {
      todayDate: "2026-12-10",
      financeNetWorthPaise: 5_000_000,
    });
    expect(finSummary.percent).toBe(50);
    expect(finSummary.paceStatus).toBe("AHEAD");
  });

  it("seeds sample goals when empty", async () => {
    const res = await seedMockGoalsData(db);
    expect(res.createdCount).toBe(3);
    const second = await seedMockGoalsData(db);
    expect(second.createdCount).toBe(0);
  });
});

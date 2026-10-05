import {
  BlockingAlertService,
  LocalDatabase,
  ProjectService,
  TaskService,
  evaluateTasksAlerts,
  getProjectPayload,
  getTaskPayload,
  initLocalDatabase,
  parseTaskQuickAdd,
  seedMockTasksData,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { describe, expect, it } from "vitest";

async function setupTasksDb() {
  const executor = new NodeSqliteExecutor(":memory:");
  await initLocalDatabase(executor);
  const db = new LocalDatabase(executor);
  const tasks = new TaskService(db);
  const projects = new ProjectService(db);
  return { executor, db, tasks, projects };
}

describe("Tasks & Projects core", () => {
  it("parses Todoist-style NLP quick-add strings accurately", () => {
    const parsed = parseTaskQuickAdd(
      "Review PR tomorrow at 5pm 45m p1 #dev #urgent @Spine daily !block",
      "2026-12-06",
    );
    expect(parsed.title).toBe("Review PR");
    expect(parsed.priority).toBe("P1");
    expect(parsed.due_date).toBe("2026-12-07");
    expect(parsed.due_time_hhmm).toBe("17:00");
    expect(parsed.estimated_mins).toBe(45);
    expect(parsed.tags).toEqual(["dev", "urgent"]);
    expect(parsed.projectName).toBe("Spine");
    expect(parsed.recurrence_rule).toBe("DAILY");
    expect(parsed.is_blocking_task).toBe(true);
  });

  it("handles recurring task auto-spawn, dependency blocking, and overdue rollover", async () => {
    const { executor, tasks, projects } = await setupTasksDb();
    try {
      const proj = await projects.createProject({ title: "Spine" });
      const dep = await tasks.createTask({
        project_id: proj.id,
        title: "Write API",
        due_date: "2026-12-04",
        priority: "P1",
      });
      const child = await tasks.createTask({
        project_id: proj.id,
        title: "Deploy App",
        due_date: "2026-12-06",
        blocked_by_task_ids: [dep.id],
        recurrence_rule: "WEEKLY",
      });

      const viewsBefore = await tasks.getSmartViews("2026-12-06");
      expect(viewsBefore.overdue).toHaveLength(1);
      expect(viewsBefore.today.find((t) => t.record.id === child.id)?.isBlocked).toBe(true);

      // Complete blocker and roll over overdue
      await tasks.completeTask(dep.id);
      const { nextOccurrence } = await tasks.completeTask(child.id);
      expect(nextOccurrence).not.toBeNull();
      expect(nextOccurrence && getTaskPayload(nextOccurrence).due_date).toBe("2026-12-13");

      // Create another overdue task and roll it over
      const late = await tasks.createTask({ title: "Pay bill", due_date: "2026-12-05" });
      const rolled = await tasks.rolloverOverdueTasks("2026-12-06");
      expect(rolled).toBe(1);
      const updatedLate = await tasks.getTask(late.id);
      expect(updatedLate && getTaskPayload(updatedLate).due_date).toBe("2026-12-06");
    } finally {
      executor.close();
    }
  });

  it("computes project progress rollup and instantiates templates", async () => {
    const { executor, tasks, projects } = await setupTasksDb();
    try {
      const tpl = await projects.createProject({ title: "Sprint Template", is_template: true });
      await tasks.createTask({ project_id: tpl.id, title: "Plan sprint" });
      await tasks.createTask({ project_id: tpl.id, title: "Ship sprint" });

      const cloned = await projects.instantiateTemplate(tpl.id, "Week 50 Sprint");
      expect(getProjectPayload(cloned).is_template).toBe(false);

      const clonedTasks = await tasks.listTasks({ projectId: cloned.id });
      expect(clonedTasks).toHaveLength(2);
      await tasks.completeTask(clonedTasks[0]!.id);

      const stats = await projects.listProjectsWithStats("2026-12-06");
      const week50 = stats.find((s) => s.record.id === cloned.id);
      expect(week50?.progressPct).toBe(50);
      expect(week50?.doneTasks).toBe(1);
      expect(week50?.totalTasks).toBe(2);
    } finally {
      executor.close();
    }
  });

  it("fires Blocking Alerts for overdue blocking tasks and verifies completion", async () => {
    const { executor, db, tasks } = await setupTasksDb();
    try {
      const t = await tasks.createTask({
        title: "Submit tax filing",
        due_date: "2026-12-05",
        is_blocking_task: true,
      });

      const eval1 = await evaluateTasksAlerts(db, {
        nowMs: new Date(2026, 11, 6, 10, 0, 0).getTime(),
      });
      expect(eval1.blockingTasksOverdue).toBe(1);
      expect(eval1.createdAlertIds).toHaveLength(1);

      const alertService = new BlockingAlertService(db);
      await expect(alertService.complete(eval1.createdAlertIds[0]!)).rejects.toThrow();

      await tasks.completeTask(t.id);
      const resolved = await alertService.complete(eval1.createdAlertIds[0]!);
      expect(resolved.status).toBe("COMPLETED");
    } finally {
      executor.close();
    }
  });

  it("seeds realistic projects and tasks idempotently", async () => {
    const { executor, db, tasks, projects } = await setupTasksDb();
    try {
      const first = await seedMockTasksData(db, { todayDate: "2026-12-06" });
      expect(first.seeded).toBe(true);
      expect(first.projectsCreated).toBe(4);
      expect(first.tasksCreated).toBe(16);

      const second = await seedMockTasksData(db, { todayDate: "2026-12-06" });
      expect(second.seeded).toBe(false);

      expect(await projects.listProjects()).toHaveLength(3);
      expect(await projects.listProjects({ templatesOnly: true })).toHaveLength(1);
      expect(await tasks.listTasks({ includeSubtasks: true })).toHaveLength(16);
    } finally {
      executor.close();
    }
  });
});

import { addDays, toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { ProjectService } from "./project-service.js";
import { TaskService } from "./task-service.js";

export interface MockTasksSeedResult {
  seeded: boolean;
  projectsCreated: number;
  tasksCreated: number;
}

export async function seedMockTasksData(
  db: LocalDatabase,
  options: { todayDate?: string; force?: boolean } = {},
): Promise<MockTasksSeedResult> {
  const projectService = new ProjectService(db);
  const taskService = new TaskService(db);

  if (!options.force) {
    const [existingProjects, existingTasks] = await Promise.all([
      projectService.listProjects({ includeArchived: true }),
      taskService.listTasks({ includeSubtasks: true }),
    ]);
    if (existingProjects.length > 0 || existingTasks.length > 0) {
      return { seeded: false, projectsCreated: 0, tasksCreated: 0 };
    }
  }

  const today = options.todayDate ?? toDateString();

  // 3 active projects + 1 reusable template
  const spineProj = await projectService.createProject({
    title: "Spine v1 Launch",
    description: "Complete core personal OS modules and polish mobile UX.",
    status: "ACTIVE",
    target_deadline: addDays(today, 21),
    icon: "rocket-outline",
    sort_order: 1,
  });
  const homeProj = await projectService.createProject({
    title: "Home & Admin",
    description: "Bills, taxes, and household errands.",
    status: "ACTIVE",
    target_deadline: null,
    icon: "home-outline",
    sort_order: 2,
  });
  const prepProj = await projectService.createProject({
    title: "Interview Prep",
    description: "System design, DSA, and portfolio case studies.",
    status: "ACTIVE",
    target_deadline: addDays(today, 14),
    icon: "briefcase-outline",
    sort_order: 3,
  });
  const tplProj = await projectService.createProject({
    title: "Weekly Sprint Checklist",
    description: "Reusable template for weekly planning & review.",
    is_template: true,
    icon: "layers-outline",
    sort_order: 4,
  });

  // Template tasks
  await taskService.createTask({
    project_id: tplProj.id,
    title: "Triage Universal Inbox to zero",
    priority: "P2",
    estimated_mins: 15,
  });
  await taskService.createTask({
    project_id: tplProj.id,
    title: "Review upcoming week deadlines",
    priority: "P2",
    estimated_mins: 20,
  });
  await taskService.createTask({
    project_id: tplProj.id,
    title: "Pick top 3 non-negotiable outcomes",
    priority: "P1",
    estimated_mins: 10,
  });

  // Active tasks across Today, Overdue, Upcoming, Inbox, Kanban statuses
  const apiTask = await taskService.createTask({
    project_id: spineProj.id,
    title: "Finalize offline sync conflict tests",
    description_md: "Verify three-way merge and dead-letter retry behavior.",
    status: "DONE",
    priority: "P1",
    due_date: addDays(today, -1),
    estimated_mins: 45,
    tags: ["dev", "sync"],
  });

  const releaseTask = await taskService.createTask({
    project_id: spineProj.id,
    title: "Run end-to-end mobile smoke test",
    description_md: "Test Vault, Finance, Habits, Focus, and Tasks on Android.",
    status: "IN_PROGRESS",
    priority: "P1",
    due_date: today,
    due_time_hhmm: "19:00",
    estimated_mins: 30,
    tags: ["qa", "mobile"],
    blocked_by_task_ids: [apiTask.id],
  });

  // Subtasks for releaseTask
  await taskService.createTask({
    parent_task_id: releaseTask.id,
    project_id: spineProj.id,
    title: "Verify offline SQLite WAL persistence",
    status: "DONE",
    priority: "P2",
  });
  await taskService.createTask({
    parent_task_id: releaseTask.id,
    project_id: spineProj.id,
    title: "Check Blocking Alert gate & Safety Whitelist",
    status: "TODO",
    priority: "P2",
  });

  await taskService.createTask({
    project_id: spineProj.id,
    title: "Draft Calendar & Time-Blocking spec",
    status: "TODO",
    priority: "P2",
    due_date: addDays(today, 2),
    estimated_mins: 40,
    tags: ["planning"],
  });

  await taskService.createTask({
    project_id: spineProj.id,
    title: "Clean up unused test fixtures",
    status: "WAITING",
    priority: "P4",
    due_date: addDays(today, 5),
    tags: ["cleanup"],
  });

  // Overdue tasks (for rollover banner demo)
  await taskService.createTask({
    project_id: homeProj.id,
    title: "Pay broadband & electricity bill",
    status: "TODO",
    priority: "P1",
    due_date: addDays(today, -1),
    estimated_mins: 10,
    tags: ["bills"],
  });
  await taskService.createTask({
    project_id: homeProj.id,
    title: "Renew passport address update",
    status: "TODO",
    priority: "P3",
    due_date: addDays(today, -2),
    estimated_mins: 20,
    tags: ["admin"],
  });

  // Today + Recurring
  await taskService.createTask({
    project_id: prepProj.id,
    title: "Solve 2 medium graph problems",
    status: "TODO",
    priority: "P2",
    due_date: today,
    estimated_mins: 60,
    tags: ["dsa"],
    recurrence_rule: "DAILY",
  });
  await taskService.createTask({
    project_id: prepProj.id,
    title: "System Design: Distributed Rate Limiter",
    status: "IN_PROGRESS",
    priority: "P2",
    due_date: addDays(today, 1),
    estimated_mins: 50,
    tags: ["sysdesign"],
  });
  await taskService.createTask({
    project_id: prepProj.id,
    title: "Send follow-up email to recruiter",
    status: "TODO",
    priority: "P1",
    due_date: today,
    due_time_hhmm: "18:00",
    estimated_mins: 10,
    tags: ["career"],
    is_blocking_task: false,
  });

  // Inbox tasks (no project)
  await taskService.createTask({
    title: "Order replacement USB-C cable",
    status: "TODO",
    priority: "P3",
    due_date: today,
    tags: ["errands"],
  });
  await taskService.createTask({
    title: "Weekly desk & workspace reset",
    status: "TODO",
    priority: "P3",
    due_date: addDays(today, 3),
    recurrence_rule: "WEEKLY",
    estimated_mins: 20,
  });

  return {
    seeded: true,
    projectsCreated: 4,
    tasksCreated: 16,
  };
}

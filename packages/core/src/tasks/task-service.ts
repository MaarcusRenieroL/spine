import type { TaskPayload, TaskPriority, TaskRecurrence, TaskStatus } from "@spine/types";
import { AutomationEngine } from "../automations/index.js";
import { addDays, getDayOfWeek, parseDateString, toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { parseTaskQuickAdd } from "./nlp-parser.js";
import { ProjectService, getProjectPayload } from "./project-service.js";

export interface CreateTaskInput {
  project_id?: string | null;
  parent_task_id?: string | null;
  title: string;
  description_md?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  due_date?: string | null;
  due_time_hhmm?: string | null;
  scheduled_date?: string | null;
  estimated_mins?: number | null;
  tags?: string[];
  recurrence_rule?: TaskRecurrence;
  is_blocking_task?: boolean;
  blocked_by_task_ids?: string[];
  sort_order?: number;
}

export interface UpdateTaskInput extends Partial<CreateTaskInput> {
  completed_at_ms?: number | null;
}

export interface TaskViewItem {
  record: LocalEntityRecord;
  payload: TaskPayload;
  subtasksCount: number;
  subtasksDoneCount: number;
  isBlocked: boolean;
  projectTitle: string | null;
}

export interface TaskSmartViews {
  overdue: TaskViewItem[];
  today: TaskViewItem[];
  upcoming: TaskViewItem[];
  inbox: TaskViewItem[];
  allOpen: TaskViewItem[];
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  P1: 1,
  P2: 2,
  P3: 3,
  P4: 4,
};

export function getTaskPayload(record: LocalEntityRecord): TaskPayload {
  return record.payload as unknown as TaskPayload;
}

function nextRecurringDate(currentDue: string | null, rule: TaskRecurrence): string {
  const base = currentDue ?? toDateString();
  switch (rule) {
    case "DAILY":
      return addDays(base, 1);
    case "WEEKDAYS": {
      let next = addDays(base, 1);
      while (getDayOfWeek(next) === 0 || getDayOfWeek(next) === 6) {
        next = addDays(next, 1);
      }
      return next;
    }
    case "WEEKLY":
      return addDays(base, 7);
    case "MONTHLY": {
      const d = parseDateString(base);
      d.setMonth(d.getMonth() + 1);
      return toDateString(d);
    }
    default:
      return base;
  }
}

export class TaskService {
  constructor(private db: LocalDatabase) {}

  async createTask(
    input: CreateTaskInput,
    options: { id?: string; nowMs?: number } = {},
  ): Promise<LocalEntityRecord> {
    const payload: TaskPayload = {
      project_id: input.project_id ?? null,
      parent_task_id: input.parent_task_id ?? null,
      title: input.title.trim(),
      description_md: input.description_md ?? null,
      status: input.status ?? "TODO",
      priority: input.priority ?? "P3",
      due_date: input.due_date ?? null,
      due_time_hhmm: input.due_time_hhmm ?? null,
      scheduled_date: input.scheduled_date ?? null,
      estimated_mins: input.estimated_mins ?? null,
      tags: input.tags ?? [],
      recurrence_rule: input.recurrence_rule ?? "NONE",
      is_blocking_task: input.is_blocking_task ?? false,
      blocked_by_task_ids: input.blocked_by_task_ids ?? [],
      completed_at_ms: input.status === "DONE" ? (options.nowMs ?? Date.now()) : null,
      sort_order: input.sort_order ?? 0,
    };
    return this.db.upsertEntity("task", payload, options);
  }

  async updateTask(taskId: string, input: UpdateTaskInput): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("task", taskId);
    if (!existing) return null;
    const prev = getTaskPayload(existing);
    const merged: TaskPayload = {
      ...prev,
      ...input,
      title: input.title !== undefined ? input.title.trim() : prev.title,
    };
    return this.db.upsertEntity("task", merged, { id: taskId });
  }

  async deleteTask(taskId: string): Promise<boolean> {
    return this.db.deleteEntity("task", taskId);
  }

  async getTask(taskId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("task", taskId);
  }

  async listTasks(
    options: {
      projectId?: string;
      parentTaskId?: string | null;
      status?: TaskStatus;
      includeSubtasks?: boolean;
    } = {},
  ): Promise<LocalEntityRecord[]> {
    const all = await this.db.listEntities("task");
    return all
      .filter((row) => {
        const p = getTaskPayload(row);
        if (options.projectId && p.project_id !== options.projectId) return false;
        if (options.parentTaskId !== undefined && p.parent_task_id !== options.parentTaskId) {
          return false;
        }
        if (options.includeSubtasks === false && p.parent_task_id !== null) return false;
        if (options.status && p.status !== options.status) return false;
        return true;
      })
      .sort((a, b) => {
        const pa = getTaskPayload(a);
        const pb = getTaskPayload(b);
        if (PRIORITY_RANK[pa.priority] !== PRIORITY_RANK[pb.priority]) {
          return PRIORITY_RANK[pa.priority] - PRIORITY_RANK[pb.priority];
        }
        if (pa.sort_order !== pb.sort_order) return pa.sort_order - pb.sort_order;
        return a.created_at_ms - b.created_at_ms;
      });
  }

  async completeTask(
    taskId: string,
    nowMs: number = Date.now(),
  ): Promise<{ completed: LocalEntityRecord; nextOccurrence: LocalEntityRecord | null }> {
    const existing = await this.getTask(taskId);
    if (!existing) throw new Error("Task not found");
    const prev = getTaskPayload(existing);

    const completed = await this.db.upsertEntity(
      "task",
      { ...prev, status: "DONE", completed_at_ms: nowMs },
      { id: taskId, nowMs },
    );

    const automationEngine = new AutomationEngine(this.db);
    await automationEngine.dispatchEvent(
      "task.completed",
      { task_id: taskId, title: prev.title, project_id: prev.project_id },
      { nowMs },
    );

    let nextOccurrence: LocalEntityRecord | null = null;
    if (prev.recurrence_rule !== "NONE" && prev.parent_task_id === null) {
      const nextDue = nextRecurringDate(prev.due_date, prev.recurrence_rule);
      nextOccurrence = await this.createTask(
        {
          project_id: prev.project_id,
          title: prev.title,
          description_md: prev.description_md,
          priority: prev.priority,
          due_date: nextDue,
          due_time_hhmm: prev.due_time_hhmm,
          estimated_mins: prev.estimated_mins,
          tags: prev.tags,
          recurrence_rule: prev.recurrence_rule,
          is_blocking_task: prev.is_blocking_task,
        },
        { nowMs },
      );
    }

    return { completed, nextOccurrence };
  }

  async reopenTask(taskId: string): Promise<LocalEntityRecord | null> {
    return this.updateTask(taskId, { status: "TODO", completed_at_ms: null });
  }

  async setTaskStatus(
    taskId: string,
    status: TaskStatus,
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord | null> {
    if (status === "DONE") {
      const { completed } = await this.completeTask(taskId, nowMs);
      return completed;
    }
    return this.updateTask(taskId, { status, completed_at_ms: null });
  }

  async rolloverOverdueTasks(toDateStr: string = toDateString()): Promise<number> {
    const open = await this.listTasks({ includeSubtasks: false });
    let count = 0;
    for (const row of open) {
      const p = getTaskPayload(row);
      if (p.status === "DONE" || p.status === "CANCELLED") continue;
      if (p.due_date && p.due_date < toDateStr) {
        await this.updateTask(row.id, { due_date: toDateStr });
        count += 1;
      }
    }
    return count;
  }

  async createFromQuickAdd(
    rawText: string,
    todayDateStr: string = toDateString(),
  ): Promise<LocalEntityRecord> {
    const parsed = parseTaskQuickAdd(rawText, todayDateStr);
    let project_id: string | null = null;
    if (parsed.projectName) {
      const projectService = new ProjectService(this.db);
      const projects = await projectService.listProjects({ includeArchived: false });
      const match = projects.find((p) =>
        getProjectPayload(p).title.toLowerCase().includes(parsed.projectName!.toLowerCase()),
      );
      if (match) project_id = match.id;
    }

    return this.createTask({
      project_id,
      title: parsed.title,
      priority: parsed.priority,
      due_date: parsed.due_date,
      due_time_hhmm: parsed.due_time_hhmm,
      estimated_mins: parsed.estimated_mins,
      tags: parsed.tags,
      recurrence_rule: parsed.recurrence_rule,
      is_blocking_task: parsed.is_blocking_task,
    });
  }

  async getSmartViews(todayDateStr: string = toDateString()): Promise<TaskSmartViews> {
    const projectService = new ProjectService(this.db);
    const [allTasks, projects] = await Promise.all([
      this.listTasks({ includeSubtasks: true }),
      projectService.listProjects({ includeArchived: true }),
    ]);

    const projectMap = new Map(projects.map((p) => [p.id, getProjectPayload(p).title]));
    const taskById = new Map(allTasks.map((t) => [t.id, getTaskPayload(t)]));

    const subtasksByParent = new Map<string, TaskPayload[]>();
    for (const t of allTasks) {
      const tp = getTaskPayload(t);
      if (tp.parent_task_id) {
        const list = subtasksByParent.get(tp.parent_task_id);
        if (list) list.push(tp);
        else subtasksByParent.set(tp.parent_task_id, [tp]);
      }
    }

    const topLevelOpen: TaskViewItem[] = allTasks
      .filter((row) => {
        const tp = getTaskPayload(row);
        if (tp.parent_task_id !== null) return false;
        return tp.status !== "DONE" && tp.status !== "CANCELLED";
      })
      .map((record) => {
        const payload = getTaskPayload(record);
        const subs = subtasksByParent.get(record.id) ?? [];
        const subtasksDoneCount = subs.filter((s) => s.status === "DONE").length;
        const isBlocked = payload.blocked_by_task_ids.some((depId) => {
          const dep = taskById.get(depId);
          return dep && dep.status !== "DONE" && dep.status !== "CANCELLED";
        });
        const projectTitle = payload.project_id
          ? (projectMap.get(payload.project_id) ?? null)
          : null;
        return {
          record,
          payload,
          subtasksCount: subs.length,
          subtasksDoneCount,
          isBlocked,
          projectTitle,
        };
      });

    const overdue = topLevelOpen.filter(
      (i) => i.payload.due_date !== null && i.payload.due_date < todayDateStr,
    );
    const today = topLevelOpen.filter((i) => i.payload.due_date === todayDateStr);
    const upcoming = topLevelOpen
      .filter((i) => i.payload.due_date !== null && i.payload.due_date > todayDateStr)
      .sort((a, b) => (a.payload.due_date ?? "").localeCompare(b.payload.due_date ?? ""));
    const inbox = topLevelOpen.filter((i) => i.payload.project_id === null);

    return {
      overdue,
      today,
      upcoming,
      inbox,
      allOpen: topLevelOpen,
    };
  }
}

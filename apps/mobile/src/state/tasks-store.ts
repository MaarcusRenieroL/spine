import {
  type CreateProjectInput,
  type CreateTaskInput,
  type LocalEntityRecord,
  ProjectService,
  type ProjectWithStats,
  TaskService,
  type TaskSmartViews,
  type TaskViewItem,
  type UpdateProjectInput,
  type UpdateTaskInput,
  evaluateTasksAlerts,
  getTaskPayload,
  toDateString,
} from "@spine/core";
import type { TaskStatus } from "@spine/types";
import { create } from "zustand";
import { recordDiagnosticError } from "../lib/diagnostics";
import { getLocalDb } from "../lib/local-db";
import { createScopeGuard, triggerBackgroundSync } from "../lib/store-scope";
import { useAlertStore } from "./alert-store";
import { registerPostSyncHook } from "./sync-store";

interface TasksAccountState {
  scopeId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  views: TaskSmartViews;
  allTasks: LocalEntityRecord[];
  projects: ProjectWithStats[];
  templates: LocalEntityRecord[];
}

export interface TasksState extends TasksAccountState {
  loadTasks: () => Promise<void>;
  quickAddTask: (rawText: string) => Promise<LocalEntityRecord | null>;
  createTask: (input: CreateTaskInput) => Promise<LocalEntityRecord | null>;
  updateTask: (taskId: string, input: UpdateTaskInput) => Promise<void>;
  toggleTask: (taskId: string) => Promise<void>;
  setTaskStatus: (taskId: string, status: TaskStatus) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  rolloverOverdue: () => Promise<number>;
  createProject: (input: CreateProjectInput) => Promise<LocalEntityRecord | null>;
  updateProject: (projectId: string, input: UpdateProjectInput) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  instantiateTemplate: (templateId: string, newTitle: string) => Promise<LocalEntityRecord | null>;
  clearError: () => void;
  resetTasksState: () => void;
}

const EMPTY_VIEWS: TaskSmartViews = {
  overdue: [],
  today: [],
  upcoming: [],
  inbox: [],
  allOpen: [],
};

function emptyTasksState(scopeId: string | null): TasksAccountState {
  return {
    scopeId,
    loading: false,
    saving: false,
    error: null,
    views: EMPTY_VIEWS,
    allTasks: [],
    projects: [],
    templates: [],
  };
}

const guard = createScopeGuard<TasksAccountState>(emptyTasksState);

async function computeTasksSnapshot(scopeId: string) {
  const db = await getLocalDb(scopeId);
  const taskService = new TaskService(db);
  const projectService = new ProjectService(db);
  const today = toDateString();

  const [views, allTasks, projects, templates] = await Promise.all([
    taskService.getSmartViews(today),
    taskService.listTasks({ includeSubtasks: true }),
    projectService.listProjectsWithStats(today),
    projectService.listProjects({ templatesOnly: true }),
  ]);

  return { views, allTasks, projects, templates };
}

function applyOptimisticTaskStatus(
  list: LocalEntityRecord[],
  taskId: string,
  nextStatus: TaskStatus,
): LocalEntityRecord[] {
  return list.map((item) =>
    item.id === taskId ? { ...item, payload: { ...item.payload, status: nextStatus } } : item,
  );
}

function applyOptimisticTaskViewStatus(
  list: TaskViewItem[],
  taskId: string,
  nextStatus: TaskStatus,
): TaskViewItem[] {
  return list.map((item) =>
    item.record.id === taskId
      ? {
          ...item,
          record: { ...item.record, payload: { ...item.record.payload, status: nextStatus } },
          payload: { ...item.payload, status: nextStatus },
        }
      : item,
  );
}

export const useTasksStore = create<TasksState>((set, get) => {
  async function runMutation<T>(
    fallbackMsg: string,
    defaultReturn: T,
    fn: (db: Awaited<ReturnType<typeof getLocalDb>>) => Promise<T>,
  ): Promise<T> {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb(op.scopeId);
      const result = await fn(db);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      const snapshot = await computeTasksSnapshot(op.scopeId);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      set({ ...snapshot, saving: false });
      triggerBackgroundSync(op.scopeId);
      return result;
    } catch (err) {
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      set({
        saving: false,
        error: err instanceof Error ? err.message : fallbackMsg,
      });
      return defaultReturn;
    }
  }

  return {
    ...emptyTasksState(null),

    clearError: () => set({ error: null }),

    resetTasksState: () => {
      guard.bumpEpoch();
      set(emptyTasksState(null));
    },

    loadTasks: async () => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ loading: true, error: null });
      try {
        const db = await getLocalDb(op.scopeId);
        const snapshot = await computeTasksSnapshot(op.scopeId);
        await evaluateTasksAlerts(db);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        await useAlertStore.getState().loadAlerts();
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({ ...snapshot, loading: false });
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load tasks",
        });
      }
    },

    quickAddTask: (rawText) =>
      runMutation<LocalEntityRecord | null>("Failed to quick-add task", null, (db) =>
        new TaskService(db).createFromQuickAdd(rawText, toDateString()),
      ),

    createTask: (input) =>
      runMutation<LocalEntityRecord | null>("Failed to create task", null, (db) =>
        new TaskService(db).createTask(input),
      ),

    updateTask: (taskId, input) =>
      runMutation<void>("Failed to update task", undefined, async (db) => {
        await new TaskService(db).updateTask(taskId, input);
      }),

    toggleTask: async (taskId) => {
      const prev = get();
      const target = prev.allTasks.find((t) => t.id === taskId);
      const nextStatus: TaskStatus =
        target && getTaskPayload(target).status === "DONE" ? "TODO" : "DONE";
      if (target) {
        set({
          allTasks: applyOptimisticTaskStatus(prev.allTasks, taskId, nextStatus),
          views: {
            ...prev.views,
            today: applyOptimisticTaskViewStatus(prev.views.today, taskId, nextStatus),
            overdue: applyOptimisticTaskViewStatus(prev.views.overdue, taskId, nextStatus),
            upcoming: applyOptimisticTaskViewStatus(prev.views.upcoming, taskId, nextStatus),
            inbox: applyOptimisticTaskViewStatus(prev.views.inbox, taskId, nextStatus),
            allOpen: applyOptimisticTaskViewStatus(prev.views.allOpen, taskId, nextStatus),
          },
        });
      }

      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(op.scopeId);
        const service = new TaskService(db);
        const existing = await service.getTask(taskId);
        let completedNow = false;
        if (existing && getTaskPayload(existing).status === "DONE") {
          await service.reopenTask(taskId);
        } else {
          await service.completeTask(taskId);
          completedNow = true;
        }
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        const snapshot = await computeTasksSnapshot(op.scopeId);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({ ...snapshot, saving: false });
        triggerBackgroundSync(op.scopeId);
        if (completedNow && existing) {
          const tp = getTaskPayload(existing);
          void Promise.all([import("./xp-store"), import("@spine/core")])
            .then(([{ useXpStore }, { XP_REWARDS }]) => {
              const baseXp =
                tp.priority === "P1"
                  ? XP_REWARDS.TASK_P1
                  : tp.priority === "P2"
                    ? XP_REWARDS.TASK_P2
                    : tp.priority === "P3"
                      ? XP_REWARDS.TASK_P3
                      : XP_REWARDS.TASK_P4;
              return useXpStore.getState().awardXp({
                sourceType: "TASK",
                sourceId: taskId,
                baseXp,
                label: tp.title,
              });
            })
            .catch((err) => recordDiagnosticError("tasks.awardXp", err));
        }
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          allTasks: prev.allTasks,
          views: prev.views,
          saving: false,
          error: err instanceof Error ? err.message : "Failed to toggle task",
        });
      }
    },

    setTaskStatus: (taskId, status) =>
      runMutation<void>("Failed to update status", undefined, async (db) => {
        await new TaskService(db).setTaskStatus(taskId, status);
      }),

    deleteTask: (taskId) =>
      runMutation<void>("Failed to delete task", undefined, async (db) => {
        await new TaskService(db).deleteTask(taskId);
      }),

    rolloverOverdue: () =>
      runMutation<number>("Failed to rollover overdue tasks", 0, (db) =>
        new TaskService(db).rolloverOverdueTasks(toDateString()),
      ),

    createProject: (input) =>
      runMutation<LocalEntityRecord | null>("Failed to create project", null, (db) =>
        new ProjectService(db).createProject(input),
      ),

    updateProject: (projectId, input) =>
      runMutation<void>("Failed to update project", undefined, async (db) => {
        await new ProjectService(db).updateProject(projectId, input);
      }),

    deleteProject: (projectId) =>
      runMutation<void>("Failed to delete project", undefined, async (db) => {
        await new ProjectService(db).deleteProject(projectId);
      }),

    instantiateTemplate: (templateId, newTitle) =>
      runMutation<LocalEntityRecord | null>("Failed to instantiate template", null, (db) =>
        new ProjectService(db).instantiateTemplate(templateId, newTitle),
      ),
  };
});

registerPostSyncHook(() => useTasksStore.getState().loadTasks());

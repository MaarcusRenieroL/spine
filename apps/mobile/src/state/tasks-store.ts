import {
  type CreateProjectInput,
  type CreateTaskInput,
  type LocalEntityRecord,
  ProjectService,
  type ProjectWithStats,
  TaskService,
  type TaskSmartViews,
  type UpdateProjectInput,
  type UpdateTaskInput,
  evaluateTasksAlerts,
  getTaskPayload,
  seedMockTasksData,
  toDateString,
} from "@spine/core";
import type { TaskStatus } from "@spine/types";
import { create } from "zustand";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { useAlertStore } from "./alert-store";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

export interface TasksState {
  loading: boolean;
  saving: boolean;
  error: string | null;
  views: TaskSmartViews;
  allTasks: LocalEntityRecord[];
  projects: ProjectWithStats[];
  templates: LocalEntityRecord[];
  lastScopeId: string | null;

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
}

const EMPTY_VIEWS: TaskSmartViews = {
  overdue: [],
  today: [],
  upcoming: [],
  inbox: [],
  allOpen: [],
};

async function computeTasksSnapshot() {
  const db = await getLocalDb();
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

export const useTasksStore = create<TasksState>((set, get) => ({
  loading: false,
  saving: false,
  error: null,
  views: EMPTY_VIEWS,
  allTasks: [],
  projects: [],
  templates: [],
  lastScopeId: null,

  loadTasks: async () => {
    set({ loading: true, error: null });
    try {
      const db = await getLocalDb();
      const scopeId = getLocalDbScopeId();
      const taskService = new TaskService(db);
      const projectService = new ProjectService(db);
      const [existingTasks, existingProjects] = await Promise.all([
        taskService.listTasks({ includeSubtasks: true }),
        projectService.listProjects({ includeArchived: true }),
      ]);
      if (
        existingTasks.length === 0 &&
        existingProjects.length === 0 &&
        get().lastScopeId !== scopeId
      ) {
        await seedMockTasksData(db, { todayDate: toDateString() });
      }
      const snapshot = await computeTasksSnapshot();
      await evaluateTasksAlerts(db);
      await useAlertStore.getState().loadAlerts();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, loading: false, lastScopeId: scopeId });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to load tasks",
      });
    }
  },

  quickAddTask: async (rawText) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new TaskService(db);
      const created = await service.createFromQuickAdd(rawText, toDateString());
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to quick-add task",
      });
      return null;
    }
  },

  createTask: async (input) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new TaskService(db);
      const created = await service.createTask(input);
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to create task",
      });
      return null;
    }
  },

  updateTask: async (taskId, input) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new TaskService(db);
      await service.updateTask(taskId, input);
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update task",
      });
    }
  },

  toggleTask: async (taskId) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new TaskService(db);
      const existing = await service.getTask(taskId);
      if (existing && getTaskPayload(existing).status === "DONE") {
        await service.reopenTask(taskId);
      } else {
        await service.completeTask(taskId);
      }
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to toggle task",
      });
    }
  },

  setTaskStatus: async (taskId, status) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new TaskService(db);
      await service.setTaskStatus(taskId, status);
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update status",
      });
    }
  },

  deleteTask: async (taskId) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new TaskService(db);
      await service.deleteTask(taskId);
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete task",
      });
    }
  },

  rolloverOverdue: async () => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new TaskService(db);
      const count = await service.rolloverOverdueTasks(toDateString());
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
      return count;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to rollover overdue tasks",
      });
      return 0;
    }
  },

  createProject: async (input) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new ProjectService(db);
      const created = await service.createProject(input);
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to create project",
      });
      return null;
    }
  },

  updateProject: async (projectId, input) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new ProjectService(db);
      await service.updateProject(projectId, input);
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update project",
      });
    }
  },

  deleteProject: async (projectId) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new ProjectService(db);
      await service.deleteProject(projectId);
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete project",
      });
    }
  },

  instantiateTemplate: async (templateId, newTitle) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new ProjectService(db);
      const created = await service.instantiateTemplate(templateId, newTitle);
      const snapshot = await computeTasksSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to instantiate template",
      });
      return null;
    }
  },
}));

registerPostSyncHook(() => useTasksStore.getState().loadTasks());

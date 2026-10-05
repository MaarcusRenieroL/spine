import type { ProjectPayload, ProjectStatus } from "@spine/types";
import { toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { TaskService, getTaskPayload } from "./task-service.js";

export interface CreateProjectInput {
  title: string;
  description?: string | null;
  status?: ProjectStatus;
  target_deadline?: string | null;
  icon?: string | null;
  is_template?: boolean;
  sort_order?: number;
}

export interface UpdateProjectInput extends Partial<CreateProjectInput> {}

export interface ProjectWithStats {
  record: LocalEntityRecord;
  payload: ProjectPayload;
  totalTasks: number;
  doneTasks: number;
  progressPct: number;
  overdueCount: number;
}

export function getProjectPayload(record: LocalEntityRecord): ProjectPayload {
  return record.payload as unknown as ProjectPayload;
}

export class ProjectService {
  constructor(private db: LocalDatabase) {}

  async createProject(
    input: CreateProjectInput,
    options: { id?: string; nowMs?: number } = {},
  ): Promise<LocalEntityRecord> {
    const payload: ProjectPayload = {
      title: input.title.trim(),
      description: input.description?.trim() || null,
      status: input.status ?? "ACTIVE",
      target_deadline: input.target_deadline ?? null,
      icon: input.icon ?? null,
      is_template: input.is_template ?? false,
      sort_order: input.sort_order ?? 0,
    };
    return this.db.upsertEntity("project", payload, options);
  }

  async updateProject(
    projectId: string,
    input: UpdateProjectInput,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("project", projectId);
    if (!existing) return null;
    const prev = getProjectPayload(existing);
    const merged: ProjectPayload = {
      ...prev,
      ...input,
      title: input.title !== undefined ? input.title.trim() : prev.title,
    };
    return this.db.upsertEntity("project", merged, { id: projectId });
  }

  async deleteProject(projectId: string): Promise<boolean> {
    return this.db.deleteEntity("project", projectId);
  }

  async getProject(projectId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("project", projectId);
  }

  async listProjects(
    options: { includeArchived?: boolean; templatesOnly?: boolean } = {},
  ): Promise<LocalEntityRecord[]> {
    const all = await this.db.listEntities("project");
    return all
      .filter((row) => {
        const p = getProjectPayload(row);
        if (options.templatesOnly) return p.is_template;
        if (p.is_template) return false;
        if (!options.includeArchived && p.status === "ARCHIVED") return false;
        return true;
      })
      .sort((a, b) => {
        const pa = getProjectPayload(a);
        const pb = getProjectPayload(b);
        if (pa.sort_order !== pb.sort_order) return pa.sort_order - pb.sort_order;
        return a.created_at_ms - b.created_at_ms;
      });
  }

  async listProjectsWithStats(
    todayDateStr: string = toDateString(),
    options: { includeArchived?: boolean } = {},
  ): Promise<ProjectWithStats[]> {
    const taskService = new TaskService(this.db);
    const [projects, allTasks] = await Promise.all([
      this.listProjects(options),
      taskService.listTasks({ includeSubtasks: false }),
    ]);

    return projects.map((record) => {
      const payload = getProjectPayload(record);
      const tasks = allTasks.filter((t) => getTaskPayload(t).project_id === record.id);
      const nonCancelled = tasks.filter((t) => getTaskPayload(t).status !== "CANCELLED");
      const doneTasks = nonCancelled.filter((t) => getTaskPayload(t).status === "DONE").length;
      const totalTasks = nonCancelled.length;
      const progressPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
      const overdueCount = nonCancelled.filter((t) => {
        const tp = getTaskPayload(t);
        return tp.status !== "DONE" && tp.due_date !== null && tp.due_date < todayDateStr;
      }).length;

      return { record, payload, totalTasks, doneTasks, progressPct, overdueCount };
    });
  }

  async instantiateTemplate(
    templateProjectId: string,
    newTitle: string,
  ): Promise<LocalEntityRecord> {
    const tpl = await this.getProject(templateProjectId);
    if (!tpl) throw new Error("Template project not found");
    const tplPayload = getProjectPayload(tpl);

    const createdProject = await this.createProject({
      title: newTitle.trim() || tplPayload.title,
      description: tplPayload.description,
      status: "ACTIVE",
      icon: tplPayload.icon,
      is_template: false,
    });

    const taskService = new TaskService(this.db);
    const tplTasks = await taskService.listTasks({
      projectId: templateProjectId,
      includeSubtasks: false,
    });

    for (const t of tplTasks) {
      const tp = getTaskPayload(t);
      await taskService.createTask({
        project_id: createdProject.id,
        title: tp.title,
        description_md: tp.description_md,
        priority: tp.priority,
        estimated_mins: tp.estimated_mins,
        tags: tp.tags,
        recurrence_rule: tp.recurrence_rule,
        is_blocking_task: tp.is_blocking_task,
        sort_order: tp.sort_order,
      });
    }

    return createdProject;
  }
}

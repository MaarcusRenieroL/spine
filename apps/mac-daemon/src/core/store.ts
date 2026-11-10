/**
 * In-memory daemon state.
 *
 * Deliberately not persisted: the daemon is a live view of the host. Restarting
 * it loses queued tasks, which is the correct trade for a tool whose state is
 * re-derivable from the filesystem and the agent CLIs.
 */

import { randomUUID } from "node:crypto";
import type {
  AgentId,
  AgentStatus,
  Approval,
  ApprovalCategory,
  ChatMessage,
  MacTaskStatus,
  Task,
  TaskRoute,
} from "@spine/types";

export interface StoredMessage extends ChatMessage {
  id: string;
}

export interface SessionRecord {
  id: string;
  projectId: string | null;
  conversationId: string | null;
  messages: StoredMessage[];
  taskIds: string[];
  createdAt: string;
  updatedAt: string;
}

const nowIso = () => new Date().toISOString();

export class DaemonStore {
  private tasks = new Map<string, Task>();
  private approvals = new Map<string, Approval>();
  private sessions = new Map<string, SessionRecord>();
  private pushTokens = new Map<string, { platform: string; registeredAt: string }>();

  // --- tasks -------------------------------------------------------------

  createTask(input: {
    prompt: string;
    projectId: string | null;
    route: TaskRoute;
    assignedAgents: AgentId[];
  }): Task {
    const ts = nowIso();
    const task: Task = {
      id: randomUUID(),
      projectId: input.projectId,
      prompt: input.prompt,
      route: input.route,
      assignedAgents: input.assignedAgents,
      status: "queued",
      output: "",
      summary: "",
      gitDiff: "",
      createdAt: ts,
      updatedAt: ts,
    };
    this.tasks.set(task.id, task);
    return task;
  }

  updateTask(id: string, patch: Partial<Omit<Task, "id" | "createdAt">>): Task | null {
    const existing = this.tasks.get(id);
    if (!existing) return null;
    const next: Task = { ...existing, ...patch, updatedAt: nowIso() };
    this.tasks.set(id, next);
    return next;
  }

  getTask(id: string): Task | null {
    return this.tasks.get(id) ?? null;
  }

  listTasks(): Task[] {
    return [...this.tasks.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Tasks that are neither finished nor cancelled — what /monitor reports. */
  countActiveTasks(): number {
    const live: MacTaskStatus[] = ["queued", "running", "awaiting_approval"];
    return [...this.tasks.values()].filter((t) => live.includes(t.status)).length;
  }

  tasksForProject(projectId: string): Task[] {
    return this.listTasks().filter((t) => t.projectId === projectId);
  }

  // --- approvals ---------------------------------------------------------

  createApproval(input: {
    taskId: string | null;
    category: ApprovalCategory;
    summary: string;
    detail: string;
  }): Approval {
    const approval: Approval = {
      id: randomUUID(),
      taskId: input.taskId,
      category: input.category,
      summary: input.summary,
      detail: input.detail,
      status: "pending",
      createdAt: nowIso(),
    };
    this.approvals.set(approval.id, approval);
    return approval;
  }

  findApproval(id: string): Approval | null {
    return this.approvals.get(id) ?? null;
  }

  setApprovalStatus(id: string, status: "approved" | "denied"): Approval | null {
    const existing = this.approvals.get(id);
    if (!existing) return null;
    const next: Approval = { ...existing, status };
    this.approvals.set(id, next);
    return next;
  }

  listApprovals(): Approval[] {
    return [...this.approvals.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  pendingApprovals(): Approval[] {
    return [...this.approvals.values()].filter((a) => a.status === "pending");
  }

  // --- sessions / chat ---------------------------------------------------

  createSession(input: {
    projectId: string | null;
    conversationId?: string | null;
  }): SessionRecord {
    const ts = nowIso();
    const session: SessionRecord = {
      id: randomUUID(),
      projectId: input.projectId,
      conversationId: input.conversationId ?? null,
      messages: [],
      taskIds: [],
      createdAt: ts,
      updatedAt: ts,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  getSession(id: string): SessionRecord | null {
    return this.sessions.get(id) ?? null;
  }

  /** History is keyed by project so the client's `/sessions/:projectId/history` works. */
  sessionForProject(projectId: string): SessionRecord | null {
    for (const s of this.sessions.values()) {
      if (s.projectId === projectId) return s;
    }
    return null;
  }

  appendMessage(sessionId: string, msg: Omit<StoredMessage, "id">): StoredMessage | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    const stored: StoredMessage = { ...msg, id: randomUUID() };
    session.messages.push(stored);
    session.updatedAt = nowIso();
    return stored;
  }

  attachTaskToSession(sessionId: string, taskId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.taskIds.push(taskId);
    session.updatedAt = nowIso();
  }

  // --- push --------------------------------------------------------------

  registerPush(token: string, platform: string): void {
    this.pushTokens.set(token, { platform, registeredAt: nowIso() });
  }

  pushTokenCount(): number {
    return this.pushTokens.size;
  }

  // --- test helpers ------------------------------------------------------

  reset(): void {
    this.tasks.clear();
    this.approvals.clear();
    this.sessions.clear();
    this.pushTokens.clear();
  }

  seedTask(task: Task): void {
    this.tasks.set(task.id, task);
  }

  seedApproval(approval: Approval): void {
    this.approvals.set(approval.id, approval);
  }
}

/** Statuses that still count as "the agent is working". */
export const LIVE_TASK_STATUSES: readonly MacTaskStatus[] = [
  "queued",
  "running",
  "awaiting_approval",
];

/** Convenience for building agent availability rows. */
export function agentStatus(
  id: AgentId,
  patch: Partial<Omit<AgentStatus, "id">> = {},
): AgentStatus {
  return {
    id,
    available: false,
    rateLimited: false,
    rateLimitedUntil: null,
    lastError: null,
    activeModel: null,
    ...patch,
  };
}

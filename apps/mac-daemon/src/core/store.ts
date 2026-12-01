/**
 * Daemon state with optional `node:sqlite` persistence.
 *
 * When `dbPath` is omitted or empty, all state lives in memory (ideal for
 * isolated unit tests). When `dbPath` is provided (or `MAC_DAEMON_DB_PATH` is
 * set), tasks, approvals, sessions, chat messages, and push tokens are written
 * through to SQLite (WAL mode) and rehydrated on startup.
 */

import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import type { DatabaseSync as NodeDatabaseSync } from "node:sqlite";
import type {
  AgentId,
  AgentStatus,
  Approval,
  ApprovalCategory,
  ChatMessage,
  MacTaskStatus,
  SessionSummary,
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
  title?: string;
  messages: StoredMessage[];
  taskIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DaemonStoreOptions {
  dbPath?: string;
}

const nowIso = () => new Date().toISOString();

function deriveSessionTitle(session: SessionRecord): string {
  if (session.title?.trim()) return session.title.trim();
  const firstUser = session.messages.find((m) => m.role === "user" && m.content.trim().length > 0);
  if (firstUser) {
    const clean = firstUser.content.trim().replace(/\s+/g, " ");
    return clean.length > 80 ? `${clean.slice(0, 77)}...` : clean;
  }
  if (session.projectId) return session.projectId;
  return "Session";
}

export class DaemonStore {
  private tasks = new Map<string, Task>();
  private approvals = new Map<string, Approval>();
  private sessions = new Map<string, SessionRecord>();
  private pushTokens = new Map<string, { platform: string; registeredAt: string }>();
  private db: NodeDatabaseSync | null = null;

  constructor(options?: DaemonStoreOptions) {
    const dbPath = options?.dbPath?.trim();
    if (!dbPath) return;

    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    const require = createRequire(import.meta.url);
    const { DatabaseSync } = require("node:sqlite") as {
      DatabaseSync: new (path: string) => NodeDatabaseSync;
    };
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ":memory:") {
      this.db.exec("PRAGMA journal_mode = WAL;");
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS mac_tasks (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mac_approvals (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mac_sessions (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        conversation_id TEXT,
        title TEXT NOT NULL,
        task_ids TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mac_messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        agent_id TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_mac_messages_session ON mac_messages(session_id, created_at);
      CREATE TABLE IF NOT EXISTS mac_push_tokens (
        token TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        registered_at TEXT NOT NULL
      );
    `);
    this.hydrateFromDb();
  }

  private hydrateFromDb(): void {
    if (!this.db) return;

    const taskRows = this.db.prepare("SELECT payload FROM mac_tasks").all() as Array<{
      payload: string;
    }>;
    for (const row of taskRows) {
      const task = JSON.parse(row.payload) as Task;
      this.tasks.set(task.id, task);
    }

    const approvalRows = this.db.prepare("SELECT payload FROM mac_approvals").all() as Array<{
      payload: string;
    }>;
    for (const row of approvalRows) {
      const approval = JSON.parse(row.payload) as Approval;
      this.approvals.set(approval.id, approval);
    }

    const sessionRows = this.db
      .prepare(
        "SELECT id, project_id, conversation_id, title, task_ids, created_at, updated_at FROM mac_sessions",
      )
      .all() as Array<{
      id: string;
      project_id: string | null;
      conversation_id: string | null;
      title: string;
      task_ids: string;
      created_at: string;
      updated_at: string;
    }>;

    const msgStmt = this.db.prepare(
      "SELECT id, role, content, agent_id, created_at FROM mac_messages WHERE session_id = ? ORDER BY rowid ASC",
    );

    for (const row of sessionRows) {
      const msgRows = msgStmt.all(row.id) as Array<{
        id: string;
        role: "user" | "assistant" | "system";
        content: string;
        agent_id: AgentId | null;
        created_at: string;
      }>;
      this.sessions.set(row.id, {
        id: row.id,
        projectId: row.project_id,
        conversationId: row.conversation_id,
        title: row.title || undefined,
        messages: msgRows.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          agentId: m.agent_id,
          createdAt: m.created_at,
        })),
        taskIds: JSON.parse(row.task_ids) as string[],
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });
    }

    const tokenRows = this.db
      .prepare("SELECT token, platform, registered_at FROM mac_push_tokens")
      .all() as Array<{
      token: string;
      platform: string;
      registered_at: string;
    }>;
    for (const row of tokenRows) {
      this.pushTokens.set(row.token, { platform: row.platform, registeredAt: row.registered_at });
    }
  }

  private persistTask(task: Task): void {
    this.db
      ?.prepare("INSERT OR REPLACE INTO mac_tasks (id, payload, created_at) VALUES (?, ?, ?)")
      .run(task.id, JSON.stringify(task), task.createdAt);
  }

  private persistApproval(approval: Approval): void {
    this.db
      ?.prepare("INSERT OR REPLACE INTO mac_approvals (id, payload, created_at) VALUES (?, ?, ?)")
      .run(approval.id, JSON.stringify(approval), approval.createdAt);
  }

  private persistSession(session: SessionRecord): void {
    this.db
      ?.prepare(
        `INSERT OR REPLACE INTO mac_sessions
         (id, project_id, conversation_id, title, task_ids, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        session.id,
        session.projectId,
        session.conversationId,
        session.title ?? "",
        JSON.stringify(session.taskIds),
        session.createdAt,
        session.updatedAt,
      );
  }

  private persistMessage(sessionId: string, msg: StoredMessage): void {
    this.db
      ?.prepare(
        `INSERT OR REPLACE INTO mac_messages
         (id, session_id, role, content, agent_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(msg.id, sessionId, msg.role, msg.content, msg.agentId ?? null, msg.createdAt);
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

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
    this.persistTask(task);
    return task;
  }

  updateTask(id: string, patch: Partial<Omit<Task, "id" | "createdAt">>): Task | null {
    const existing = this.tasks.get(id);
    if (!existing) return null;
    const next: Task = { ...existing, ...patch, updatedAt: nowIso() };
    this.tasks.set(id, next);
    this.persistTask(next);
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
    this.persistApproval(approval);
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
    this.persistApproval(next);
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
    title?: string;
  }): SessionRecord {
    const ts = nowIso();
    const session: SessionRecord = {
      id: randomUUID(),
      projectId: input.projectId,
      conversationId: input.conversationId ?? null,
      title: input.title,
      messages: [],
      taskIds: [],
      createdAt: ts,
      updatedAt: ts,
    };
    this.sessions.set(session.id, session);
    this.persistSession(session);
    return session;
  }

  getSession(id: string): SessionRecord | null {
    return this.sessions.get(id) ?? null;
  }

  findSessionByConversationId(conversationId: string): SessionRecord | null {
    for (const s of this.sessions.values()) {
      if (s.conversationId === conversationId) return s;
    }
    return null;
  }

  findSessionForTask(taskId: string): SessionRecord | null {
    for (const s of this.sessions.values()) {
      if (s.taskIds.includes(taskId)) return s;
    }
    return null;
  }

  listSessions(): SessionSummary[] {
    return [...this.sessions.values()]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((s) => ({
        id: s.id,
        projectId: s.projectId,
        title: deriveSessionTitle(s),
        messageCount: s.messages.length,
        taskCount: s.taskIds.length,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      }));
  }

  getSessionMessages(sessionId: string): StoredMessage[] | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    return session.messages;
  }

  deleteSession(sessionId: string): boolean {
    const existed = this.sessions.delete(sessionId);
    if (!existed) return false;
    this.db?.prepare("DELETE FROM mac_messages WHERE session_id = ?").run(sessionId);
    this.db?.prepare("DELETE FROM mac_sessions WHERE id = ?").run(sessionId);
    return true;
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
    this.persistMessage(sessionId, stored);
    this.persistSession(session);
    return stored;
  }

  attachTaskToSession(sessionId: string, taskId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    if (!session.taskIds.includes(taskId)) {
      session.taskIds.push(taskId);
    }
    session.updatedAt = nowIso();
    this.persistSession(session);
  }

  // --- push --------------------------------------------------------------

  registerPush(token: string, platform: string): void {
    const registeredAt = nowIso();
    this.pushTokens.set(token, { platform, registeredAt });
    this.db
      ?.prepare(
        "INSERT OR REPLACE INTO mac_push_tokens (token, platform, registered_at) VALUES (?, ?, ?)",
      )
      .run(token, platform, registeredAt);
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
    this.db?.exec(`
      DELETE FROM mac_tasks;
      DELETE FROM mac_approvals;
      DELETE FROM mac_messages;
      DELETE FROM mac_sessions;
      DELETE FROM mac_push_tokens;
    `);
  }

  seedTask(task: Task): void {
    this.tasks.set(task.id, task);
    this.persistTask(task);
  }

  seedApproval(approval: Approval): void {
    this.approvals.set(approval.id, approval);
    this.persistApproval(approval);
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

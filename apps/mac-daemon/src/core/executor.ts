/**
 * Command execution: route → approval gate → agent → task lifecycle.
 *
 * The ordering is the point. A command is classified for routing AND for
 * approval BEFORE any agent is selected or spawned, so a dangerous command can
 * never reach a subprocess by being routed somewhere harmless-looking.
 */

import type { AgentId, AgentStatus, CommandResponse, Task } from "@spine/types";
import { getAvailableAgent } from "../agents/registry.js";
import type { AgentAdapter } from "../agents/types.js";
import { classifyCommand } from "../approvals/classify-command.js";
import { searchFiles } from "../files/search.js";
import type { DaemonConfig } from "./config.js";
import { chooseAgent, extractSearchTerm, routeCommand } from "./router.js";
import type { DaemonStore } from "./store.js";
import type { WsHub } from "./ws-hub.js";

export interface ExecutorDeps {
  config: DaemonConfig;
  store: DaemonStore;
  hub: WsHub;
  /** All adapters, including unavailable ones. */
  agents: Map<AgentId, AgentAdapter>;
}

export interface ExecuteResult {
  response: CommandResponse;
  /** Set when the command was quarantined awaiting approval. */
  awaitingApproval?: string;
}

export class CommandExecutor {
  constructor(private readonly deps: ExecutorDeps) {}

  private publishTask(task: Task): void {
    this.deps.hub.publish({ type: "task.updated", task });
  }

  private availableAgents(): AgentId[] {
    const out: AgentId[] = [];
    for (const [id, adapter] of this.deps.agents) {
      out.push(id);
      void adapter;
    }
    return out;
  }

  /**
   * Route, gate, then run. Never spawns an agent before the approval gate has
   * been passed.
   */
  async execute(input: {
    prompt: string;
    projectId: string | null;
    preferredAgent: AgentId | null;
    sessionId?: string | null;
  }): Promise<ExecuteResult> {
    const { config, store, hub } = this.deps;
    const route = routeCommand(input.prompt, input.preferredAgent);

    // --- Pure lookups never touch an agent at all. ---
    if (route.route === "search") {
      const files = await searchFiles(extractSearchTerm(input.prompt), config);
      return { response: { kind: "files", query: input.prompt, files } };
    }

    // --- Approval gate, before any agent is chosen. ---
    const decision = classifyCommand(input.prompt, config);
    const existingByIdOrConv = input.sessionId
      ? (store.getSession(input.sessionId) ??
        store.findSessionByConversationId(input.sessionId) ??
        null)
      : null;
    const session =
      existingByIdOrConv ??
      (input.projectId
        ? (store.sessionForProject(input.projectId) ??
          store.createSession({ projectId: input.projectId }))
        : store.createSession({ projectId: null, conversationId: input.sessionId ?? null }));

    const task = store.createTask({
      prompt: input.prompt,
      projectId: input.projectId,
      route: route.route,
      assignedAgents: [],
    });

    store.attachTaskToSession(session.id, task.id);
    store.appendMessage(session.id, {
      role: "user",
      content: input.prompt,
      createdAt: new Date().toISOString(),
    });

    if (decision.needsApproval) {
      const approval = store.createApproval({
        taskId: task.id,
        category: decision.category,
        summary: decision.summary,
        detail: decision.detail,
      });
      store.updateTask(task.id, { status: "awaiting_approval" });
      store.appendMessage(session.id, {
        role: "system",
        content: `Awaiting approval: ${decision.summary}`,
        createdAt: new Date().toISOString(),
      });
      const held = store.getTask(task.id);
      if (held) this.publishTask(held);
      hub.publish({ type: "approval.requested", approval });
      return {
        response: { kind: "task", task: held ?? task },
        awaitingApproval: approval.id,
      };
    }

    const adapter = await getAvailableAgent(this.deps.agents, route.preferredAgent);
    if (!adapter) {
      const summary = "No agent is available on this host";
      store.updateTask(task.id, {
        status: "failed",
        summary,
      });
      store.appendMessage(session.id, {
        role: "system",
        content: `Failed: ${summary}`,
        createdAt: new Date().toISOString(),
      });
      const failed = store.getTask(task.id);
      if (failed) this.publishTask(failed);
      return { response: { kind: "task", task: failed ?? task } };
    }
    const agentId = adapter.id;

    store.updateTask(task.id, { assignedAgents: [agentId], status: "running" });
    const running = store.getTask(task.id);
    if (running) this.publishTask(running);

    let output = "";
    try {
      const run = await adapter.run(input.prompt, { projectPath: config.projectRoots[0] });
      for await (const chunk of run.stream) {
        output += chunk;
        hub.publish({ type: "task.log", taskId: task.id, chunk, agentId });
      }
      store.updateTask(task.id, { status: "completed", output, summary: output.slice(0, 400) });
      store.appendMessage(session.id, {
        role: "assistant",
        content: output || "(completed with no output)",
        agentId,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      const summary = err instanceof Error ? err.message : "agent failed";
      store.updateTask(task.id, {
        status: "failed",
        summary,
      });
      store.appendMessage(session.id, {
        role: "system",
        content: `Failed: ${summary}`,
        agentId,
        createdAt: new Date().toISOString(),
      });
    }

    const final = store.getTask(task.id);
    if (final) this.publishTask(final);
    return { response: { kind: "task", task: final ?? task } };
  }

  /** Approve a quarantined task and run it. */
  async resolveApproval(approvalId: string, approve: boolean): Promise<Task | null> {
    const approval = this.deps.store.findApproval(approvalId);
    if (!approval || approval.status !== "pending" || !approval.taskId) return null;

    this.deps.store.setApprovalStatus(approvalId, approve ? "approved" : "denied");
    const task = this.deps.store.getTask(approval.taskId);
    if (!task) return null;

    const sessionForTask = this.deps.store.findSessionForTask(task.id);

    if (!approve) {
      const cancelled = this.deps.store.updateTask(task.id, { status: "cancelled" });
      if (cancelled) this.publishTask(cancelled);
      if (sessionForTask) {
        this.deps.store.appendMessage(sessionForTask.id, {
          role: "assistant",
          content: "Command denied by user.",
          createdAt: new Date().toISOString(),
        });
      }
      return cancelled;
    }

    this.deps.store.updateTask(task.id, { status: "running" });
    const adapter = await getAvailableAgent(this.deps.agents);
    if (!adapter) {
      const failed = this.deps.store.updateTask(task.id, { status: "failed", summary: "no agent" });
      if (failed) this.publishTask(failed);
      if (sessionForTask) {
        this.deps.store.appendMessage(sessionForTask.id, {
          role: "assistant",
          content: "No agent available to execute approved command.",
          createdAt: new Date().toISOString(),
        });
      }
      return failed;
    }
    const agentId = adapter.id;
    let output = "";
    try {
      this.deps.store.updateTask(task.id, { assignedAgents: [agentId] });
      const run = await adapter.run(task.prompt, {
        projectPath: this.deps.config.projectRoots[0],
      });
      for await (const chunk of run.stream) {
        output += chunk;
        this.deps.hub.publish({ type: "task.log", taskId: task.id, chunk, agentId });
      }
      const done = this.deps.store.updateTask(task.id, {
        status: "completed",
        output,
        summary: output.slice(0, 400),
      });
      if (done) this.publishTask(done);
      if (sessionForTask) {
        this.deps.store.appendMessage(sessionForTask.id, {
          role: "assistant",
          content: output || "(no output)",
          agentId,
          createdAt: new Date().toISOString(),
        });
      }
      return done;
    } catch (err) {
      const message = err instanceof Error ? err.message : "agent failed";
      const failed = this.deps.store.updateTask(task.id, {
        status: "failed",
        summary: message,
      });
      if (failed) this.publishTask(failed);
      if (sessionForTask) {
        this.deps.store.appendMessage(sessionForTask.id, {
          role: "assistant",
          content: `Error: ${message}`,
          agentId,
          createdAt: new Date().toISOString(),
        });
      }
      return failed;
    }
  }

  /** Hands a task to a different agent without re-running the approval gate. */
  handoff(taskId: string, agentId: AgentId): Task | null {
    const task = this.deps.store.getTask(taskId);
    if (!task) return null;
    const moved = this.deps.store.updateTask(taskId, {
      assignedAgents: [agentId],
      status: "queued",
    });
    if (moved) this.publishTask(moved);
    return moved;
  }
}

export type { AgentStatus };

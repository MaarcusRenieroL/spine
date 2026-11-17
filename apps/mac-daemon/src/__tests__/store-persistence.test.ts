import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DaemonStore } from "../core/store.js";
import { createProductionApp } from "../runtime.js";

describe("DaemonStore SQLite persistence", () => {
  const tempDirs: string[] = [];

  function makeTempDb(): string {
    const dir = mkdtempSync(join(tmpdir(), "spine-mac-daemon-"));
    tempDirs.push(dir);
    return join(dir, "state.db");
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("persists sessions, messages, tasks, approvals, and push tokens across reopen", () => {
    const dbPath = makeTempDb();
    const store1 = new DaemonStore({ dbPath });

    const session = store1.createSession({ projectId: "spine", title: "Fix tests" });
    const userMsg = store1.appendMessage(session.id, {
      role: "user",
      content: "Run the test suite",
      createdAt: "2026-12-15T00:00:00.000Z",
    });
    const assistantMsg = store1.appendMessage(session.id, {
      role: "assistant",
      content: "All tests passing",
      agentId: "agy",
      createdAt: "2026-12-15T00:00:05.000Z",
    });
    const task = store1.createTask({
      prompt: "Run the test suite",
      projectId: "spine",
      route: "coding",
      assignedAgents: ["agy"],
    });
    store1.updateTask(task.id, { status: "completed", output: "ok", summary: "ok" });
    store1.attachTaskToSession(session.id, task.id);

    const approval = store1.createApproval({
      taskId: task.id,
      category: "git_push_or_main",
      summary: "git push origin main",
      detail: "Push commits to main",
    });
    store1.setApprovalStatus(approval.id, "approved");
    store1.registerPush("ExponentPushToken[abc]", "android");
    store1.close();

    const store2 = new DaemonStore({ dbPath });
    try {
      const sessions = store2.listSessions();
      expect(sessions).toHaveLength(1);
      expect(sessions[0]).toMatchObject({
        id: session.id,
        projectId: "spine",
        title: "Fix tests",
        messageCount: 2,
        taskCount: 1,
      });

      const messages = store2.getSessionMessages(session.id);
      expect(messages).toHaveLength(2);
      expect(messages?.[0]?.id).toBe(userMsg?.id);
      expect(messages?.[1]?.id).toBe(assistantMsg?.id);
      expect(messages?.[1]?.agentId).toBe("agy");

      const loadedTask = store2.getTask(task.id);
      expect(loadedTask?.status).toBe("completed");
      expect(loadedTask?.output).toBe("ok");

      const loadedApproval = store2.findApproval(approval.id);
      expect(loadedApproval?.status).toBe("approved");
      expect(store2.pushTokenCount()).toBe(1);
    } finally {
      store2.close();
    }
  });

  it("removes session and messages permanently on deleteSession", () => {
    const dbPath = makeTempDb();
    const store1 = new DaemonStore({ dbPath });
    const session = store1.createSession({ projectId: null });
    store1.appendMessage(session.id, {
      role: "user",
      content: "hello",
      createdAt: "2026-12-15T00:00:00.000Z",
    });
    expect(store1.deleteSession(session.id)).toBe(true);
    expect(store1.deleteSession(session.id)).toBe(false);
    store1.close();

    const store2 = new DaemonStore({ dbPath });
    try {
      expect(store2.listSessions()).toHaveLength(0);
      expect(store2.getSessionMessages(session.id)).toBeNull();
    } finally {
      store2.close();
    }
  });

  it("exposes session routes and accepts mobile field names for approvals and handoff", async () => {
    const dbPath = makeTempDb();
    const { app, runtime } = createProductionApp({ dbPath });
    try {
      const session = runtime.store.createSession({ projectId: "spine" });
      runtime.store.appendMessage(session.id, {
        role: "user",
        content: "Summarize repo architecture",
        createdAt: "2026-12-15T00:00:00.000Z",
      });
      const task = runtime.store.createTask({
        prompt: "git push origin main",
        projectId: "spine",
        route: "coding",
        assignedAgents: ["agy"],
      });
      runtime.store.updateTask(task.id, { status: "awaiting_approval" });
      const approval = runtime.store.createApproval({
        taskId: task.id,
        category: "git_push_or_main",
        summary: "Push to main",
        detail: "git push origin main",
      });

      const listRes = await app.request("/api/v1/sessions");
      expect(listRes.status).toBe(200);
      const listBody = (await listRes.json()) as {
        sessions: Array<{ id: string; title: string }>;
      };
      expect(listBody.sessions).toHaveLength(1);
      expect(listBody.sessions[0]?.title).toBe("Summarize repo architecture");

      const agyRes = await app.request("/api/v1/agy/conversations");
      expect(agyRes.status).toBe(200);
      const agyBody = (await agyRes.json()) as { conversations: Array<{ id: string }> };
      expect(agyBody.conversations[0]?.id).toBe(session.id);

      const msgsRes = await app.request(`/api/v1/sessions/${session.id}/messages`);
      expect(msgsRes.status).toBe(200);
      const msgsBody = (await msgsRes.json()) as { messages: Array<{ content: string }> };
      expect(msgsBody.messages[0]?.content).toBe("Summarize repo architecture");

      // Mobile sends `{ targetAgent }` for handoff
      const handoffRes = await app.request(`/api/v1/tasks/${task.id}/handoff`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetAgent: "opencode" }),
      });
      expect(handoffRes.status).toBe(200);
      const handoffBody = (await handoffRes.json()) as { task: { assignedAgents: string[] } };
      expect(handoffBody.task.assignedAgents).toEqual(["opencode"]);

      // Mobile sends `{ approved }` for decision (test deny so no subprocess runs)
      const denyRes = await app.request(`/api/v1/approvals/${approval.id}/decision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ approved: false }),
      });
      expect(denyRes.status).toBe(200);
      const denyBody = (await denyRes.json()) as {
        approval: { status: string };
        task: { status: string };
      };
      expect(denyBody.approval.status).toBe("denied");
      expect(denyBody.task.status).toBe("cancelled");

      const delRes = await app.request(`/api/v1/sessions/${session.id}`, { method: "DELETE" });
      expect(delRes.status).toBe(200);
      const afterDel = await app.request(`/api/v1/sessions/${session.id}/messages`);
      expect(afterDel.status).toBe(404);
    } finally {
      runtime.store.close();
    }
  });
});

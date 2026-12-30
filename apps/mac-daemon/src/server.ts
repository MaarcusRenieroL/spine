/**
 * HTTP + WebSocket surface for the daemon.
 *
 * SECURITY: this daemon carries NO authentication. `requestJson` in the mobile
 * client sends no credentials of any kind. Every route here is therefore command
 * execution or host disclosure, reachable by anything that can open a TCP
 * connection to the bind host. `loadDaemonConfig` defaults the bind host to
 * loopback; a real deployment must bind to the Tailscale interface only.
 *
 * WebSocket is handled by `ws` directly, because @hono/node-server has no
 * upgrade support in this version — Hono serves HTTP and the Node `upgrade`
 * event multiplexes the socket onto `/api/v1/ws`.
 */

import { timingSafeEqual } from "node:crypto";
import type { Server } from "node:http";
import { hostname } from "node:os";
import { serve } from "@hono/node-server";
import type { AgentId, AgentStatus, CommandResponse } from "@spine/types";
import { type Context, Hono } from "hono";
import { type WebSocket, WebSocketServer } from "ws";
import type { DaemonConfig } from "./core/config.js";
import { loadDaemonConfig } from "./core/config.js";
import { buildMonitorHealth } from "./core/monitor.js";
import { listProjects } from "./core/projects.js";
import { routeCommand } from "./core/router.js";
import type { DaemonStore } from "./core/store.js";
import type { SocketLike, WsHub } from "./core/ws-hub.js";
import {
  DESKTOP_CAPABILITIES,
  DesktopActionSchema,
  classifyDesktopActionTier,
  executeDesktopAction,
} from "./desktop/actions.js";

export const WS_PATH = "/api/v1/ws";

/**
 * Maps a filesystem/containment failure to a status code.
 *
 * A 403 for anything outside the roots, 404 for something inside the roots that
 * does not exist, 500 only for a genuine surprise. Without this an out-of-root
 * request surfaces as a 500, which reads like a server fault and invites
 * retries against a security boundary.
 */
async function fileErrorResponse(c: Context, err: unknown): Promise<Response> {
  const { PathContainmentError } = await import("./files/paths.js");
  const message = err instanceof Error ? err.message : "file layer failed";
  if (err instanceof PathContainmentError) {
    return c.json({ error: "path is outside the allowed roots" }, 403);
  }
  if (/ENOENT|no such file/i.test(message)) {
    return c.json({ error: "not found" }, 404);
  }
  if (/EACCES|permission denied/i.test(message)) {
    return c.json({ error: "permission denied" }, 403);
  }
  return c.json({ error: message }, 500);
}

export interface DaemonDeps {
  config: DaemonConfig;
  store: DaemonStore;
  hub: WsHub;
  /** Agent rows for /monitor and the WS heartbeat. */
  agentStatuses: () => Promise<AgentStatus[]>;
  /** Executes a routed command; the approval gate sits in front of this. */
  executeCommand: (input: {
    prompt: string;
    projectId: string | null;
    preferredAgent: AgentId | null;
    sessionId?: string | null;
  }) => Promise<CommandResponse>;
  handoffTask: (taskId: string, agentId: AgentId) => import("@spine/types").Task | null;
  resolveApproval: (
    approvalId: string,
    approve: boolean,
  ) => Promise<import("@spine/types").Task | null>;
}

export function isDaemonTokenValid(
  expected: string | undefined,
  provided: string | null | undefined,
): boolean {
  if (!expected) return true;
  if (!provided) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function createDaemonApp(deps: DaemonDeps): Hono {
  const app = new Hono();
  const { store, hub, config } = deps;

  app.get("/healthz", (c) => c.json({ ok: true, hostname: hostname() }));

  app.use("/api/*", async (c, next) => {
    if (!config.authToken) {
      await next();
      return;
    }
    const header = c.req.header("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!isDaemonTokenValid(config.authToken, token)) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    await next();
  });

  app.get("/api/v1/monitor", async (c) => {
    const agents = await deps.agentStatuses();
    return c.json(await buildMonitorHealth({ config, store, agents }));
  });

  app.get("/api/v1/projects", async (c) => {
    const projects = await listProjects(config.projectRoots);
    return c.json({ projects });
  });

  app.get("/api/v1/tasks", (c) => c.json({ tasks: store.listTasks() }));

  app.get("/api/v1/sessions", (c) => c.json({ sessions: store.listSessions() }));

  app.get("/api/v1/sessions/:sessionId/messages", (c) => {
    const id = c.req.param("sessionId");
    const messages = store.getSessionMessages(id);
    if (!messages) return c.json({ error: "session not found" }, 404);
    return c.json({ id, messages });
  });

  app.delete("/api/v1/sessions/:sessionId", (c) => {
    const deleted = store.deleteSession(c.req.param("sessionId"));
    if (!deleted) return c.json({ error: "session not found" }, 404);
    return c.json({ ok: true });
  });

  app.get("/api/v1/agy/conversations", (c) =>
    c.json({
      conversations: store.listSessions().map((s) => ({
        id: s.id,
        title: s.title,
        updatedAt: s.updatedAt,
        messageCount: s.messageCount,
      })),
    }),
  );

  app.get("/api/v1/agy/conversations/:id", (c) => {
    const id = c.req.param("id");
    const messages = store.getSessionMessages(id);
    if (!messages) return c.json({ error: "conversation not found" }, 404);
    return c.json({ id, messages });
  });

  app.get("/api/v1/sessions/:projectId/history", (c) => {
    const raw = c.req.param("projectId");
    let projectId: string;
    try {
      projectId = decodeURIComponent(raw);
    } catch {
      return c.json({ error: "invalid project id" }, 400);
    }
    const session = store.sessionForProject(projectId);
    return c.json({
      projectId,
      messages: session?.messages ?? [],
      tasks: session
        ? session.taskIds
            .map((id) => store.getTask(id))
            .filter((t): t is NonNullable<typeof t> => t !== null)
        : [],
    });
  });

  app.post("/api/v1/commands", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "invalid JSON body" }, 400);
    }

    const record = typeof body === "object" && body !== null ? body : {};
    const prompt =
      typeof (record as { input?: unknown }).input === "string"
        ? (record as { input: string }).input.trim()
        : "";
    if (!prompt) return c.json({ error: "input is required" }, 400);

    const projectId =
      typeof (record as { projectId?: unknown }).projectId === "string"
        ? (record as { projectId: string }).projectId
        : null;
    const preferredAgent =
      typeof (record as { preferredAgent?: unknown }).preferredAgent === "string"
        ? ((record as { preferredAgent: string }).preferredAgent as AgentId)
        : null;
    const sessionId =
      typeof (record as { sessionId?: unknown }).sessionId === "string"
        ? (record as { sessionId: string }).sessionId
        : typeof (record as { agyConversationId?: unknown }).agyConversationId === "string"
          ? (record as { agyConversationId: string }).agyConversationId
          : null;

    const decision = routeCommand(prompt, preferredAgent);
    const result = await deps.executeCommand({
      prompt,
      projectId,
      preferredAgent: decision.preferredAgent,
      sessionId,
    });
    return c.json(result);
  });

  app.post("/api/v1/tasks/:taskId/cancel", (c) => {
    const task = store.updateTask(c.req.param("taskId"), { status: "cancelled" });
    if (!task) return c.json({ error: "task not found" }, 404);
    hub.publish({ type: "task.updated", task });
    return c.json({ ok: true });
  });

  app.post("/api/v1/tasks/:taskId/handoff", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "invalid JSON body" }, 400);
    }
    const raw =
      (body as { agentId?: unknown; targetAgent?: unknown }).agentId ??
      (body as { targetAgent?: unknown }).targetAgent;
    if (typeof raw !== "string") return c.json({ error: "agentId is required" }, 400);
    const task = deps.handoffTask(c.req.param("taskId"), raw as AgentId);
    if (!task) return c.json({ error: "task not found" }, 404);
    return c.json({ task });
  });

  // The client learns of approvals from WebSocket events only, so anything it
  // missed — because its socket was down when the gate tripped — would be
  // unreachable forever. This lets it reconcile on connect.
  app.get("/api/v1/approvals", (c) => {
    const list = c.req.query("status");
    const all = store.listApprovals();
    const filtered = list ? all.filter((a) => a.status === list) : all;
    return c.json({ approvals: filtered, pending: store.pendingApprovals().length });
  });

  app.post("/api/v1/approvals/:approvalId/decision", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "invalid JSON body" }, 400);
    }
    const rawApprove =
      (body as { approve?: unknown; approved?: unknown }).approve ??
      (body as { approved?: unknown }).approved;
    const approve = Boolean(rawApprove);
    const task = await deps.resolveApproval(c.req.param("approvalId"), approve);
    if (!task) return c.json({ error: "approval not found" }, 404);
    return c.json({
      approval: { id: c.req.param("approvalId"), status: approve ? "approved" : "denied" },
      task,
    });
  });

  // --- desktop control (Sky-style) ----------------------------------------
  app.get("/api/v1/desktop/capabilities", (c) => c.json({ capabilities: DESKTOP_CAPABILITIES }));

  app.post("/api/v1/desktop/action", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "invalid JSON body" }, 400);
    }
    const rawAction = (body as { action?: unknown } | null)?.action ?? body;
    const parsed = DesktopActionSchema.safeParse(rawAction);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "invalid desktop action" }, 400);
    }
    const tier = classifyDesktopActionTier(parsed.data);
    const confirmed = Boolean((body as { confirmed?: unknown } | null)?.confirmed);
    if (tier >= 2 && !confirmed) {
      return c.json({ requiresConfirmation: true, tier, action: parsed.data }, 409);
    }
    try {
      const result = await executeDesktopAction(parsed.data);
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "desktop action failed" }, 500);
    }
  });

  // --- local Ollama proxy -------------------------------------------------
  app.get("/api/v1/ollama/models", async (c) => {
    try {
      const res = await fetch("http://127.0.0.1:11434/api/tags", {
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        return c.json({ error: `Ollama returned HTTP ${res.status}` }, 502);
      }
      const data = (await res.json()) as { models?: { name?: string }[] };
      const models = (data.models ?? [])
        .map((m) => m.name?.trim())
        .filter((name): name is string => Boolean(name));
      return c.json({ models });
    } catch (err) {
      return c.json(
        {
          error:
            err instanceof Error
              ? `Ollama unreachable on Mac: ${err.message}`
              : "Ollama unreachable on Mac",
        },
        502,
      );
    }
  });

  app.post("/api/v1/ollama/chat", async (c) => {
    let body: { model?: unknown; messages?: unknown };
    try {
      body = (await c.req.json()) as { model?: unknown; messages?: unknown };
    } catch {
      return c.json({ error: "invalid JSON body" }, 400);
    }
    if (typeof body.model !== "string" || !Array.isArray(body.messages)) {
      return c.json({ error: "model and messages are required" }, 400);
    }
    try {
      const chatWithModel = async (modelName: string) =>
        fetch("http://127.0.0.1:11434/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model: modelName,
            messages: body.messages,
            stream: false,
          }),
          signal: AbortSignal.timeout(60_000),
        });

      let res = await chatWithModel(body.model);
      if (res.status === 404) {
        const tagsRes = await fetch("http://127.0.0.1:11434/api/tags", {
          signal: AbortSignal.timeout(5000),
        });
        if (tagsRes.ok) {
          const tagsJson = (await tagsRes.json()) as { models?: { name?: string }[] };
          const fallbackModel = tagsJson.models?.find((m) => m.name?.trim())?.name?.trim();
          if (fallbackModel && fallbackModel !== body.model) {
            res = await chatWithModel(fallbackModel);
          }
        }
      }
      const text = await res.text();
      if (!res.ok) {
        return c.json(
          { error: text || `Ollama HTTP ${res.status}` },
          res.status as 400 | 404 | 500 | 502,
        );
      }
      return c.body(text, 200, { "content-type": "application/json" });
    } catch (err) {
      return c.json(
        {
          error:
            err instanceof Error
              ? `Ollama request failed on Mac: ${err.message}`
              : "Ollama request failed on Mac",
        },
        502,
      );
    }
  });

  // --- files --------------------------------------------------------------
  // Every path here goes through `resolveAndValidatePath`, which enforces the
  // allow-list roots and rejects symlink escapes. See the adversarial suite.

  app.get("/api/v1/files/browse", async (c) => {
    const requested: string | undefined = c.req.query("path");
    const { browseDirectory } = await import("./files/browse.js");
    const fallbackRoot = config.fileReadRoots[0] ?? process.cwd();
    try {
      const result = await browseDirectory(requested ?? fallbackRoot, config);
      return c.json(result);
    } catch (err) {
      return fileErrorResponse(c, err);
    }
  });

  app.get("/api/v1/files/search", async (c) => {
    const q = (c.req.query("q") ?? "").trim();
    if (!q) return c.json({ error: "q is required" }, 400);
    const { searchFiles } = await import("./files/search.js");
    const files = await searchFiles(q, config);
    return c.json({ query: q, files });
  });

  app.post("/api/v1/files/unlock", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "invalid JSON body" }, 400);
    }
    const raw = (body as { path?: unknown }).path;
    if (typeof raw !== "string" || !raw) return c.json({ error: "path is required" }, 400);

    const { resolveAndValidatePath, PathContainmentError } = await import("./files/paths.js");
    const { mintUnlockToken } = await import("./files/unlock.js");

    let resolved: string;
    try {
      resolved = await resolveAndValidatePath(raw, config);
    } catch (err) {
      if (err instanceof PathContainmentError) {
        return c.json({ error: "path is outside the allowed roots" }, 403);
      }
      throw err;
    }

    const { token, expiresAt } = mintUnlockToken(resolved, config);
    const origin = new URL(c.req.url, `http://${c.req.header("host") ?? "localhost"}`).origin;
    return c.json({
      token,
      expiresAt,
      expiresInSeconds: Math.max(0, Math.round(expiresAt - Date.now() / 1000)),
      downloadUrl: `${origin}/api/v1/files/download?token=${encodeURIComponent(token)}&path=${encodeURIComponent(resolved)}`,
    });
  });

  app.get("/api/v1/files/download", async (c) => {
    const token = c.req.query("token") ?? "";
    const path = c.req.query("path") ?? "";
    const { validateUnlockToken } = await import("./files/unlock.js");
    const { getFileEntry } = await import("./files/browse.js");

    // The token is bound to the exact path it was minted for, so presenting a
    // different one fails here.
    if (!validateUnlockToken(token, path)) {
      return c.json({ error: "invalid or expired unlock token" }, 403);
    }
    const { resolveAndValidatePath, PathContainmentError } = await import("./files/paths.js");
    let resolved: string;
    try {
      resolved = await resolveAndValidatePath(path, config);
    } catch (err) {
      if (err instanceof PathContainmentError) {
        return c.json({ error: "path is outside the allowed roots" }, 403);
      }
      throw err;
    }
    const entry = await getFileEntry(resolved, config);
    if (!entry || entry.isDir) return c.json({ error: "not a file" }, 400);

    const { createReadStream } = await import("node:fs");
    const stream = createReadStream(resolved);
    return new Response(stream as unknown as ReadableStream, {
      headers: {
        "content-type": entry.mimeType,
        "content-length": String(entry.size),
        "content-disposition": `attachment; filename="${encodeURIComponent(entry.name)}"`,
      },
    });
  });

  app.get("/api/v1/notifications/register", (c) =>
    c.json({ ok: true, registered: store.pushTokenCount() }),
  );

  app.post("/api/v1/notifications/register", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "invalid JSON body" }, 400);
    }
    const token = (body as { token?: unknown }).token;
    const platform = (body as { platform?: unknown }).platform;
    if (typeof token !== "string" || token.length === 0) {
      return c.json({ error: "token is required" }, 400);
    }
    store.registerPush(token, typeof platform === "string" ? platform : "unknown");
    return c.json({ ok: true, registered: store.pushTokenCount() });
  });

  return app;
}

/** Attaches the WebSocket endpoint to a live Node server. */
export function attachWebSocket(server: Server, hub: WsHub, authToken?: string): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  wss.on("connection", (ws: WebSocket) => {
    // `ws` already exposes send/close/readyState, which is all SocketLike needs.
    const detach = hub.attach(ws as unknown as SocketLike);
    ws.on("close", detach);
  });

  server.on("upgrade", (req, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== WS_PATH) {
      socket.destroy();
      return;
    }
    if (authToken) {
      const header = req.headers.authorization ?? "";
      const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
      const queryToken = url.searchParams.get("token") ?? "";
      if (!isDaemonTokenValid(authToken, bearer || queryToken)) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  return wss;
}

import * as SecureStore from "expo-secure-store";
import type {
  AgentId,
  AgyConversationSummary,
  Approval,
  ChatMessage,
  FileEntry,
  MonitorHealth,
  ProjectInfo,
  SessionSummary,
  Task,
  TranscribeResponse,
} from "./types";

const URL_STORAGE_KEY = "mac_pilot_daemon_url";
const DEFAULT_PORT = 8787;

export function normalizeDaemonUrl(raw: string): string {
  const input = raw.trim();
  if (!input) return "";

  // An explicit non-HTTP scheme is never a daemon URL.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(input) && !/^https?:\/\//i.test(input)) {
    return "";
  }
  // Something like `javascript:alert(1)`: a colon with no `//`, where the tail is
  // not a port number. A bare `host:8787` is legal and must survive this check —
  // the old pattern rejected it outright, which made the only workaround for a
  // missing default port impossible to type.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(input) && !/^https?:\/\//i.test(input)) {
    const afterColon = input.slice(input.indexOf(":") + 1);
    if (!/^\d+$/.test(afterColon)) return "";
  }

  const hadScheme = /^https?:\/\//i.test(input);
  let url = hadScheme ? input : `http://${input}`;
  url = url.replace(/\/+$/, "");

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "";
  }
  if (!parsed.hostname) return "";

  // Default the daemon port for any bare host, IP or hostname alike. The old
  // `isIpOrLocal` test excluded every dotted hostname, so a Tailscale MagicDNS
  // name silently connected to port 80 instead of the daemon's 8787. An
  // explicit scheme is treated as a deliberate port choice and left alone.
  if (!hadScheme && !parsed.port) {
    parsed.port = String(DEFAULT_PORT);
  }
  return parsed.toString().replace(/\/+$/, "");
}

export async function getDaemonUrl(): Promise<string> {
  try {
    const saved = await SecureStore.getItemAsync(URL_STORAGE_KEY);
    return saved ? normalizeDaemonUrl(saved) : "";
  } catch {
    return "";
  }
}

export async function setDaemonUrl(url: string): Promise<string> {
  const normalized = normalizeDaemonUrl(url);
  if (!normalized) {
    await SecureStore.deleteItemAsync(URL_STORAGE_KEY).catch(() => {});
    return "";
  }
  await SecureStore.setItemAsync(URL_STORAGE_KEY, normalized);
  return normalized;
}

export async function clearDaemonUrl(): Promise<void> {
  await SecureStore.deleteItemAsync(URL_STORAGE_KEY).catch(() => {});
}

async function requireBaseUrl(): Promise<string> {
  const base = await getDaemonUrl();
  if (!base) {
    throw new Error("Remote Mac daemon URL is not configured. Open Monitor to connect.");
  }
  return base;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = await requireBaseUrl();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${errText || res.statusText}`);
  }
  return (await res.json()) as T;
}

export type CommandResponse =
  | { kind: "files"; query: string; files: FileEntry[] }
  | { kind: "info"; message: string }
  | { kind: "task"; task: Task };

export const macPilotApi = {
  getMonitor: () => requestJson<MonitorHealth>("/api/v1/monitor"),
  getProjects: () => requestJson<{ projects: ProjectInfo[] }>("/api/v1/projects"),
  getTasks: () => requestJson<{ tasks: Task[] }>("/api/v1/tasks"),
  searchFiles: (q: string) =>
    requestJson<{ query: string; files: FileEntry[] }>(
      `/api/v1/files/search?q=${encodeURIComponent(q)}`,
    ),
  browseFiles: (dirPath?: string) =>
    requestJson<{ currentDir: string; entries: FileEntry[] }>(
      dirPath ? `/api/v1/files/browse?path=${encodeURIComponent(dirPath)}` : "/api/v1/files/browse",
    ),
  unlockSensitiveFile: (filePath: string) =>
    requestJson<{ token: string; expiresInSeconds: number; downloadUrl: string }>(
      "/api/v1/files/unlock",
      { method: "POST", body: JSON.stringify({ path: filePath }) },
    ),
  sendCommand: (
    input: string,
    projectId?: string | null,
    preferredAgent?: AgentId | null,
    agyConversationId?: string | null,
  ) =>
    requestJson<CommandResponse>("/api/v1/commands", {
      method: "POST",
      body: JSON.stringify({ input, projectId, preferredAgent, agyConversationId }),
    }),
  getSessionHistory: (projectId: string) =>
    requestJson<{ projectId: string; messages: ChatMessage[]; tasks: Task[] }>(
      `/api/v1/sessions/${encodeURIComponent(projectId)}/history`,
    ),
  listSessions: () => requestJson<{ sessions: SessionSummary[] }>("/api/v1/sessions"),
  getSessionMessages: (sessionId: string) =>
    requestJson<{ id: string; messages: ChatMessage[] }>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}/messages`,
    ),
  deleteSession: (sessionId: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    }),
  listAgyConversations: () =>
    requestJson<{ conversations: AgyConversationSummary[] }>("/api/v1/agy/conversations"),
  getAgyConversation: (id: string) =>
    requestJson<{ id: string; messages: ChatMessage[] }>(
      `/api/v1/agy/conversations/${encodeURIComponent(id)}`,
    ),
  cancelTask: (taskId: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/tasks/${taskId}/cancel`, { method: "POST" }),
  decideApproval: (approvalId: string, approved: boolean) =>
    requestJson<{ approval: Approval }>(`/api/v1/approvals/${approvalId}/decision`, {
      method: "POST",
      body: JSON.stringify({ approve: approved, approved }),
    }),
  handoffTask: (taskId: string, targetAgent: AgentId) =>
    requestJson<{ task: Task }>(`/api/v1/tasks/${taskId}/handoff`, {
      method: "POST",
      body: JSON.stringify({ agentId: targetAgent, targetAgent }),
    }),
  registerPushToken: (token: string, platform: "android" | "ios" = "android") =>
    requestJson<{ ok: boolean }>("/api/v1/notifications/register", {
      method: "POST",
      body: JSON.stringify({ token, platform }),
    }),
  transcribeVoice: async (uri: string): Promise<TranscribeResponse> => {
    const base = await requireBaseUrl();
    const form = new FormData();
    form.append("file", {
      uri,
      name: "voice.m4a",
      type: "audio/m4a",
    } as unknown as Blob);
    const res = await fetch(`${base}/api/v1/voice/transcribe`, {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${errText || res.statusText}`);
    }
    return (await res.json()) as TranscribeResponse;
  },
  getStreamUrl: async (filePath: string) => {
    const base = await requireBaseUrl();
    return `${base}/api/v1/files/stream?path=${encodeURIComponent(filePath)}`;
  },
  runDesktopAction: (action: Record<string, unknown>, confirmed = false) =>
    requestJson<{ ok: boolean; tier: number; output: string; data?: unknown }>(
      "/api/v1/desktop/action",
      {
        method: "POST",
        body: JSON.stringify({ action, confirmed }),
      },
    ),
};

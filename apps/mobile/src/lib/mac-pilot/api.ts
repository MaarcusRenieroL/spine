import * as SecureStore from "expo-secure-store";
import type {
  AgentId,
  AgyConversationSummary,
  Approval,
  ChatMessage,
  FileEntry,
  MonitorHealth,
  ProjectInfo,
  Task,
  TranscribeResponse,
} from "./types";

const URL_STORAGE_KEY = "mac_pilot_daemon_url";
const DEFAULT_PORT = 8787;

export function normalizeDaemonUrl(raw: string): string {
  let url = raw.trim();
  if (!url) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url) && !/^https?:\/\//i.test(url)) {
    return "";
  }
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
  }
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

  if (!parsed.port) {
    const host = parsed.hostname;
    const isIpOrLocal =
      /^\d+\.\d+\.\d+\.\d+$/.test(host) || host === "localhost" || !host.includes(".");
    if (isIpOrLocal) {
      parsed.port = String(DEFAULT_PORT);
    }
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
      body: JSON.stringify({ approved }),
    }),
  handoffTask: (taskId: string, targetAgent: AgentId) =>
    requestJson<{ task: Task }>(`/api/v1/tasks/${taskId}/handoff`, {
      method: "POST",
      body: JSON.stringify({ targetAgent }),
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
};

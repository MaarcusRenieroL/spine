import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { clearDaemonUrl, getDaemonUrl, setDaemonUrl } from "../lib/mac-pilot/api";
import type { AgentId, Approval, FileEntry, Task } from "../lib/mac-pilot/types";

const AGENT_STORAGE_KEY = "mac_pilot_preferred_agent";
const GLOBAL_THREADS_KEY = "mac_pilot_global_threads_v1";
const MAX_GLOBAL_THREADS = 20;

export interface MacPilotFeedItem {
  id: string;
  kind: "user" | "assistant" | "info" | "files" | "task" | "approval";
  text?: string;
  agentId?: AgentId | null;
  createdAt?: string;
  files?: FileEntry[];
  task?: Task;
  approval?: Approval;
}

export interface GlobalChatThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: MacPilotFeedItem[];
}

function makeThreadTitle(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New Chat";
  return cleaned.length > 48 ? `${cleaned.slice(0, 45).trimEnd()}…` : cleaned;
}

function persistGlobalThreads(threads: GlobalChatThread[]) {
  const nonEmpty = threads.filter((t) => t.messages.length > 0).slice(0, MAX_GLOBAL_THREADS);
  void SecureStore.setItemAsync(GLOBAL_THREADS_KEY, JSON.stringify(nonEmpty)).catch(() => {});
}

function syncActiveGlobalThread(
  state: MacPilotState,
  nextFeed: MacPilotFeedItem[],
): GlobalChatThread[] {
  if (!state.activeGlobalThreadId || state.activeProjectId || state.activeAgyConversationId) {
    return state.globalThreads;
  }
  const nowIso = new Date().toISOString();
  const firstUserMsg = nextFeed.find((m) => m.kind === "user" && m.text)?.text;
  const existing = state.globalThreads.find((t) => t.id === state.activeGlobalThreadId);
  const title =
    existing && existing.title !== "New Chat"
      ? existing.title
      : firstUserMsg
        ? makeThreadTitle(firstUserMsg)
        : "New Chat";

  const updated: GlobalChatThread = {
    id: state.activeGlobalThreadId,
    title,
    updatedAt: nowIso,
    messages: nextFeed.slice(-80),
  };
  const nextThreads = [
    updated,
    ...state.globalThreads.filter((t) => t.id !== state.activeGlobalThreadId),
  ].slice(0, MAX_GLOBAL_THREADS);
  persistGlobalThreads(nextThreads);
  return nextThreads;
}

interface MacPilotState {
  daemonUrl: string;
  hydrated: boolean;
  daemonUrlVersion: number;
  wsConnected: boolean;
  activeProjectId: string | null;
  activeAgyConversationId: string | null;
  activeAgyTitle: string | null;
  activeGlobalThreadId: string | null;
  globalThreads: GlobalChatThread[];
  preferredAgent: AgentId | null;
  feed: MacPilotFeedItem[];
  pendingApprovals: Approval[];

  hydrate: () => Promise<void>;
  saveDaemonUrl: (rawUrl: string) => Promise<string>;
  clearDaemonConnection: () => Promise<void>;
  setActiveProjectId: (id: string | null) => void;
  setActiveAgyConversation: (id: string | null, title?: string | null) => void;
  startNewGlobalThread: () => string;
  selectGlobalThread: (threadId: string) => void;
  setPreferredAgent: (agent: AgentId | null) => void;
  setWsConnected: (connected: boolean) => void;
  setFeed: (items: MacPilotFeedItem[]) => void;
  pushFeed: (item: MacPilotFeedItem) => void;
  upsertTaskInFeed: (task: Task) => void;
  appendTaskLog: (taskId: string, chunk: string) => void;
  pushApproval: (approval: Approval) => void;
  resolveApproval: (approvalId: string) => void;
  reset: () => void;
}

export const useMacPilotStore = create<MacPilotState>((set, get) => ({
  daemonUrl: "",
  hydrated: false,
  daemonUrlVersion: 0,
  wsConnected: false,
  activeProjectId: null,
  activeAgyConversationId: null,
  activeAgyTitle: null,
  activeGlobalThreadId: null,
  globalThreads: [],
  preferredAgent: null,
  feed: [],
  pendingApprovals: [],

  hydrate: async () => {
    try {
      const [savedUrl, savedAgent, savedThreadsRaw] = await Promise.all([
        getDaemonUrl(),
        SecureStore.getItemAsync(AGENT_STORAGE_KEY),
        SecureStore.getItemAsync(GLOBAL_THREADS_KEY),
      ]);
      const patch: Partial<MacPilotState> = {
        daemonUrl: savedUrl,
        hydrated: true,
      };
      if (
        savedAgent === "agy" ||
        savedAgent === "opencode" ||
        savedAgent === "gemini" ||
        savedAgent === "ollama"
      ) {
        patch.preferredAgent = savedAgent;
      }
      if (savedThreadsRaw) {
        try {
          const parsed = JSON.parse(savedThreadsRaw) as unknown;
          if (Array.isArray(parsed)) {
            patch.globalThreads = parsed.filter(
              (t): t is GlobalChatThread =>
                Boolean(t) &&
                typeof t === "object" &&
                typeof (t as GlobalChatThread).id === "string" &&
                typeof (t as GlobalChatThread).title === "string" &&
                Array.isArray((t as GlobalChatThread).messages),
            );
          }
        } catch {
          // ignore malformed cached threads
        }
      }
      set(patch);
    } catch {
      set({ hydrated: true });
    }
  },

  saveDaemonUrl: async (rawUrl) => {
    const normalized = await setDaemonUrl(rawUrl);
    set((s) => ({
      daemonUrl: normalized,
      daemonUrlVersion: s.daemonUrlVersion + 1,
    }));
    return normalized;
  },

  clearDaemonConnection: async () => {
    await clearDaemonUrl();
    set((s) => ({
      daemonUrl: "",
      wsConnected: false,
      daemonUrlVersion: s.daemonUrlVersion + 1,
      pendingApprovals: [],
    }));
  },

  setActiveProjectId: (activeProjectId) =>
    set({
      activeProjectId,
      activeAgyConversationId: null,
      activeAgyTitle: null,
      activeGlobalThreadId: null,
    }),

  setActiveAgyConversation: (activeAgyConversationId, activeAgyTitle = null) =>
    set({
      activeAgyConversationId,
      activeAgyTitle,
      activeGlobalThreadId: null,
    }),

  startNewGlobalThread: () => {
    const id = `global-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set({
      activeProjectId: null,
      activeAgyConversationId: null,
      activeAgyTitle: null,
      activeGlobalThreadId: id,
      feed: [],
    });
    return id;
  },

  selectGlobalThread: (threadId) => {
    const found = get().globalThreads.find((t) => t.id === threadId);
    if (!found) return;
    set({
      activeProjectId: null,
      activeAgyConversationId: null,
      activeAgyTitle: null,
      activeGlobalThreadId: found.id,
      feed: found.messages,
    });
  },

  setPreferredAgent: (preferredAgent) => {
    set({ preferredAgent });
    if (preferredAgent) {
      void SecureStore.setItemAsync(AGENT_STORAGE_KEY, preferredAgent).catch(() => {});
    } else {
      void SecureStore.deleteItemAsync(AGENT_STORAGE_KEY).catch(() => {});
    }
  },

  setWsConnected: (wsConnected) => set({ wsConnected }),

  setFeed: (feed) =>
    set((s) => ({
      feed,
      globalThreads: syncActiveGlobalThread(s, feed),
    })),

  pushFeed: (item) =>
    set((s) => {
      const nextFeed = [...s.feed, item].slice(-150);
      return {
        feed: nextFeed,
        globalThreads: syncActiveGlobalThread(s, nextFeed),
      };
    }),

  upsertTaskInFeed: (task) =>
    set((s) => {
      const idx = s.feed.findIndex((f) => f.kind === "task" && f.task?.id === task.id);
      let nextFeed: MacPilotFeedItem[];
      if (idx === -1) {
        nextFeed = [...s.feed, { id: task.id, kind: "task" as const, task }].slice(-150);
      } else {
        const existing = s.feed[idx];
        if (!existing) return s;
        nextFeed = [...s.feed];
        nextFeed[idx] = { ...existing, task };
      }
      return {
        feed: nextFeed,
        globalThreads: syncActiveGlobalThread(s, nextFeed),
      };
    }),

  appendTaskLog: (taskId, chunk) =>
    set((s) => {
      const idx = s.feed.findIndex((f) => f.kind === "task" && f.task?.id === taskId);
      if (idx === -1) return s;
      const existing = s.feed[idx]?.task;
      if (!existing) return s;
      const nextFeed = [...s.feed];
      nextFeed[idx] = {
        ...nextFeed[idx],
        id: nextFeed[idx]?.id ?? taskId,
        kind: "task",
        task: { ...existing, output: existing.output + chunk },
      };
      return {
        feed: nextFeed,
        globalThreads: syncActiveGlobalThread(s, nextFeed),
      };
    }),

  pushApproval: (approval) => {
    const existing = get().pendingApprovals.some((a) => a.id === approval.id);
    set((s) => ({
      pendingApprovals: existing
        ? s.pendingApprovals.map((a) => (a.id === approval.id ? approval : a))
        : [...s.pendingApprovals, approval],
      feed: s.feed.some((f) => f.kind === "approval" && f.approval?.id === approval.id)
        ? s.feed
        : [...s.feed, { id: `appr-${approval.id}`, kind: "approval" as const, approval }].slice(
            -150,
          ),
    }));
  },

  resolveApproval: (approvalId) =>
    set((s) => ({
      pendingApprovals: s.pendingApprovals.filter((a) => a.id !== approvalId),
      feed: s.feed.filter((f) => !(f.kind === "approval" && f.approval?.id === approvalId)),
    })),

  reset: () =>
    set({
      wsConnected: false,
      activeProjectId: null,
      activeAgyConversationId: null,
      activeAgyTitle: null,
      activeGlobalThreadId: null,
      feed: [],
      pendingApprovals: [],
    }),
}));

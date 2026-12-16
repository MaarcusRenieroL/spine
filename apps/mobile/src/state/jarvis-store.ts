import { toDateString } from "@spine/core";
import { Audio } from "expo-av";
import * as SecureStore from "expo-secure-store";
import * as Speech from "expo-speech";
import { create } from "zustand";
import {
  type NativeVoiceOption,
  getAvailableVoices,
  isVoiceRecognitionAvailable,
  speakText,
  startVoiceListening,
  stopSpeaking,
  stopVoiceListening,
} from "../../modules/spine-system-hooks";
import {
  type JarvisLlmConfig,
  type JarvisProvider,
  NVIDIA_DEFAULT_MODELS,
  callJarvisLlm,
} from "../lib/jarvis/llm-client";
import {
  type JarvisTier,
  type JarvisToolCall,
  classifyJarvisToolTier,
  parseVoiceConfirmation,
  shouldTriggerMorningBriefing,
} from "../lib/jarvis/policy";
import { macPilotApi } from "../lib/mac-pilot/api";
import type { FileEntry, Task as MacTask } from "../lib/mac-pilot/types";
import { useAlertStore } from "./alert-store";
import { useAuthStore } from "./auth-store";
import { useCalendarStore } from "./calendar-store";
import { useFinanceStore } from "./finance-store";
import { useFocusStore } from "./focus-store";
import { useHabitsStore } from "./habits-store";
import { useHealthStore } from "./health-store";
import { useInboxStore } from "./inbox-store";
import { useKnowledgeStore } from "./knowledge-store";
import { useMacPilotStore } from "./mac-pilot-store";
import { useTasksStore } from "./tasks-store";

const JARVIS_CONFIG_KEY = "spine_jarvis_config_v1";
const MORNING_BRIEFING_KEY = "spine_cortex_briefing_date_v1";

export interface JarvisConfig extends JarvisLlmConfig {
  autoApproveTier2: boolean;
  voiceId: string;
}

export type JarvisToolStatus = "pending" | "running" | "done" | "denied" | "error";

export type JarvisVoicePhase = "idle" | "listening" | "thinking" | "speaking" | "awaiting_approval";

export interface JarvisMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAtMs: number;
  toolCall?: JarvisToolCall;
  toolTier?: JarvisTier;
  toolTierLabel?: string;
  toolTierReason?: string;
  toolStatus?: JarvisToolStatus;
  toolOutput?: string;
  files?: FileEntry[];
  agentTaskId?: string;
  agentOutput?: string;
}

interface JarvisState {
  hydrated: boolean;
  open: boolean;
  busy: boolean;
  muted: boolean;
  voicePhase: JarvisVoicePhase;
  liveTranscript: string;
  voiceRms: number;
  lastError: string | null;
  availableVoices: NativeVoiceOption[];
  lastMorningBriefingDate: string | null;
  config: JarvisConfig;
  messages: JarvisMessage[];
  hydrateJarvis: () => Promise<void>;
  loadAvailableVoices: () => Promise<void>;
  triggerMorningBriefingIfDue: () => Promise<void>;
  setOpen: (open: boolean) => void;
  toggleMute: () => void;
  updateConfig: (patch: Partial<JarvisConfig>) => Promise<void>;
  clearMessages: () => void;
  startListening: () => Promise<void>;
  stopListening: () => Promise<void>;
  cancelThinking: () => void;
  handleVoicePartial: (text: string) => void;
  handleVoiceRms: (rms: number) => void;
  handleVoiceError: (message: string) => void;
  handleVoiceFinal: (text: string) => Promise<void>;
  handleTtsDone: () => void;
  speakReply: (text: string) => Promise<void>;
  sendMessage: (text: string) => Promise<void>;
  approvePendingTool: (messageId: string) => Promise<void>;
  denyPendingTool: (messageId: string) => void;
  appendAgentOutput: (taskId: string, chunk: string) => void;
  markAgentTaskUpdated: (task: MacTask) => void;
}

const DEFAULT_CONFIG: JarvisConfig = {
  provider: "offline",
  nvidiaApiKey: "",
  nvidiaModel: NVIDIA_DEFAULT_MODELS[0],
  ollamaUrl: "http://127.0.0.1:11434",
  ollamaModel: "llama3.2",
  autoApproveTier2: false,
  voiceId: "",
};

function makeId(): string {
  return `j_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function persistConfig(config: JarvisConfig): Promise<void> {
  try {
    await SecureStore.setItemAsync(JARVIS_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Non-fatal persistence error
  }
}

async function stopAllTts(): Promise<void> {
  await stopSpeaking();
  try {
    await Speech.stop();
  } catch {
    // Ignore when unavailable
  }
}

async function executeToolCall(
  toolCall: JarvisToolCall,
): Promise<{ output: string; files?: FileEntry[]; agentTaskId?: string }> {
  switch (toolCall.tool) {
    case "spine_today_summary": {
      const today = toDateString();
      const tasks = useTasksStore.getState().allTasks;
      const openTasks = tasks.filter(
        (t) => !t.deleted_at_ms && (t.payload as { status?: string }).status !== "DONE",
      );
      const events = useCalendarStore
        .getState()
        .allEvents.filter(
          (e) => !e.deleted_at_ms && (e.payload as { start_date?: string }).start_date === today,
        );
      const activeFocus = useFocusStore.getState().activeSession;
      const pendingAlerts = useAlertStore.getState().alerts.length;
      return {
        output: `You have ${openTasks.length} open tasks, ${events.length} calendar events today, focus is ${activeFocus ? "active" : "idle"}, and ${pendingAlerts} alerts pending.`,
      };
    }

    case "spine_create_task": {
      const priorityMap = {
        URGENT: "P1",
        HIGH: "P2",
        MEDIUM: "P3",
        LOW: "P4",
      } as const;
      await useTasksStore.getState().createTask({
        title: toolCall.title,
        due_date: toolCall.dueDate ?? toDateString(),
        priority: toolCall.priority ? priorityMap[toolCall.priority] : "P3",
      });
      return { output: `Created task: ${toolCall.title}.` };
    }

    case "spine_create_calendar_event": {
      const date = toolCall.date ?? toDateString();
      await useCalendarStore.getState().createEvent({
        title: toolCall.title,
        start_date: date,
        end_date: date,
        start_time_hhmm: toolCall.startTime ?? null,
        end_time_hhmm: toolCall.endTime ?? null,
        is_all_day: !toolCall.startTime,
        description_md: toolCall.notes ?? null,
      });
      if (!toolCall.startTime) {
        return {
          output: `Added "${toolCall.title}" to your Spine Calendar for ${date}. What time should I set for it?`,
        };
      }
      return {
        output: `Scheduled "${toolCall.title}" in your Spine Calendar on ${date} at ${toolCall.startTime}.`,
      };
    }

    case "spine_create_note": {
      useKnowledgeStore.getState().createNote({
        title: toolCall.title,
        bodyMd: toolCall.body || `# ${toolCall.title}\n`,
      });
      return { output: `Saved note "${toolCall.title}" in Knowledge.` };
    }

    case "spine_checkin_habit": {
      const habits = useHabitsStore.getState().allHabits;
      const needle = toolCall.habitName.toLowerCase();
      const match = habits.find((h) => {
        const title = (h.payload.title ?? "").toLowerCase();
        return title.includes(needle) || needle.includes(title);
      });
      if (!match) {
        throw new Error(`Could not find a habit named "${toolCall.habitName}".`);
      }
      await useHabitsStore.getState().toggleHabit(match.record.id, toDateString());
      const title = match.payload.title ?? toolCall.habitName;
      return { output: `Checked in "${title}" for today.` };
    }

    case "spine_log_expense": {
      const finance = useFinanceStore.getState();
      if (finance.accounts.length === 0) {
        await finance.loadData();
      }
      const accounts = useFinanceStore.getState().accounts;
      if (accounts.length === 0) {
        throw new Error("Create at least one Finance account first.");
      }
      const requestedAcc = toolCall.accountName?.toLowerCase();
      const matchedAcc = requestedAcc
        ? accounts.find((a) => (a.payload.name ?? "").toLowerCase().includes(requestedAcc))
        : undefined;
      const chosenAcc = matchedAcc ?? accounts[0];
      if (!chosenAcc) {
        throw new Error("Create at least one Finance account first.");
      }
      const amountPaise = Math.round(toolCall.amountInr * 100);
      const ok = await useFinanceStore.getState().recordSimpleTransaction({
        kind: "EXPENSE",
        accountId: chosenAcc.id,
        amountPaise,
        merchant: toolCall.description,
        category: toolCall.category ?? "General",
      });
      if (!ok) throw new Error("Failed to record expense.");
      const accLabel = chosenAcc.payload.name || "your default account";
      if (!toolCall.accountName && accounts.length > 1) {
        return {
          output: `Logged ₹${toolCall.amountInr} for ${toolCall.description} under ${accLabel}. Which account did you pay from, or anything to add?`,
        };
      }
      return {
        output: `Logged ₹${toolCall.amountInr} for ${toolCall.description} under ${accLabel}.`,
      };
    }

    case "spine_log_water": {
      await useHealthStore.getState().logHydration(toDateString(), toolCall.amountMl);
      return { output: `Logged ${toolCall.amountMl} milliliters of water.` };
    }

    case "spine_start_focus": {
      await useFocusStore.getState().startSession({
        mode: "POMODORO",
        label: toolCall.label || "Cortex Focus",
        planned_duration_sec: toolCall.durationMinutes * 60,
      });
      return { output: `Started a ${toolCall.durationMinutes} minute focus session.` };
    }

    case "spine_capture_inbox": {
      await useInboxStore.getState().captureItem({
        content_type: "TEXT",
        raw_text: toolCall.text,
      });
      return { output: "Captured to your Spine Inbox." };
    }

    case "spine_create_automation": {
      await useAlertStore.getState().createAlert({
        title: toolCall.title,
        message: toolCall.message || toolCall.title,
        required_action_type: "acknowledge",
      });
      return { output: `Created automation alert: ${toolCall.title}.` };
    }

    case "mac_search_files": {
      const res = await macPilotApi.searchFiles(toolCall.query);
      const count = res.files.length;
      return {
        output:
          count > 0
            ? `Found ${count} file${count === 1 ? "" : "s"} matching ${toolCall.query}.`
            : `No files found matching ${toolCall.query}.`,
        files: res.files.slice(0, 6),
      };
    }

    case "mac_desktop_action": {
      const res = await macPilotApi.runDesktopAction(toolCall.action, true);
      return { output: res.output || "Mac action completed." };
    }

    case "mac_delegate_agent": {
      const preferred = toolCall.agent ?? useMacPilotStore.getState().preferredAgent;
      const res = await macPilotApi.sendCommand(
        toolCall.prompt,
        toolCall.projectId ?? null,
        preferred,
      );
      if (res.kind === "task") {
        return {
          output: `Dispatched to Mac agent (${res.task.status}).`,
          agentTaskId: res.task.id,
        };
      }
      return {
        output: res.kind === "info" ? res.message : `Found ${res.files.length} files.`,
      };
    }

    case "mac_run_shell": {
      const res = await macPilotApi.sendCommand(
        toolCall.command,
        toolCall.projectId ?? null,
        useMacPilotStore.getState().preferredAgent,
      );
      if (res.kind === "task") {
        return {
          output: `Queued shell command (${res.task.status}).`,
          agentTaskId: res.task.id,
        };
      }
      return {
        output: res.kind === "info" ? res.message : `Found ${res.files.length} files.`,
      };
    }
  }
}

export const useJarvisStore = create<JarvisState>((set, get) => ({
  hydrated: false,
  open: false,
  busy: false,
  muted: false,
  voicePhase: "idle",
  liveTranscript: "",
  voiceRms: 0,
  lastError: null,
  availableVoices: [],
  lastMorningBriefingDate: null,
  config: DEFAULT_CONFIG,
  messages: [],

  hydrateJarvis: async () => {
    try {
      const [raw, briefingDate] = await Promise.all([
        SecureStore.getItemAsync(JARVIS_CONFIG_KEY),
        SecureStore.getItemAsync(MORNING_BRIEFING_KEY),
      ]);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<JarvisConfig>;
        const provider: JarvisProvider =
          parsed.provider === "nvidia" || parsed.provider === "ollama"
            ? parsed.provider
            : "offline";
        set({
          lastMorningBriefingDate: briefingDate ?? null,
          config: {
            provider,
            nvidiaApiKey: typeof parsed.nvidiaApiKey === "string" ? parsed.nvidiaApiKey : "",
            nvidiaModel:
              typeof parsed.nvidiaModel === "string" && parsed.nvidiaModel
                ? parsed.nvidiaModel
                : NVIDIA_DEFAULT_MODELS[0],
            ollamaUrl:
              typeof parsed.ollamaUrl === "string" && parsed.ollamaUrl
                ? parsed.ollamaUrl
                : DEFAULT_CONFIG.ollamaUrl,
            ollamaModel:
              typeof parsed.ollamaModel === "string" && parsed.ollamaModel
                ? parsed.ollamaModel
                : DEFAULT_CONFIG.ollamaModel,
            autoApproveTier2: Boolean(parsed.autoApproveTier2),
            voiceId: typeof parsed.voiceId === "string" ? parsed.voiceId : "",
          },
          hydrated: true,
        });
        return;
      }
      set({ lastMorningBriefingDate: briefingDate ?? null, hydrated: true });
      return;
    } catch {
      // Fallback to defaults
    }
    set({ hydrated: true });
  },

  loadAvailableVoices: async () => {
    try {
      const nativeVoices = await getAvailableVoices();
      if (nativeVoices.length > 0) {
        set({ availableVoices: nativeVoices });
        return;
      }
      const expoVoices = await Speech.getAvailableVoicesAsync();
      const filtered = expoVoices
        .filter((v) => v.language.toLowerCase().startsWith("en"))
        .slice(0, 30)
        .map((v) => ({
          id: v.identifier,
          name: `${v.name} (${v.language})`,
          language: v.language,
        }));
      set({ availableVoices: filtered });
    } catch {
      // Non-fatal voice list error
    }
  },

  triggerMorningBriefingIfDue: async () => {
    const state = get();
    if (!state.hydrated) return;
    const now = new Date();
    if (!shouldTriggerMorningBriefing(now, state.lastMorningBriefingDate)) return;

    const today = toDateString(now);
    set({ lastMorningBriefingDate: today });
    try {
      await SecureStore.setItemAsync(MORNING_BRIEFING_KEY, today);
    } catch {
      // Non-fatal persistence error
    }

    const openTasks = useTasksStore
      .getState()
      .allTasks.filter(
        (t) => !t.deleted_at_ms && (t.payload as { status?: string }).status !== "DONE",
      ).length;
    const todayEvents = useCalendarStore
      .getState()
      .allEvents.filter(
        (e) => !e.deleted_at_ms && (e.payload as { start_date?: string }).start_date === today,
      ).length;
    const activeHabits = useHabitsStore
      .getState()
      .allHabits.filter((h) => !h.payload.is_archived).length;

    const briefingText = `Good morning! You have ${openTasks} open tasks, ${todayEvents} calendar events today, and ${activeHabits} habits to track. Anything you want to update or schedule first?`;

    set((s) => ({
      open: true,
      messages: [
        ...s.messages,
        {
          id: makeId(),
          role: "assistant",
          content: briefingText,
          createdAtMs: Date.now(),
        },
      ],
    }));
    await get().speakReply(briefingText);
  },

  setOpen: (open) => {
    if (!open) {
      void stopVoiceListening();
      void stopAllTts();
      set({ open: false, voicePhase: "idle", liveTranscript: "", voiceRms: 0 });
      return;
    }
    set({ open: true, lastError: null });
    void get().loadAvailableVoices();
  },

  toggleMute: () => {
    const nextMuted = !get().muted;
    if (nextMuted) {
      void stopAllTts();
    }
    set({
      muted: nextMuted,
      ...(nextMuted && get().voicePhase === "speaking" ? { voicePhase: "idle" } : {}),
    });
  },

  updateConfig: async (patch) => {
    const next = { ...get().config, ...patch };
    set({ config: next });
    await persistConfig(next);
  },

  clearMessages: () => set({ messages: [], liveTranscript: "", lastError: null }),

  startListening: async () => {
    await stopAllTts();
    set({ lastError: null, liveTranscript: "", voiceRms: 0 });

    let granted = false;
    const existing = await Audio.getPermissionsAsync();
    if (existing.granted) {
      granted = true;
    } else {
      useAuthStore.getState().suppressAutoLock(30_000);
      const requested = await Audio.requestPermissionsAsync();
      granted = requested.granted;
    }

    if (!granted) {
      set({
        voicePhase: "idle",
        lastError: "Microphone permission is required for voice mode.",
      });
      return;
    }

    if (!isVoiceRecognitionAvailable()) {
      set({
        voicePhase: "idle",
        lastError:
          "Live voice recognition requires the Spine Android APK (use keyboard icon in Expo Go).",
      });
      return;
    }

    set({ voicePhase: "listening" });
    const started = await startVoiceListening();
    if (!started) {
      set({
        voicePhase: "idle",
        lastError: "Could not start voice recognition.",
      });
    }
  },

  stopListening: async () => {
    await stopVoiceListening();
    if (get().voicePhase === "listening") {
      set({ voicePhase: "idle", voiceRms: 0 });
    }
  },

  cancelThinking: () => {
    set({ busy: false, voicePhase: "idle", lastError: "Cancelled." });
  },

  handleVoicePartial: (text) => {
    set({ liveTranscript: text });
  },

  handleVoiceRms: (rms) => {
    set({ voiceRms: Math.max(0, Math.min(1, (rms + 2) / 12)) });
  },

  handleVoiceError: (message) => {
    set({ voicePhase: "idle", voiceRms: 0, lastError: message });
  },

  handleVoiceFinal: async (text) => {
    const cleaned = text.trim();
    set({ liveTranscript: cleaned, voiceRms: 0 });
    if (!cleaned) {
      set({ voicePhase: "idle" });
      return;
    }

    const pendingMsg = [...get().messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.toolStatus === "pending");

    if (pendingMsg) {
      const decision = parseVoiceConfirmation(cleaned);
      if (decision === "approve") {
        await get().approvePendingTool(pendingMsg.id);
        return;
      }
      if (decision === "deny") {
        get().denyPendingTool(pendingMsg.id);
        return;
      }
    }

    await get().sendMessage(cleaned);
  },

  handleTtsDone: () => {
    const pendingMsg = [...get().messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.toolStatus === "pending");
    if (pendingMsg) {
      set({ voicePhase: "awaiting_approval" });
      if (get().open && isVoiceRecognitionAvailable()) {
        void get().startListening();
      }
      return;
    }
    if (get().voicePhase === "speaking") {
      set({ voicePhase: "idle" });
    }
  },

  speakReply: async (text) => {
    const trimmed = text.trim();
    if (!trimmed || get().muted) {
      const hasPending = get().messages.some((m) => m.toolStatus === "pending");
      set({ voicePhase: hasPending ? "awaiting_approval" : "idle" });
      return;
    }
    set({ voicePhase: "speaking" });
    const voiceId = get().config.voiceId || undefined;
    const ok = await speakText(trimmed, voiceId);
    if (ok) return;

    // Fallback to expo-speech (works in Expo Go too)
    try {
      Speech.speak(trimmed, {
        voice: voiceId,
        onDone: () => get().handleTtsDone(),
        onError: () => get().handleTtsDone(),
      });
    } catch {
      const hasPending = get().messages.some((m) => m.toolStatus === "pending");
      set({ voicePhase: hasPending ? "awaiting_approval" : "idle" });
    }
  },

  sendMessage: async (text) => {
    const trimmed = text.trim();
    if (!trimmed || get().busy) return;

    const userMsg: JarvisMessage = {
      id: makeId(),
      role: "user",
      content: trimmed,
      createdAtMs: Date.now(),
    };
    set((s) => ({
      messages: [...s.messages, userMsg],
      busy: true,
      voicePhase: "thinking",
      lastError: null,
    }));

    try {
      const history = get()
        .messages.slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));
      const intent = await callJarvisLlm(
        {
          ...get().config,
          macDaemonUrl: useMacPilotStore.getState().daemonUrl,
        },
        history,
        trimmed,
      );

      if (!intent.toolCall) {
        set((s) => ({
          busy: false,
          messages: [
            ...s.messages,
            {
              id: makeId(),
              role: "assistant",
              content: intent.reply,
              createdAtMs: Date.now(),
            },
          ],
        }));
        await get().speakReply(intent.reply);
        return;
      }

      const tierInfo = classifyJarvisToolTier(intent.toolCall);
      const shouldAutoRun =
        tierInfo.tier === 1 || (tierInfo.tier === 2 && get().config.autoApproveTier2);

      const assistantId = makeId();
      const assistantMsg: JarvisMessage = {
        id: assistantId,
        role: "assistant",
        content: intent.reply,
        createdAtMs: Date.now(),
        toolCall: intent.toolCall,
        toolTier: tierInfo.tier,
        toolTierLabel: tierInfo.label,
        toolTierReason: tierInfo.reason,
        toolStatus: shouldAutoRun ? "running" : "pending",
      };
      set((s) => ({ busy: false, messages: [...s.messages, assistantMsg] }));

      if (shouldAutoRun) {
        await get().approvePendingTool(assistantId);
      } else {
        set({ voicePhase: "awaiting_approval" });
        await get().speakReply(`${intent.reply} Say yes to approve or no to cancel.`);
      }
    } catch (error) {
      const errText =
        error instanceof Error ? error.message : "Cortex hit an error processing that.";
      set((s) => ({
        busy: false,
        lastError: errText,
        messages: [
          ...s.messages,
          {
            id: makeId(),
            role: "assistant",
            content: errText,
            createdAtMs: Date.now(),
          },
        ],
      }));
      await get().speakReply(errText);
    }
  },

  approvePendingTool: async (messageId) => {
    const msg = get().messages.find((m) => m.id === messageId);
    if (!msg?.toolCall) return;

    set((s) => ({
      voicePhase: "thinking",
      messages: s.messages.map((m) =>
        m.id === messageId ? { ...m, toolStatus: "running" as const } : m,
      ),
    }));

    try {
      const res = await executeToolCall(msg.toolCall);
      set((s) => ({
        messages: s.messages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                toolStatus: "done" as const,
                toolOutput: res.output,
                files: res.files,
                agentTaskId: res.agentTaskId,
              }
            : m,
        ),
      }));
      await get().speakReply(res.output);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "Action failed.";
      set((s) => ({
        lastError: errMsg,
        messages: s.messages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                toolStatus: "error" as const,
                toolOutput: errMsg,
              }
            : m,
        ),
      }));
      await get().speakReply(errMsg);
    }
  },

  denyPendingTool: (messageId) => {
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === messageId
          ? { ...m, toolStatus: "denied" as const, toolOutput: "Action cancelled." }
          : m,
      ),
    }));
    void get().speakReply("Cancelled.");
  },

  appendAgentOutput: (taskId, chunk) => {
    set((s) => ({
      messages: s.messages.map((m) =>
        m.agentTaskId === taskId ? { ...m, agentOutput: `${m.agentOutput ?? ""}${chunk}` } : m,
      ),
    }));
  },

  markAgentTaskUpdated: (task) => {
    set((s) => ({
      messages: s.messages.map((m) =>
        m.agentTaskId === task.id
          ? {
              ...m,
              toolOutput: `${task.route}: ${task.status}`,
              ...(task.output && !m.agentOutput ? { agentOutput: task.output } : {}),
            }
          : m,
      ),
    }));
  },
}));

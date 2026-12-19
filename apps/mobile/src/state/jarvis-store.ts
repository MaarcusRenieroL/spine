import { formatRecurrenceLabel, toDateString } from "@spine/core";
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
  computeDefaultEndTime,
  normalizeHhmmTime,
  normalizeIsoDate,
  normalizeRecurrenceInput,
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

interface TaskSummaryItem {
  title: string;
  dueDate: string | null;
  priority: string | null;
}

function getOpenTasks(today: string): TaskSummaryItem[] {
  return useTasksStore
    .getState()
    .allTasks.filter(
      (t) => !t.deleted_at_ms && (t.payload as { status?: string }).status !== "DONE",
    )
    .map((t) => {
      const p = t.payload as {
        title?: string;
        due_date?: string | null;
        priority?: string | null;
      };
      return {
        title: (p.title ?? "Untitled task").trim() || "Untitled task",
        dueDate: p.due_date ?? null,
        priority: p.priority ?? null,
      };
    })
    .sort((a, b) => {
      const aScore = a.dueDate && a.dueDate < today ? 0 : a.dueDate === today ? 1 : 2;
      const bScore = b.dueDate && b.dueDate < today ? 0 : b.dueDate === today ? 1 : 2;
      return aScore - bScore;
    });
}

function getEventsForDate(date: string): string[] {
  return useCalendarStore
    .getState()
    .allEvents.filter(
      (e) => !e.deleted_at_ms && (e.payload as { start_date?: string }).start_date === date,
    )
    .map((e) => {
      const p = e.payload as {
        title?: string;
        start_time_hhmm?: string | null;
        is_all_day?: boolean;
      };
      const title = (p.title ?? "Untitled event").trim() || "Untitled event";
      const time = p.start_time_hhmm
        ? ` at ${p.start_time_hhmm}`
        : p.is_all_day
          ? " (all day)"
          : "";
      return `${title}${time}`;
    });
}

function getHabitsSummary(today: string): Array<{ title: string; doneToday: boolean }> {
  return useHabitsStore
    .getState()
    .allHabits.filter((h) => !h.payload.is_archived)
    .map((h) => ({
      title: (h.payload.title ?? "Untitled habit").trim() || "Untitled habit",
      doneToday: h.weekDays.some((d) => d.date === today && d.status === "COMPLETED"),
    }));
}

function formatSpokenList(items: string[], maxItems = 6): string {
  if (items.length === 0) return "";
  const shown = items.slice(0, maxItems);
  const remaining = items.length - shown.length;
  const joined =
    shown.length === 1
      ? (shown[0] ?? "")
      : shown.length === 2
        ? `${shown[0] ?? ""} and ${shown[1] ?? ""}`
        : `${shown.slice(0, -1).join(", ")}, and ${shown[shown.length - 1] ?? ""}`;
  return remaining > 0 ? `${joined}, plus ${remaining} more` : joined;
}

async function ensureSpineDataLoaded(): Promise<void> {
  const today = toDateString();
  const tasksState = useTasksStore.getState();
  const calState = useCalendarStore.getState();
  const habitsState = useHabitsStore.getState();
  const financeState = useFinanceStore.getState();

  const jobs: Promise<unknown>[] = [];
  if (tasksState.allTasks.length === 0 && !tasksState.loading) {
    jobs.push(tasksState.loadTasks());
  }
  if (calState.allEvents.length === 0 && !calState.loading) {
    jobs.push(calState.loadEvents());
  }
  if (habitsState.allHabits.length === 0 && !habitsState.loading) {
    jobs.push(habitsState.loadHabits(today));
  }
  if (financeState.accounts.length === 0 && !financeState.loading) {
    jobs.push(financeState.loadData());
  }
  if (jobs.length > 0) {
    await Promise.allSettled(jobs);
  }
}

async function buildSpineContextSnapshot(): Promise<string> {
  await ensureSpineDataLoaded();
  const today = toDateString();
  const openTasks = getOpenTasks(today);
  const todayEvents = getEventsForDate(today);
  const habits = getHabitsSummary(today);
  const accounts = useFinanceStore
    .getState()
    .accounts.map((a) => a.payload.name?.trim())
    .filter((n): n is string => Boolean(n));

  const lines: string[] = [`Today: ${today}`];
  if (openTasks.length > 0) {
    const taskLines = openTasks
      .slice(0, 12)
      .map((t) => `${t.title}${t.dueDate ? ` (due ${t.dueDate})` : ""}`);
    lines.push(`Open tasks (${openTasks.length}): ${taskLines.join("; ")}`);
  } else {
    lines.push("Open tasks: none");
  }
  if (todayEvents.length > 0) {
    lines.push(`Today's events (${todayEvents.length}): ${todayEvents.join("; ")}`);
  } else {
    lines.push("Today's events: none");
  }
  if (habits.length > 0) {
    lines.push(
      `Active habits (${habits.length}): ${habits
        .slice(0, 10)
        .map((h) => `${h.title} [${h.doneToday ? "done" : "pending"}]`)
        .join("; ")}`,
    );
  }
  if (accounts.length > 0) {
    lines.push(`Finance accounts: ${accounts.join(", ")}`);
  }
  return lines.join("\n");
}

async function executeToolCall(
  toolCall: JarvisToolCall,
): Promise<{ output: string; files?: FileEntry[]; agentTaskId?: string }> {
  switch (toolCall.tool) {
    case "spine_today_summary": {
      await ensureSpineDataLoaded();
      const today = toDateString();
      const openTasks = getOpenTasks(today);
      const todayOrOverdue = openTasks.filter((t) => t.dueDate && t.dueDate <= today);
      const events = getEventsForDate(today);
      const activeFocus = useFocusStore.getState().activeSession;
      const pendingAlerts = useAlertStore.getState().alerts.length;

      const parts: string[] = [];
      if (openTasks.length === 0) {
        parts.push("You have no open tasks");
      } else if (todayOrOverdue.length > 0) {
        const list = formatSpokenList(
          todayOrOverdue.map((t) => t.title),
          4,
        );
        parts.push(
          `You have ${todayOrOverdue.length} task${todayOrOverdue.length === 1 ? "" : "s"} due today or overdue (${list}), out of ${openTasks.length} open`,
        );
      } else {
        const list = formatSpokenList(
          openTasks.map((t) => t.title),
          4,
        );
        parts.push(
          `You have ${openTasks.length} open task${openTasks.length === 1 ? "" : "s"}: ${list}`,
        );
      }

      if (events.length > 0) {
        parts.push(
          `${events.length} calendar event${events.length === 1 ? "" : "s"} today (${formatSpokenList(events, 3)})`,
        );
      } else {
        parts.push("no calendar events today");
      }

      parts.push(`focus is ${activeFocus ? "active" : "idle"}`);
      if (pendingAlerts > 0) {
        parts.push(`${pendingAlerts} alert${pendingAlerts === 1 ? "" : "s"} pending`);
      }
      return { output: `${parts.join(", ")}.` };
    }

    case "spine_list_tasks": {
      await ensureSpineDataLoaded();
      const today = toDateString();
      const openTasks = getOpenTasks(today);
      const filter = toolCall.filter ?? "today";

      if (openTasks.length === 0) {
        return { output: "You have no open tasks right now." };
      }

      if (filter === "overdue") {
        const overdue = openTasks.filter((t) => t.dueDate && t.dueDate < today);
        if (overdue.length === 0) {
          return { output: "You have no overdue tasks." };
        }
        return {
          output: `You have ${overdue.length} overdue task${overdue.length === 1 ? "" : "s"}: ${formatSpokenList(overdue.map((t) => t.title))}.`,
        };
      }

      if (filter === "today") {
        const dueToday = openTasks.filter((t) => t.dueDate === today);
        const overdue = openTasks.filter((t) => t.dueDate && t.dueDate < today);
        if (dueToday.length > 0 && overdue.length > 0) {
          return {
            output: `For today you have ${formatSpokenList(
              dueToday.map((t) => t.title),
              4,
            )}, plus ${overdue.length} overdue: ${formatSpokenList(
              overdue.map((t) => t.title),
              3,
            )}.`,
          };
        }
        if (dueToday.length > 0) {
          return {
            output: `For today you have ${dueToday.length} task${dueToday.length === 1 ? "" : "s"}: ${formatSpokenList(dueToday.map((t) => t.title))}.`,
          };
        }
        if (overdue.length > 0) {
          return {
            output: `Nothing is due specifically today, but you have ${overdue.length} overdue task${overdue.length === 1 ? "" : "s"}: ${formatSpokenList(overdue.map((t) => t.title))}.`,
          };
        }
        return {
          output: `None are due specifically today, and you have ${openTasks.length} open task${openTasks.length === 1 ? "" : "s"}: ${formatSpokenList(openTasks.map((t) => t.title))}.`,
        };
      }

      return {
        output: `You have ${openTasks.length} open task${openTasks.length === 1 ? "" : "s"}: ${formatSpokenList(openTasks.map((t) => t.title))}.`,
      };
    }

    case "spine_list_events": {
      await ensureSpineDataLoaded();
      const targetDate = toolCall.date ?? toDateString();
      const events = getEventsForDate(targetDate);
      if (events.length === 0) {
        return { output: `You have no calendar events on ${targetDate}.` };
      }
      return {
        output: `On ${targetDate} you have ${events.length} event${events.length === 1 ? "" : "s"}: ${formatSpokenList(events)}.`,
      };
    }

    case "spine_list_habits": {
      await ensureSpineDataLoaded();
      const today = toDateString();
      const habits = getHabitsSummary(today);
      if (habits.length === 0) {
        return { output: "You have no active habits configured." };
      }
      const remaining = habits.filter((h) => !h.doneToday).map((h) => h.title);
      const done = habits.filter((h) => h.doneToday).map((h) => h.title);
      if (remaining.length === 0) {
        return {
          output: `All ${habits.length} habits are done for today: ${formatSpokenList(done)}.`,
        };
      }
      return {
        output: `You have ${remaining.length} habit${remaining.length === 1 ? "" : "s"} left today: ${formatSpokenList(remaining)}${done.length > 0 ? `, and ${done.length} already completed` : ""}.`,
      };
    }

    case "spine_create_task": {
      const priorityMap = {
        URGENT: "P1",
        HIGH: "P2",
        MEDIUM: "P3",
        LOW: "P4",
      } as const;
      const dueDate = toolCall.dueDate ? normalizeIsoDate(toolCall.dueDate) : toDateString();
      const recurrenceRule = normalizeRecurrenceInput(toolCall.recurrenceRule);
      const created = await useTasksStore.getState().createTask({
        title: toolCall.title,
        due_date: dueDate,
        priority: toolCall.priority ? priorityMap[toolCall.priority] : "P3",
        recurrence_rule: recurrenceRule,
      });
      if (!created) {
        throw new Error(useTasksStore.getState().error ?? "Failed to create task.");
      }
      const repeatSuffix =
        recurrenceRule !== "NONE" ? ` (${formatRecurrenceLabel(recurrenceRule)})` : "";
      return { output: `Created task: ${toolCall.title}${repeatSuffix}.` };
    }

    case "spine_create_calendar_event": {
      const date = normalizeIsoDate(toolCall.date);
      const startTime = normalizeHhmmTime(toolCall.startTime);
      const endTime =
        normalizeHhmmTime(toolCall.endTime) ??
        (startTime ? computeDefaultEndTime(startTime) : null);
      const recurrenceRule = normalizeRecurrenceInput(toolCall.recurrenceRule);
      const created = await useCalendarStore.getState().createEvent({
        title: toolCall.title,
        start_date: date,
        end_date: date,
        start_time_hhmm: startTime,
        end_time_hhmm: endTime,
        is_all_day: !startTime,
        recurrence_rule: recurrenceRule,
        description_md: toolCall.notes ?? null,
      });
      if (!created) {
        throw new Error(useCalendarStore.getState().error ?? "Failed to create calendar event.");
      }
      const repeatSuffix =
        recurrenceRule !== "NONE" ? ` repeating ${formatRecurrenceLabel(recurrenceRule)}` : "";
      if (!startTime) {
        return {
          output: `Added "${toolCall.title}" to your Spine Calendar for ${date}${repeatSuffix}. What time should I set for it?`,
        };
      }
      return {
        output: `Scheduled "${toolCall.title}" in your Spine Calendar on ${date} at ${startTime}${repeatSuffix}.`,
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

    await ensureSpineDataLoaded();
    const openTasks = getOpenTasks(today);
    const todayEvents = getEventsForDate(today);
    const activeHabits = getHabitsSummary(today).length;

    const topTasks =
      openTasks.length > 0
        ? ` including ${formatSpokenList(
            openTasks.map((t) => t.title),
            3,
          )}`
        : "";
    const topEvents = todayEvents.length > 0 ? ` (${formatSpokenList(todayEvents, 2)})` : "";
    const briefingText = `Good morning! You have ${openTasks.length} open tasks${topTasks}, ${todayEvents.length} calendar events today${topEvents}, and ${activeHabits} habits to track. Anything you want to update or schedule first?`;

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
        .map((m) => ({
          role: m.role,
          content: m.toolOutput ? `${m.content} (${m.toolOutput})` : m.content,
        }));
      const spineContext = await buildSpineContextSnapshot();
      const intent = await callJarvisLlm(
        {
          ...get().config,
          macDaemonUrl: useMacPilotStore.getState().daemonUrl,
          spineContext,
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

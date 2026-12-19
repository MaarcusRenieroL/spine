import { serializeRecurrenceRule } from "@spine/core";
import { type RecurrenceRule, type RecurrenceUnit, isValidRecurrenceRule } from "@spine/types";
import { z } from "zod";

export const MacDesktopActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("get_frontmost_app") }),
  z.object({ kind: z.literal("list_running_apps") }),
  z.object({ kind: z.literal("get_clipboard") }),
  z.object({ kind: z.literal("get_volume") }),
  z.object({ kind: z.literal("get_screen_context") }),
  z.object({ kind: z.literal("open_app"), appName: z.string().trim().min(1).max(120) }),
  z.object({
    kind: z.literal("open_url"),
    url: z
      .string()
      .trim()
      .url()
      .refine((v) => /^https?:\/\//i.test(v), "Only http(s) URLs are supported"),
  }),
  z.object({
    kind: z.literal("set_volume"),
    level: z.number().int().min(0).max(100).optional(),
    muted: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("set_clipboard"), text: z.string().max(10_000) }),
  z.object({
    kind: z.literal("media_control"),
    action: z.enum(["play_pause", "next", "previous"]),
  }),
  z.object({
    kind: z.literal("run_shortcut"),
    name: z.string().trim().min(1).max(120),
    input: z.string().max(2000).optional(),
  }),
  z.object({ kind: z.literal("type_text"), text: z.string().min(1).max(1000) }),
  z.object({
    kind: z.literal("press_key"),
    key: z.string().trim().min(1).max(40),
    modifiers: z.array(z.enum(["command", "shift", "option", "control"])).optional(),
  }),
  z.object({
    kind: z.literal("notify"),
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(500),
  }),
  z.object({ kind: z.literal("run_applescript"), script: z.string().trim().min(1).max(5000) }),
]);

export type MacDesktopAction = z.infer<typeof MacDesktopActionSchema>;

export const JarvisToolCallSchema = z.discriminatedUnion("tool", [
  z.object({ tool: z.literal("spine_today_summary") }),
  z.object({
    tool: z.literal("spine_list_tasks"),
    filter: z.enum(["today", "overdue", "all"]).optional(),
  }),
  z.object({
    tool: z.literal("spine_list_events"),
    date: z.string().optional(),
  }),
  z.object({ tool: z.literal("spine_list_habits") }),
  z.object({
    tool: z.literal("spine_create_task"),
    title: z.string().trim().min(1).max(200),
    dueDate: z.string().optional(),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
    recurrenceRule: z.string().optional(),
  }),
  z.object({
    tool: z.literal("spine_log_expense"),
    amountInr: z.number().positive(),
    description: z.string().trim().min(1).max(200),
    category: z.string().trim().min(1).max(80).optional(),
    accountName: z.string().trim().min(1).max(80).optional(),
  }),
  z.object({
    tool: z.literal("spine_create_calendar_event"),
    title: z.string().trim().min(1).max(200),
    date: z.string().optional(),
    startTime: z.string().optional(),
    endTime: z.string().optional(),
    notes: z.string().max(1000).optional(),
    recurrenceRule: z.string().optional(),
  }),
  z.object({
    tool: z.literal("spine_create_note"),
    title: z.string().trim().min(1).max(200),
    body: z.string().max(5000).default(""),
  }),
  z.object({
    tool: z.literal("spine_checkin_habit"),
    habitName: z.string().trim().min(1).max(140),
  }),
  z.object({
    tool: z.literal("spine_log_water"),
    amountMl: z.number().int().min(50).max(5000).default(250),
  }),
  z.object({
    tool: z.literal("spine_start_focus"),
    durationMinutes: z.number().int().min(5).max(180).default(25),
    label: z.string().trim().max(120).optional(),
  }),
  z.object({
    tool: z.literal("spine_capture_inbox"),
    text: z.string().trim().min(1).max(2000),
  }),
  z.object({
    tool: z.literal("spine_create_automation"),
    title: z.string().trim().min(1).max(140),
    triggerHour: z.number().int().min(0).max(23).optional(),
    triggerMinute: z.number().int().min(0).max(59).optional(),
    message: z.string().trim().max(300).optional(),
  }),
  z.object({
    tool: z.literal("mac_delegate_agent"),
    prompt: z.string().trim().min(1).max(4000),
    agent: z.enum(["agy", "opencode", "gemini", "ollama"]).optional(),
    projectId: z.string().trim().optional(),
  }),
  z.object({
    tool: z.literal("mac_desktop_action"),
    action: MacDesktopActionSchema,
  }),
  z.object({
    tool: z.literal("mac_search_files"),
    query: z.string().trim().min(1).max(200),
  }),
  z.object({
    tool: z.literal("mac_run_shell"),
    command: z.string().trim().min(1).max(2000),
    projectId: z.string().trim().optional(),
  }),
]);

export type JarvisToolCall = z.infer<typeof JarvisToolCallSchema>;

export type JarvisTier = 1 | 2 | 3;

export interface JarvisTierClassification {
  tier: JarvisTier;
  label: string;
  reason: string;
}

export function classifyJarvisToolTier(toolCall: JarvisToolCall): JarvisTierClassification {
  switch (toolCall.tool) {
    case "spine_today_summary":
    case "spine_list_tasks":
    case "spine_list_events":
    case "spine_list_habits":
      return {
        tier: 1,
        label: "Tier 1 · Read-Only",
        reason: "Reads your local Spine tasks, events, or habits.",
      };

    case "mac_search_files":
      return {
        tier: 1,
        label: "Tier 1 · Read-Only",
        reason: `Searches Mac files matching "${toolCall.query}".`,
      };

    case "mac_desktop_action": {
      const kind = toolCall.action.kind;
      if (
        kind === "get_frontmost_app" ||
        kind === "list_running_apps" ||
        kind === "get_clipboard" ||
        kind === "get_volume" ||
        kind === "get_screen_context"
      ) {
        return {
          tier: 1,
          label: "Tier 1 · Read-Only",
          reason: `Inspects Mac state (${kind}).`,
        };
      }
      if (kind === "run_applescript") {
        return {
          tier: 3,
          label: "Tier 3 · High Impact",
          reason: "Executes arbitrary AppleScript on your Mac.",
        };
      }
      return {
        tier: 2,
        label: "Tier 2 · Mac Action",
        reason: `Performs desktop action (${kind}) on your Mac.`,
      };
    }

    case "mac_run_shell":
      return {
        tier: 3,
        label: "Tier 3 · Shell Command",
        reason: "Executes a command directly on your Mac.",
      };

    case "mac_delegate_agent":
      return {
        tier: 2,
        label: "Tier 2 · Coding Agent",
        reason: "Delegates task to a Mac coding agent and streams output.",
      };

    default:
      return {
        tier: 2,
        label: "Tier 2 · Spine Write",
        reason: `Updates local Spine data (${toolCall.tool}).`,
      };
  }
}

export interface JarvisParsedIntent {
  reply: string;
  toolCall?: JarvisToolCall;
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function normalizeIsoDate(raw?: string | null, now = new Date()): string {
  const trimmed = raw?.trim() ?? "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const lower = trimmed.toLowerCase();
  if (!lower || lower === "today") return formatLocalDate(now);
  if (lower === "tomorrow") {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return formatLocalDate(d);
  }
  const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const targetDay = weekdays.indexOf(lower);
  if (targetDay !== -1) {
    const diff = (targetDay - now.getDay() + 7) % 7 || 7;
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
    return formatLocalDate(d);
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return formatLocalDate(new Date(parsed));
  }
  return formatLocalDate(now);
}

export function normalizeHhmmTime(raw?: string | null): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return null;

  const match12 = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(trimmed);
  if (match12?.[1] && match12[3]) {
    let hour = Number(match12[1]);
    const minute = match12[2] ? Number(match12[2]) : 0;
    const meridiem = match12[3].toLowerCase();
    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
    if (meridiem === "am") {
      if (hour === 12) hour = 0;
    } else if (hour !== 12) {
      hour += 12;
    }
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }

  const match24 = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  if (match24?.[1] && match24[2]) {
    const hour = Number(match24[1]);
    const minute = Number(match24[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }

  return null;
}

export function computeDefaultEndTime(startHhmm: string): string {
  const normalized = normalizeHhmmTime(startHhmm);
  if (!normalized) return "10:00";
  const [hStr, mStr] = normalized.split(":");
  const totalMins = Math.min(23 * 60 + 59, Number(hStr) * 60 + Number(mStr) + 60);
  const endHour = Math.floor(totalMins / 60);
  const endMin = totalMins % 60;
  return `${String(endHour).padStart(2, "0")}:${String(endMin).padStart(2, "0")}`;
}

export function normalizeRecurrenceInput(raw?: string | null): RecurrenceRule {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return "NONE";
  const upper = trimmed.toUpperCase();
  if (isValidRecurrenceRule(upper)) return upper;

  const lower = trimmed.toLowerCase();
  if (lower === "daily" || lower === "every day") return "DAILY";
  if (lower === "weekdays" || lower === "every weekday") return "WEEKDAYS";
  if (lower === "weekly" || lower === "every week") return "WEEKLY";
  if (lower === "monthly" || lower === "every month") return "MONTHLY";
  if (lower === "yearly" || lower === "every year" || lower === "annually") return "YEARLY";

  const everyMatch = /\bevery\s+([1-9]\d{0,2})\s+(days?|weeks?|months?|years?)\b/i.exec(lower);
  if (everyMatch?.[1] && everyMatch[2]) {
    const interval = Math.max(1, Math.min(365, Number(everyMatch[1])));
    const unitRaw = everyMatch[2].toUpperCase();
    const unit = (unitRaw.endsWith("S") ? unitRaw : `${unitRaw}S`) as RecurrenceUnit;
    return serializeRecurrenceRule({ interval, unit });
  }

  const monthDayMatch =
    /\b(?:monthly|every\s+month)\s+(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(lower) ??
    /\bevery\s+(\d{1,2})(?:st|nd|rd|th)\s+of\s+(?:the\s+|every\s+)?month\b/i.exec(lower);
  if (monthDayMatch?.[1]) {
    const day = Number(monthDayMatch[1]);
    if (day >= 1 && day <= 31) {
      return serializeRecurrenceRule({ interval: 1, unit: "MONTHS", monthDay: day });
    }
  }

  return "NONE";
}

function extractOfflineCalendarDetails(rawText: string): {
  title: string;
  date?: string;
  startTime?: string;
  recurrenceRule?: RecurrenceRule;
} {
  let working = rawText.trim();
  let date: string | undefined;
  let startTime: string | undefined;
  let recurrenceRule: RecurrenceRule | undefined;

  const everyMatch = /\bevery\s+([1-9]\d{0,2})\s+(days?|weeks?|months?|years?)\b/i.exec(working);
  if (everyMatch?.[0]) {
    const parsed = normalizeRecurrenceInput(everyMatch[0]);
    if (parsed !== "NONE") {
      recurrenceRule = parsed;
      working = working.replace(everyMatch[0], " ");
    }
  } else {
    const presetMatch =
      /\b(daily|every day|weekdays|weekly|every week|monthly|every month|yearly|every year)\b/i.exec(
        working,
      );
    if (presetMatch?.[0]) {
      const parsed = normalizeRecurrenceInput(presetMatch[0]);
      if (parsed !== "NONE") {
        recurrenceRule = parsed;
        working = working.replace(presetMatch[0], " ");
      }
    }
  }

  const timeMatch = /\bat\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2})\b/i.exec(working);
  if (timeMatch?.[1]) {
    const normalized = normalizeHhmmTime(timeMatch[1]);
    if (normalized) {
      startTime = normalized;
      working = working.replace(timeMatch[0], " ");
    }
  }

  if (/\btomorrow\b/i.test(working)) {
    date = normalizeIsoDate("tomorrow");
    working = working.replace(/\btomorrow\b/gi, " ");
  } else if (/\btoday\b/i.test(working)) {
    date = normalizeIsoDate("today");
    working = working.replace(/\btoday\b/gi, " ");
  }

  const title = working.replace(/\s+/g, " ").replace(/^[-:,\s]+|[-:,\s]+$/g, "");
  return {
    title: title || rawText.trim(),
    ...(date ? { date } : {}),
    ...(startTime ? { startTime } : {}),
    ...(recurrenceRule ? { recurrenceRule } : {}),
  };
}

export function parseOfflineJarvisIntent(rawInput: string): JarvisParsedIntent {
  const input = rawInput.trim();
  const lower = input.toLowerCase();

  if (
    /\b(tasks?|to-?dos?)\b/i.test(lower) &&
    /\b(what|which|list|show|do i have|my|pending|open|overdue|today)\b/i.test(lower) &&
    !/\b(add|create|new|make|remind)\b/i.test(lower) &&
    !/\bmac\b/i.test(lower)
  ) {
    const filter = /\boverdue\b/i.test(lower)
      ? "overdue"
      : /\btoday\b/i.test(lower)
        ? "today"
        : "all";
    return {
      reply: "Checking your Spine tasks.",
      toolCall: { tool: "spine_list_tasks", filter },
    };
  }

  if (
    /\b(calendar|events?|meetings?|appointments?|schedule)\b/i.test(lower) &&
    /\b(what|which|list|show|do i have|my|today|agenda)\b/i.test(lower) &&
    !/\b(add|create|schedule a|book)\b/i.test(lower) &&
    !/\bmac\b/i.test(lower)
  ) {
    return {
      reply: "Checking your Spine Calendar.",
      toolCall: { tool: "spine_list_events" },
    };
  }

  if (
    /\bhabits?\b/i.test(lower) &&
    /\b(what|which|list|show|do i have|my|pending|today|remaining)\b/i.test(lower) &&
    !/\b(check\s*in|done|complete|log|add|create)\b/i.test(lower) &&
    !/\bmac\b/i.test(lower)
  ) {
    return {
      reply: "Checking your Spine habits.",
      toolCall: { tool: "spine_list_habits" },
    };
  }

  if (
    /\b(today|summary|briefing|status|what do i have)\b/i.test(lower) &&
    !/\bmac\b/i.test(lower)
  ) {
    return {
      reply: "Pulling up your Spine summary for today.",
      toolCall: { tool: "spine_today_summary" },
    };
  }

  const focusMatch = /\b(?:start\s+)?focus(?:\s+for)?\s+(\d{1,3})\s*(?:m|min|minutes?)?\b/i.exec(
    lower,
  );
  if (focusMatch || /\bstart\s+(?:deep\s+)?focus\b/i.test(lower)) {
    const mins = focusMatch?.[1] ? Math.min(180, Math.max(5, Number(focusMatch[1]))) : 25;
    return {
      reply: `Starting a ${mins}-minute deep focus session.`,
      toolCall: { tool: "spine_start_focus", durationMinutes: mins },
    };
  }

  const waterMatch = /\b(?:log|add|drink)\s+(\d{2,4})\s*ml\s*(?:of\s+)?water\b/i.exec(lower);
  if (waterMatch || /\b(?:log|drink)\s+water\b/i.test(lower)) {
    const ml = waterMatch?.[1] ? Math.min(5000, Math.max(50, Number(waterMatch[1]))) : 250;
    return {
      reply: `Logging ${ml} ml of water in Health.`,
      toolCall: { tool: "spine_log_water", amountMl: ml },
    };
  }

  const expenseMatch =
    /\b(?:spent|expense|paid|log)\s+(?:₹|rs\.?|inr\s*)?(\d+(?:\.\d{1,2})?)\s+(?:on|for)\s+(.+)/i.exec(
      input,
    );
  if (expenseMatch?.[1] && expenseMatch[2]) {
    const amountInr = Number(expenseMatch[1]);
    const description = expenseMatch[2].trim();
    if (Number.isFinite(amountInr) && amountInr > 0 && description) {
      return {
        reply: `Logging ₹${amountInr} expense for "${description}".`,
        toolCall: { tool: "spine_log_expense", amountInr, description },
      };
    }
  }

  const openAppMatch = /\bopen\s+([a-z0-9 ._-]+?)\s+on\s+(?:my\s+)?mac\b/i.exec(input);
  if (openAppMatch?.[1]) {
    const appName = openAppMatch[1].trim();
    return {
      reply: `Opening ${appName} on your Mac.`,
      toolCall: {
        tool: "mac_desktop_action",
        action: { kind: "open_app", appName },
      },
    };
  }

  if (/\b(?:what(?:'s| is)\s+open|frontmost\s+app|active\s+app)\b.*\bmac\b/i.test(lower)) {
    return {
      reply: "Checking the active app on your Mac.",
      toolCall: {
        tool: "mac_desktop_action",
        action: { kind: "get_frontmost_app" },
      },
    };
  }

  const fileSearchMatch =
    /\b(?:find|search|locate)\s+(?:files?\s+(?:named|matching|for)?\s*)?(.+?)\s+(?:on\s+(?:my\s+)?mac|in\s+(?:my\s+)?files)\b/i.exec(
      input,
    );
  if (fileSearchMatch?.[1]) {
    const query = fileSearchMatch[1].trim();
    return {
      reply: `Searching your Mac files for ${query}.`,
      toolCall: { tool: "mac_search_files", query },
    };
  }

  const autoMatch = /\b(?:create|set up|add)\s+(?:an?\s+)?automation(?:\s+to|\s+for)?\s+(.+)/i.exec(
    input,
  );
  if (autoMatch?.[1]) {
    const title = autoMatch[1].trim();
    return {
      reply: `Creating an offline automation rule: "${title}".`,
      toolCall: {
        tool: "spine_create_automation",
        title,
        message: title,
      },
    };
  }

  const calMatch =
    /\b(?:create|add|schedule|book)\s+(?:a\s+)?(?:calendar\s+)?(?:event|meeting|appointment)(?:\s+(?:called|named|for|about|to))?\s+(.+)/i.exec(
      input,
    );
  const calToMatch =
    /\b(?:add|put|schedule)\s+(.+?)\s+(?:on|to|in)\s+(?:my\s+)?calendar(?:\s+(.*))?$/i.exec(input);
  const calRaw =
    calMatch?.[1] ?? (calToMatch?.[1] ? `${calToMatch[1]} ${calToMatch[2] ?? ""}` : "");
  if (calRaw && !/\bon\s+(?:my\s+)?mac\b/i.test(lower)) {
    const details = extractOfflineCalendarDetails(calRaw);
    return {
      reply: details.startTime
        ? `Scheduling "${details.title}" in your Spine Calendar at ${details.startTime}.`
        : `Scheduling "${details.title}" in your Spine Calendar.`,
      toolCall: {
        tool: "spine_create_calendar_event",
        title: details.title,
        ...(details.date ? { date: details.date } : {}),
        ...(details.startTime ? { startTime: details.startTime } : {}),
        ...(details.recurrenceRule ? { recurrenceRule: details.recurrenceRule } : {}),
      },
    };
  }

  const habitMatch = /\b(?:check\s*in|complete|log)\s+(?:habit\s+)?(.+)/i.exec(input);
  if (habitMatch?.[1] && /\bhabit\b/i.test(lower)) {
    const habitName = habitMatch[1].replace(/\bhabit\b/gi, "").trim();
    if (habitName) {
      return {
        reply: `Checking in your "${habitName}" habit.`,
        toolCall: { tool: "spine_checkin_habit", habitName },
      };
    }
  }

  const taskMatch = /\b(?:add|create)\s+(?:a\s+)?task(?:\s+to)?\s+(.+)/i.exec(input);
  if (taskMatch?.[1]) {
    const title = taskMatch[1].trim();
    return {
      reply: `Adding task: "${title}".`,
      toolCall: { tool: "spine_create_task", title },
    };
  }

  const agentMatch = /\b(?:ask|tell|run)\s+(?:mac\s+)?agent\s*(?:to|:)?\s+(.+)/i.exec(input);
  if (agentMatch?.[1]) {
    const prompt = agentMatch[1].trim();
    return {
      reply: "Sending that to your Mac coding agent and streaming output here.",
      toolCall: { tool: "mac_delegate_agent", prompt },
    };
  }

  const shellMatch = /\brun\s+(?:shell\s+)?command\s*(?:on\s+mac)?\s*[:`]\s*(.+)`?/i.exec(input);
  if (shellMatch?.[1]) {
    const command = shellMatch[1].trim().replace(/`$/, "");
    return {
      reply: `Preparing shell command on your Mac: \`${command}\``,
      toolCall: { tool: "mac_run_shell", command },
    };
  }

  return {
    reply:
      'I can help offline with Spine ("today summary", "start focus 25m", "log 250ml water", "spent 240 on coffee", "add task ...") or control your Mac ("open Cursor on mac", "find notes on mac", "ask agent to ..."). Add an NVIDIA NIM API key or Ollama URL in Jarvis Settings for full natural-language reasoning.',
  };
}

export function shouldTriggerMorningBriefing(now: Date, lastBriefingDate: string | null): boolean {
  const hour = now.getHours();
  if (hour < 5 || hour >= 12) return false;
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const today = `${year}-${month}-${day}`;
  return lastBriefingDate !== today;
}

export function parseVoiceConfirmation(transcript: string): "approve" | "deny" | null {
  const normalized = transcript.trim().toLowerCase();
  if (!normalized) return null;
  if (
    /^(yes|yeah|yep|yup|sure|approve|approved|confirm|go ahead|do it|run it|ok|okay)\b/.test(
      normalized,
    )
  ) {
    return "approve";
  }
  if (/^(no|nope|nah|cancel|deny|denied|stop|don't|dont|abort|never mind)\b/.test(normalized)) {
    return "deny";
  }
  return null;
}

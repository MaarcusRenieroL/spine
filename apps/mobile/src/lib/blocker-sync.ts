import {
  type BlockerSummary,
  HYDRATION_ACTION_TYPE,
  type LocalEntityRecord,
  SAFETY_WHITELIST_PACKAGES,
  type XpSummary,
  computeHydrationDeadlineMs,
  expandOccurrencesForRange,
  getAppUnlockPassPayload,
  getBlockerRulePayload,
  getFocusSessionPayload,
  getHabitPayload,
  getTaskPayload,
  isSafetyWhitelisted,
  toDateString,
} from "@spine/core";
import type { BlockingAlertRecord } from "@spine/types";
import {
  type NativeBlockerPolicy,
  type NativeScheduledHardBlock,
  type NativeUnlockPass,
  syncBlockerPolicy,
} from "../../modules/spine-blocker";

const INR_PATTERN = /(₹|rs\.?|inr)\s*[\d,]+(\.\d+)?/gi;

function sanitizeTitle(rawText: string, fallback: string): string {
  const cleaned = rawText.replace(INR_PATTERN, "[redacted]").replace(/\s+/g, " ").trim();
  if (!cleaned) return fallback;
  return cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned;
}

const DEFAULT_ADULT_DOMAINS = [
  "pornhub.com",
  "xvideos.com",
  "xnxx.com",
  "xhamster.com",
  "redtube.com",
  "youporn.com",
  "tube8.com",
  "spankbang.com",
  "eporner.com",
  "hqporner.com",
  "txxx.com",
  "beeg.com",
  "tnaflix.com",
  "sunporno.com",
  "drtuber.com",
  "nuvid.com",
  "keezmovies.com",
  "extremetube.com",
  "slutload.com",
  "porntrex.com",
  "xnxx.tv",
  "xhamster.desi",
  "xhamster2.com",
  "pornhub.org",
  "youjizz.com",
  "motherless.com",
  "brazzers.com",
  "bangbros.com",
  "naughtyamerica.com",
  "realitykings.com",
  "chaturbate.com",
  "stripchat.com",
  "bongacams.com",
  "cam4.com",
  "livejasmin.com",
  "myfreecams.com",
  "onlyfans.com",
  "rule34.xxx",
  "nhentai.net",
  "hanime.tv",
];

function parseLocalDateTimeMs(dateStr: string, hhmm: string | null): number | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!dateMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  let hour = 23;
  let minute = 59;
  if (hhmm) {
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
    if (!timeMatch) return null;
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2]);
    if (hour > 23 || minute > 59) return null;
  }
  const d = new Date(year, month - 1, day, hour, minute, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function deepLinkForAlert(alert: BlockingAlertRecord): string {
  if (alert.required_action_type === HYDRATION_ACTION_TYPE) {
    return "spine://modules/health";
  }
  switch (alert.required_entity_type) {
    case "habit":
    case "habit_checkin":
      return "spine://modules/habits";
    case "task":
      return "spine://modules/tasks";
    case "calendar_event":
      return "spine://modules/calendar";
    case "hydration_log":
      return "spine://modules/health";
    default:
      return "spine://automations";
  }
}

export interface BlockerSyncHabitInput {
  id: string;
  title: string;
  cutoff_time_hhmm: string | null;
  blocking_alert_enabled: boolean;
  is_archived: boolean;
  isCompletedToday: boolean;
}

export interface BlockerSyncTaskInput {
  id: string;
  title: string;
  due_date: string | null;
  due_time_hhmm: string | null;
  status: string;
  is_blocking_task: boolean;
}

export interface BlockerSyncEventInput {
  eventId: string;
  title: string;
  start_date: string;
  start_time_hhmm: string | null;
  is_all_day: boolean;
  is_cancelled: boolean;
  is_blocking_reminder: boolean;
  reminder_mins_before: number | null;
}

export interface BlockerSyncInput {
  blocker: BlockerSummary | null;
  activeHardBlock: BlockingAlertRecord | null;
  activeFocusSession: LocalEntityRecord | null;
  alerts?: BlockingAlertRecord[];
  hydration?: {
    enabled: boolean;
    enabledAtMs: number | null;
    latestLogMs: number | null;
  };
  habits?: BlockerSyncHabitInput[];
  tasks?: BlockerSyncTaskInput[];
  events?: BlockerSyncEventInput[];
  xpSummary?: XpSummary | null;
  nowMs?: number;
}

/**
 * Projects Spine's Blocking Alert, Focus Session, App Blocker rules, and
 * upcoming time-based Action Gate deadlines into the native OS enforcement policy.
 * Always preserves the Safety Whitelist.
 */
export function buildNativeBlockerPolicy(input: BlockerSyncInput): NativeBlockerPolicy {
  const nowMs = input.nowMs ?? Date.now();
  const blocker = input.blocker;
  const allowRule = blocker?.allowlistRule ? getBlockerRulePayload(blocker.allowlistRule) : null;
  const reelsRule = blocker?.reelsRule ? getBlockerRulePayload(blocker.reelsRule) : null;
  const nsfwRule = blocker?.nsfwRule ? getBlockerRulePayload(blocker.nsfwRule) : null;

  const focusPayload = input.activeFocusSession
    ? getFocusSessionPayload(input.activeFocusSession)
    : null;
  const strictFocusActive =
    focusPayload !== null &&
    (focusPayload.status === "RUNNING" || focusPayload.status === "PAUSED") &&
    focusPayload.strict_lock;

  const hardBlockActive =
    input.activeHardBlock !== null && input.activeHardBlock.status === "ACTIVE";

  const customAllowed = (allowRule?.allowed_apps ?? [])
    .map((pkg) => pkg.trim().toLowerCase())
    .filter(Boolean);
  const safetyPackages = Array.isArray(SAFETY_WHITELIST_PACKAGES) ? SAFETY_WHITELIST_PACKAGES : [];
  const allowedPackages = Array.from(
    new Set([...safetyPackages.map((p) => p.toLowerCase()), "com.spine.app", ...customAllowed]),
  );

  const safeCheck = typeof isSafetyWhitelisted === "function" ? isSafetyWhitelisted : () => false;
  const appLimits = (blocker?.appLimits ?? [])
    .map((record) => getBlockerRulePayload(record))
    .filter((p) => p.is_enabled && p.package_or_domain && (p.daily_cap_mins ?? 0) > 0)
    .filter((p) => !safeCheck(p.package_or_domain ?? ""))
    .map((p) => ({
      packageOrDomain: (p.package_or_domain ?? "").trim().toLowerCase(),
      dailyCapMins: p.daily_cap_mins ?? 0,
    }));

  const nsfwEnabled = nsfwRule?.is_enabled ?? false;
  const nsfwKeywords = nsfwEnabled
    ? (nsfwRule?.nsfw_keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean)
    : [];

  const scheduledMap = new Map<string, NativeScheduledHardBlock>();
  const addScheduled = (entry: NativeScheduledHardBlock) => {
    if (!entry.id || !Number.isFinite(entry.triggerAtMs) || entry.triggerAtMs <= 0) return;
    if (!scheduledMap.has(entry.id)) {
      scheduledMap.set(entry.id, entry);
    }
  };

  const alerts = input.alerts ?? [];
  for (const alert of alerts) {
    if (
      alert.severity === "HARD_BLOCK" &&
      alert.status === "SNOOZED" &&
      typeof alert.snoozed_until_ms === "number"
    ) {
      addScheduled({
        id: `alert:${alert.id}`,
        title: sanitizeTitle(alert.title, "Action Gate"),
        triggerAtMs: alert.snoozed_until_ms,
        deepLink: deepLinkForAlert(alert),
      });
    }
  }

  const hasOpenHydrationAlert =
    (input.activeHardBlock?.required_action_type === HYDRATION_ACTION_TYPE &&
      input.activeHardBlock.status === "ACTIVE") ||
    alerts.some(
      (a) =>
        a.required_action_type === HYDRATION_ACTION_TYPE &&
        (a.status === "ACTIVE" || a.status === "SNOOZED"),
    );

  if (input.hydration?.enabled && !hasOpenHydrationAlert) {
    const deadlineMs = computeHydrationDeadlineMs({
      enabled: true,
      enabledAtMs: input.hydration.enabledAtMs,
      latestLogMs: input.hydration.latestLogMs,
      nowMs,
    });
    if (deadlineMs !== null) {
      addScheduled({
        id: "hydration-3h",
        title: "Hydration Check — Log Water",
        triggerAtMs: deadlineMs,
        deepLink: "spine://modules/health",
      });
    }
  }

  const todayStr = toDateString(nowMs);
  const horizon24hMs = nowMs + 24 * 60 * 60 * 1000;
  const horizon48hMs = nowMs + 48 * 60 * 60 * 1000;

  for (const habit of input.habits ?? []) {
    if (!habit.blocking_alert_enabled || habit.is_archived || habit.isCompletedToday) continue;
    if (!habit.cutoff_time_hhmm) continue;
    const triggerAtMs = parseLocalDateTimeMs(todayStr, habit.cutoff_time_hhmm);
    if (triggerAtMs === null || triggerAtMs > horizon24hMs) continue;
    addScheduled({
      id: `habit:${habit.id}`,
      title: sanitizeTitle(`Habit Cutoff: ${habit.title}`, "Habit Cutoff"),
      triggerAtMs,
      deepLink: "spine://modules/habits",
    });
  }

  for (const task of input.tasks ?? []) {
    if (!task.is_blocking_task || task.status === "DONE" || task.status === "CANCELLED") continue;
    if (!task.due_date) continue;
    const triggerAtMs = parseLocalDateTimeMs(task.due_date, task.due_time_hhmm);
    if (triggerAtMs === null || triggerAtMs > horizon48hMs) continue;
    addScheduled({
      id: `task:${task.id}`,
      title: sanitizeTitle(`Blocking Task: ${task.title}`, "Blocking Task"),
      triggerAtMs,
      deepLink: "spine://modules/tasks",
    });
  }

  for (const ev of input.events ?? []) {
    if (!ev.is_blocking_reminder || ev.is_all_day || ev.is_cancelled || !ev.start_time_hhmm) {
      continue;
    }
    const startMs = parseLocalDateTimeMs(ev.start_date, ev.start_time_hhmm);
    if (startMs === null) continue;
    const reminderMins = ev.reminder_mins_before ?? 15;
    const triggerAtMs = startMs - reminderMins * 60_000;
    if (triggerAtMs > horizon24hMs || nowMs > startMs + 30 * 60_000) continue;
    addScheduled({
      id: `event:${ev.eventId}:${ev.start_date}`,
      title: sanitizeTitle(`Calendar Reminder: ${ev.title}`, "Calendar Reminder"),
      triggerAtMs,
      deepLink: "spine://modules/calendar",
    });
  }

  const scheduledHardBlocks = Array.from(scheduledMap.values())
    .sort((a, b) => a.triggerAtMs - b.triggerAtMs)
    .slice(0, 32);

  const activeUnlockPasses: NativeUnlockPass[] = (input.xpSummary?.activePasses ?? [])
    .map((rec) => getAppUnlockPassPayload(rec))
    .filter((p) => p.status === "ACTIVE" && p.expires_at_ms > nowMs)
    .map((p) => ({
      packageName: p.package_name.trim().toLowerCase(),
      appLabel: p.app_label,
      expiresAtMs: p.expires_at_ms,
    }));

  return {
    hardBlockActive,
    hardBlockTitle:
      hardBlockActive && input.activeHardBlock
        ? sanitizeTitle(input.activeHardBlock.title, "Action Gate")
        : null,
    hardBlockDeepLink:
      hardBlockActive && input.activeHardBlock ? deepLinkForAlert(input.activeHardBlock) : null,
    scheduledHardBlocks,
    fullPhoneLockdown: Boolean(blocker?.isLockdownActiveNow),
    lockdownUntilMs: blocker?.lockdownUntilMs ?? null,
    lockdownScheduleStartHHMM: blocker?.lockdownScheduleStartHHMM ?? null,
    lockdownScheduleEndHHMM: blocker?.lockdownScheduleEndHHMM ?? null,
    activeUnlockPasses,
    availableXp: input.xpSummary?.availableXp ?? 0,
    todayXp: input.xpSummary?.todayXp ?? 0,
    level: input.xpSummary?.levelInfo.level ?? 1,
    rankTitle: input.xpSummary?.levelInfo.rankTitle ?? "Initiate",
    strictFocusActive,
    allowlistEnabled: allowRule?.is_enabled ?? false,
    allowedPackages,
    graceExhausted: (blocker?.remainingGraceMins ?? 1) <= 0,
    earnToUnlockBlocked: Boolean(blocker?.earnToUnlockEnabled) && !blocker?.earnToUnlockSatisfied,
    appLimits,
    reelsBlockerEnabled: reelsRule?.is_enabled ?? false,
    nsfwBlockerEnabled: nsfwEnabled,
    nsfwKeywords,
    blockedDomains: nsfwEnabled ? DEFAULT_ADULT_DOMAINS : [],
    antiTamperLockUntilMs: blocker?.antiTamperLockUntilMs ?? null,
    updatedAtMs: nowMs,
  };
}

export async function syncBlockerToNative(): Promise<void> {
  const [
    { useFocusStore },
    { useAlertStore },
    { useHealthStore },
    { useHabitsStore },
    { useTasksStore },
    { useCalendarStore },
    { useXpStore },
  ] = await Promise.all([
    import("../state/focus-store"),
    import("../state/alert-store"),
    import("../state/health-store"),
    import("../state/habits-store"),
    import("../state/tasks-store"),
    import("../state/calendar-store"),
    import("../state/xp-store"),
  ]);

  const nowMs = Date.now();
  const todayStr = toDateString(nowMs);
  const focusState = useFocusStore.getState();
  const alertState = useAlertStore.getState();
  const healthState = useHealthStore.getState();
  const habitsState = useHabitsStore.getState();
  const tasksState = useTasksStore.getState();
  const calendarState = useCalendarStore.getState();
  const xpState = useXpStore.getState();

  const latestLogMs = healthState.hydrationLogs[0]?.payload.logged_at_ms ?? null;

  const habits: BlockerSyncHabitInput[] = habitsState.routineView.groups
    .flatMap((g) => g.items)
    .filter((item) => item.isScheduledToday)
    .map((item) => {
      const p = getHabitPayload(item.record);
      const status = item.stats.todayCheckin?.payload.status;
      return {
        id: item.record.id,
        title: p.title,
        cutoff_time_hhmm: p.cutoff_time_hhmm,
        blocking_alert_enabled: p.blocking_alert_enabled,
        is_archived: p.is_archived,
        isCompletedToday: status === "COMPLETED" || status === "SKIPPED",
      };
    });

  const tasks: BlockerSyncTaskInput[] = tasksState.allTasks.map((rec) => {
    const p = getTaskPayload(rec);
    return {
      id: rec.id,
      title: p.title,
      due_date: p.due_date,
      due_time_hhmm: p.due_time_hhmm,
      status: p.status,
      is_blocking_task: p.is_blocking_task,
    };
  });

  const events: BlockerSyncEventInput[] = expandOccurrencesForRange(
    calendarState.allEvents,
    todayStr,
    todayStr,
  ).map((occ) => ({
    eventId: occ.eventId,
    title: occ.payload.title,
    start_date: occ.occurrenceDate,
    start_time_hhmm: occ.payload.start_time_hhmm,
    is_all_day: occ.payload.is_all_day,
    is_cancelled: occ.payload.is_cancelled,
    is_blocking_reminder: occ.payload.is_blocking_reminder,
    reminder_mins_before: occ.payload.reminder_mins_before,
  }));

  const policy = buildNativeBlockerPolicy({
    blocker: focusState.blocker,
    activeHardBlock: alertState.activeHardBlock,
    activeFocusSession: focusState.activeSession,
    alerts: alertState.alerts,
    hydration: {
      enabled: healthState.targets.hydrationAlertEnabled,
      enabledAtMs: healthState.targets.hydrationAlertEnabledAtMs,
      latestLogMs,
    },
    habits,
    tasks,
    events,
    xpSummary: xpState.summary,
    nowMs,
  });

  await syncBlockerPolicy(policy);
}

import {
  getCalendarEventPayload,
  getFocusSessionPayload,
  getTaskPayload,
  toDateString,
} from "@spine/core";
import type { BlockingAlertRecord } from "@spine/types";
import { Platform } from "react-native";

export type NotificationEntityKind =
  | "vault"
  | "journal_encrypted"
  | "finance_card"
  | "finance_loan"
  | "finance_subscription"
  | "finance_iou"
  | "task"
  | "habit"
  | "calendar"
  | "focus"
  | "blocking_alert";

export interface ScheduledNotificationDescriptor {
  identifier: string;
  title: string;
  body: string;
  triggerAtMs: number;
  channelId: "spine-blocking" | "spine-reminders" | "spine-focus";
  categoryIdentifier:
    | "TASK_REMINDER"
    | "HABIT_NUDGE"
    | "CALENDAR_REMINDER"
    | "BLOCKING_ALERT"
    | "FOCUS_COMPLETE";
  data: {
    kind: NotificationEntityKind;
    entityId: string;
    deepLink: string;
  };
}

const INR_PATTERN = /(₹|rs\.?|inr)\s*[\d,]+(\.\d+)?/gi;

/**
 * Redacts private or sensitive content before rendering on any OS surface
 * (Notification Shade, Lock Screen, Dynamic Island, or Android Live Updates).
 * Never emits Vault items, TOTP codes, encrypted journals, or INR amounts.
 */
export function sanitizeForOsSurface(
  kind: NotificationEntityKind,
  rawText: string,
  fallback = "Spine Reminder",
): string {
  switch (kind) {
    case "vault":
      return "Vault Security Notice";
    case "journal_encrypted":
      return "Daily Journal Reminder";
    case "finance_card":
      return "Credit Card Bill Due";
    case "finance_loan":
      return "EMI Payment Due";
    case "finance_subscription":
      return "Subscription Renewal";
    case "finance_iou":
      return "Payment Reminder";
    default: {
      const cleaned = rawText.replace(INR_PATTERN, "[redacted]").replace(/\s+/g, " ").trim();
      if (!cleaned) return fallback;
      return cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned;
    }
  }
}

function parseLocalDateTimeMs(dateStr: string, hhmm: string | null | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  let hour = 9;
  let minute = 0;
  if (hhmm) {
    const tm = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
    if (tm) {
      hour = Number(tm[1]);
      minute = Number(tm[2]);
    }
  }
  const d = new Date(year, month, day, hour, minute, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export interface NotificationSyncSnapshot {
  nowMs: number;
  tasks: Array<{
    id: string;
    title: string;
    due_date: string | null;
    due_time_hhmm: string | null;
    status: string;
  }>;
  events: Array<{
    id: string;
    title: string;
    start_date: string;
    start_time_hhmm: string | null;
    is_all_day: boolean;
    reminder_mins_before: number | null;
    is_cancelled: boolean;
  }>;
  habits: Array<{
    id: string;
    title: string;
    cutoff_time_hhmm: string | null;
    is_archived: boolean;
    isCompletedToday: boolean;
  }>;
  financeDue: Array<{
    id: string;
    kind: "finance_card" | "finance_loan" | "finance_subscription";
    dueAtMs: number;
  }>;
  alerts: BlockingAlertRecord[];
  activeFocus: {
    id: string;
    label: string;
    status: string;
    endsAtMs: number | null;
  } | null;
}

/**
 * Pure planner that builds the deterministic set of local scheduled notifications
 * from current module state. Caps horizon to the next 7 days and 48 items.
 */
export function buildScheduledNotificationDescriptors(
  snapshot: NotificationSyncSnapshot,
): ScheduledNotificationDescriptor[] {
  const out: ScheduledNotificationDescriptor[] = [];
  const { nowMs } = snapshot;
  const horizonMs = nowMs + 7 * 86_400_000;
  const todayStr = toDateString(nowMs);

  for (const t of snapshot.tasks) {
    if (t.status === "DONE" || t.status === "CANCELLED" || !t.due_date) continue;
    const atMs = parseLocalDateTimeMs(t.due_date, t.due_time_hhmm);
    if (!atMs || atMs <= nowMs + 5_000 || atMs > horizonMs) continue;
    out.push({
      identifier: `spine-sched-task-${t.id}`,
      title: "Task Due",
      body: sanitizeForOsSurface("task", t.title, "Task due"),
      triggerAtMs: atMs,
      channelId: "spine-reminders",
      categoryIdentifier: "TASK_REMINDER",
      data: { kind: "task", entityId: t.id, deepLink: `/modules/tasks/${t.id}` },
    });
  }

  for (const ev of snapshot.events) {
    if (ev.is_cancelled || ev.reminder_mins_before == null) continue;
    const startMs = parseLocalDateTimeMs(
      ev.start_date,
      ev.is_all_day ? "09:00" : ev.start_time_hhmm,
    );
    if (!startMs) continue;
    const triggerAtMs = startMs - ev.reminder_mins_before * 60_000;
    if (triggerAtMs <= nowMs + 5_000 || triggerAtMs > horizonMs) continue;
    out.push({
      identifier: `spine-sched-cal-${ev.id}`,
      title: "Upcoming Event",
      body: sanitizeForOsSurface("calendar", ev.title, "Calendar event"),
      triggerAtMs,
      channelId: "spine-reminders",
      categoryIdentifier: "CALENDAR_REMINDER",
      data: { kind: "calendar", entityId: ev.id, deepLink: "/modules/calendar" },
    });
  }

  for (const h of snapshot.habits) {
    if (h.is_archived || h.isCompletedToday || !h.cutoff_time_hhmm) continue;
    const atMs = parseLocalDateTimeMs(todayStr, h.cutoff_time_hhmm);
    if (!atMs || atMs <= nowMs + 5_000) continue;
    out.push({
      identifier: `spine-sched-habit-${h.id}`,
      title: "Habit Cutoff",
      body: sanitizeForOsSurface("habit", h.title, "Habit check-in"),
      triggerAtMs: atMs,
      channelId: "spine-reminders",
      categoryIdentifier: "HABIT_NUDGE",
      data: { kind: "habit", entityId: h.id, deepLink: `/modules/habits/${h.id}` },
    });
  }

  for (const bill of snapshot.financeDue) {
    if (bill.dueAtMs <= nowMs + 5_000 || bill.dueAtMs > horizonMs) continue;
    out.push({
      identifier: `spine-sched-fin-${bill.id}`,
      title: sanitizeForOsSurface(bill.kind, ""),
      body: "Open Finance to review and record payment.",
      triggerAtMs: bill.dueAtMs,
      channelId: "spine-reminders",
      categoryIdentifier: "CALENDAR_REMINDER",
      data: { kind: bill.kind, entityId: bill.id, deepLink: "/modules/finance" },
    });
  }

  for (const alert of snapshot.alerts) {
    if (alert.status !== "SNOOZED" || !alert.snoozed_until_ms) continue;
    if (alert.snoozed_until_ms <= nowMs + 2_000) continue;
    out.push({
      identifier: `spine-sched-alert-${alert.id}`,
      title: "Blocking Alert Active",
      body: sanitizeForOsSurface("blocking_alert", alert.title, "Action required"),
      triggerAtMs: alert.snoozed_until_ms,
      channelId: "spine-blocking",
      categoryIdentifier: "BLOCKING_ALERT",
      data: { kind: "blocking_alert", entityId: alert.id, deepLink: "/" },
    });
  }

  if (
    snapshot.activeFocus &&
    snapshot.activeFocus.status === "RUNNING" &&
    snapshot.activeFocus.endsAtMs &&
    snapshot.activeFocus.endsAtMs > nowMs + 2_000
  ) {
    out.push({
      identifier: `spine-sched-focus-${snapshot.activeFocus.id}`,
      title: "Focus Session Complete",
      body: sanitizeForOsSurface("focus", snapshot.activeFocus.label, "Deep Focus complete"),
      triggerAtMs: snapshot.activeFocus.endsAtMs,
      channelId: "spine-focus",
      categoryIdentifier: "FOCUS_COMPLETE",
      data: { kind: "focus", entityId: snapshot.activeFocus.id, deepLink: "/modules/focus" },
    });
  }

  return out.sort((a, b) => a.triggerAtMs - b.triggerAtMs).slice(0, 48);
}

type ExpoNotificationsModule = typeof import("expo-notifications");

function loadExpoNotifications(): ExpoNotificationsModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-notifications") as ExpoNotificationsModule;
  } catch {
    return null;
  }
}

let configured = false;

export async function configureNotifications(): Promise<void> {
  const Notifications = loadExpoNotifications();
  if (!Notifications || configured) return;
  configured = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === "android") {
    await Promise.all([
      Notifications.setNotificationChannelAsync("spine-blocking", {
        name: "Blocking Alerts",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 150, 250],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      }),
      Notifications.setNotificationChannelAsync("spine-reminders", {
        name: "Tasks, Habits & Bills",
        importance: Notifications.AndroidImportance.HIGH,
      }),
      Notifications.setNotificationChannelAsync("spine-focus", {
        name: "Focus Timers",
        importance: Notifications.AndroidImportance.DEFAULT,
      }),
    ]);
  }

  await Promise.all([
    Notifications.setNotificationCategoryAsync("TASK_REMINDER", [
      {
        identifier: "MARK_DONE",
        buttonTitle: "Mark Done",
        options: { opensAppToForeground: false },
      },
      {
        identifier: "SNOOZE_15M",
        buttonTitle: "Snooze 15m",
        options: { opensAppToForeground: false },
      },
    ]),
    Notifications.setNotificationCategoryAsync("HABIT_NUDGE", [
      {
        identifier: "CHECK_OFF",
        buttonTitle: "Check Off",
        options: { opensAppToForeground: false },
      },
      {
        identifier: "SNOOZE_15M",
        buttonTitle: "Snooze 15m",
        options: { opensAppToForeground: false },
      },
    ]),
    Notifications.setNotificationCategoryAsync("CALENDAR_REMINDER", [
      {
        identifier: "SNOOZE_15M",
        buttonTitle: "Snooze 15m",
        options: { opensAppToForeground: false },
      },
    ]),
    Notifications.setNotificationCategoryAsync("BLOCKING_ALERT", [
      {
        identifier: "SNOOZE_10M",
        buttonTitle: "Snooze 10m",
        options: { opensAppToForeground: false },
      },
    ]),
    Notifications.setNotificationCategoryAsync("FOCUS_COMPLETE", [
      {
        identifier: "COMPLETE_SESSION",
        buttonTitle: "Complete",
        options: { opensAppToForeground: false },
      },
    ]),
  ]);
}

export async function getNotificationPermissionStatus(): Promise<
  "granted" | "denied" | "undetermined" | "unavailable"
> {
  const Notifications = loadExpoNotifications();
  if (!Notifications) return "unavailable";
  try {
    const perms = await Notifications.getPermissionsAsync();
    if (perms.granted) return "granted";
    return perms.canAskAgain ? "undetermined" : "denied";
  } catch {
    return "unavailable";
  }
}

export async function requestNotificationPermissions(): Promise<boolean> {
  const Notifications = loadExpoNotifications();
  if (!Notifications) return false;
  try {
    await configureNotifications();
    const res = await Notifications.requestPermissionsAsync();
    return Boolean(res.granted);
  } catch {
    return false;
  }
}

export async function sendTestNotification(): Promise<boolean> {
  const Notifications = loadExpoNotifications();
  if (!Notifications) return false;
  try {
    await configureNotifications();
    const granted = await requestNotificationPermissions();
    if (!granted) return false;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Spine Alert Active",
        body: "Local notifications and 1-tap actions are working.",
        ...(Platform.OS === "android" ? { channelId: "spine-reminders" } : {}),
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Alert-preference reminders (hydration 3-hourly, nightly journal, bedtime).
 *
 * These use their own `spine-alert-*` identifiers on purpose:
 * `resyncScheduledNotificationsFromStores()` only owns the `spine-sched-*`
 * namespace it derives from module state, so a foreground resync can never
 * clear or duplicate a reminder the user toggled here. Permission is checked
 * but never requested from these paths — an unpermitted alert silently stays
 * unscheduled instead of prompting mid-toggle.
 */

const HYDRATION_REMINDER_INTERVAL_SEC = 3 * 60 * 60;

const HYDRATION_REMINDER_ID = "spine-alert-hydration-3h";
const JOURNAL_NIGHTLY_REMINDER_ID = "spine-alert-journal-nightly";
const BEDTIME_REMINDER_ID = "spine-alert-bedtime";

type ReminderTrigger =
  | { kind: "daily"; hour: number; minute: number }
  | { kind: "interval"; seconds: number };

function parseHhmm(hhmm: string): { hour: number; minute: number } | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

async function cancelReminder(identifier: string): Promise<boolean> {
  const Notifications = loadExpoNotifications();
  if (!Notifications) return false;
  try {
    await Notifications.cancelScheduledNotificationAsync(identifier);
    return true;
  } catch {
    return false;
  }
}

async function scheduleReminder(
  identifier: string,
  title: string,
  body: string,
  trigger: ReminderTrigger,
  deepLink: string,
): Promise<boolean> {
  const Notifications = loadExpoNotifications();
  if (!Notifications) return false;
  try {
    await configureNotifications();
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return false;
    // Cancel before scheduling so an existing identifier cannot stack duplicates.
    await Notifications.cancelScheduledNotificationAsync(identifier);
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title,
        body,
        ...(Platform.OS === "android" ? { channelId: "spine-reminders" } : {}),
        data: { deepLink },
      },
      trigger:
        trigger.kind === "daily"
          ? {
              type: Notifications.SchedulableTriggerInputTypes.DAILY,
              hour: trigger.hour,
              minute: trigger.minute,
            }
          : {
              type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: trigger.seconds,
              repeats: true,
            },
    });
    return true;
  } catch {
    return false;
  }
}

/** 3-hourly hydration escalation. `enabled: false` unschedules it. */
export async function setHydrationReminder(enabled: boolean): Promise<boolean> {
  if (!enabled) return cancelReminder(HYDRATION_REMINDER_ID);
  return scheduleReminder(
    HYDRATION_REMINDER_ID,
    "Hydration Check",
    "No water logged for 3 hours. Log +250 ml to clear this gate.",
    { kind: "interval", seconds: HYDRATION_REMINDER_INTERVAL_SEC },
    "/modules/health",
  );
}

/** Nightly journal cutoff reminder at `hhmm`. */
export async function setNightlyJournalReminder(enabled: boolean, hhmm: string): Promise<boolean> {
  if (!enabled) return cancelReminder(JOURNAL_NIGHTLY_REMINDER_ID);
  const at = parseHhmm(hhmm);
  if (!at) return false;
  return scheduleReminder(
    JOURNAL_NIGHTLY_REMINDER_ID,
    "Daily Journal Due",
    "Log today's entry before the nightly cutoff.",
    { kind: "daily", hour: at.hour, minute: at.minute },
    "/modules/knowledge/journal",
  );
}

/** Bedtime wind-down reminder at `hhmm`. */
export async function setBedtimeReminder(enabled: boolean, hhmm: string): Promise<boolean> {
  if (!enabled) return cancelReminder(BEDTIME_REMINDER_ID);
  const at = parseHhmm(hhmm);
  if (!at) return false;
  return scheduleReminder(
    BEDTIME_REMINDER_ID,
    "Bedtime Reminder",
    "Time to start winding down for sleep.",
    { kind: "daily", hour: at.hour, minute: at.minute },
    "/modules/health",
  );
}

/**
 * Reads everything the notification schedule depends on out of the local stores.
 *
 * Extracted from `resyncScheduledNotificationsFromStores` so that the schedule
 * bootstrap (`lib/notification-bootstrap.ts`) can compute a change signature
 * over the *same* data the resync consumes. Two readers that drift apart are
 * how a schedule silently stops matching local data.
 */
export async function readNotificationSyncSnapshot(): Promise<NotificationSyncSnapshot> {
  const [
    { useTasksStore },
    { useCalendarStore },
    { useHabitsStore },
    { useFinanceStore },
    { useAlertStore },
    { useFocusStore },
  ] = await Promise.all([
    import("../state/tasks-store"),
    import("../state/calendar-store"),
    import("../state/habits-store"),
    import("../state/finance-store"),
    import("../state/alert-store"),
    import("../state/focus-store"),
  ]);

  const tasks = useTasksStore.getState().allTasks.map((r) => {
    const p = getTaskPayload(r);
    return {
      id: r.id,
      title: p.title,
      due_date: p.due_date,
      due_time_hhmm: p.due_time_hhmm,
      status: p.status,
    };
  });

  const events = useCalendarStore.getState().allEvents.map((r) => {
    const p = getCalendarEventPayload(r);
    return {
      id: r.id,
      title: p.title,
      start_date: p.start_date,
      start_time_hhmm: p.start_time_hhmm,
      is_all_day: p.is_all_day,
      reminder_mins_before: p.reminder_mins_before,
      is_cancelled: p.is_cancelled,
    };
  });

  const habits = useHabitsStore.getState().allHabits.map((h) => ({
    id: h.record.id,
    title: h.payload.title,
    cutoff_time_hhmm: h.payload.cutoff_time_hhmm,
    is_archived: h.payload.is_archived,
    isCompletedToday: h.stats.todayCheckin?.payload.status === "COMPLETED",
  }));

  const finState = useFinanceStore.getState();
  const financeDue: NotificationSyncSnapshot["financeDue"] = [
    ...Object.entries(finState.cardStatuses)
      .filter(([, s]) => s.is_due_soon)
      .map(([id, s]) => ({
        id,
        kind: "finance_card" as const,
        dueAtMs: s.next_due_date_ms,
      })),
    ...Object.entries(finState.loanStatuses)
      .filter(([, s]) => s.is_due_soon)
      .map(([id, s]) => ({
        id,
        kind: "finance_loan" as const,
        dueAtMs: s.next_due_date.getTime(),
      })),
    ...Object.entries(finState.subscriptionStatuses)
      .filter(([, s]) => s.is_due_soon)
      .map(([id, s]) => ({
        id,
        kind: "finance_subscription" as const,
        dueAtMs: s.next_billing_ms,
      })),
  ];

  const activeFocusRec = useFocusStore.getState().activeSession;
  const activeFocus = activeFocusRec
    ? (() => {
        const p = getFocusSessionPayload(activeFocusRec);
        const remaining = Math.max(0, p.planned_duration_sec - p.actual_duration_sec);
        const anchor = p.resumed_at_ms ?? p.started_at_ms;
        return {
          id: activeFocusRec.id,
          label: p.label,
          status: p.status,
          endsAtMs: p.planned_duration_sec > 0 ? anchor + remaining * 1000 : null,
        };
      })()
    : null;

  return {
    nowMs: Date.now(),
    tasks,
    events,
    habits,
    financeDue,
    alerts: useAlertStore.getState().alerts,
    activeFocus,
  };
}

export async function resyncScheduledNotificationsFromStores(): Promise<void> {
  const Notifications = loadExpoNotifications();
  if (!Notifications) return;

  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;

    await configureNotifications();

    const snapshot = await readNotificationSyncSnapshot();
    const descriptors = buildScheduledNotificationDescriptors(snapshot);

    const existing = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      existing
        .filter((n) => n.identifier.startsWith("spine-sched-"))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );

    for (const d of descriptors) {
      await Notifications.scheduleNotificationAsync({
        identifier: d.identifier,
        content: {
          title: d.title,
          body: d.body,
          categoryIdentifier: d.categoryIdentifier,
          data: d.data,
          ...(Platform.OS === "android" ? { channelId: d.channelId } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(d.triggerAtMs),
        },
      });
    }
  } catch {
    // Non-fatal in background resync
  }
}

export function attachNotificationResponseListener(
  onNavigate: (route: string) => void,
): () => void {
  const Notifications = loadExpoNotifications();
  if (!Notifications) return () => {};

  const sub = Notifications.addNotificationResponseReceivedListener((response) => {
    void (async () => {
      const actionId = response.actionIdentifier;
      const data = (response.notification.request.content.data ?? {}) as {
        kind?: NotificationEntityKind;
        entityId?: string;
        deepLink?: string;
      };

      if (actionId === "MARK_DONE" && data.entityId) {
        const { useTasksStore } = await import("../state/tasks-store");
        await useTasksStore.getState().toggleTask(data.entityId);
        return;
      }
      if (actionId === "CHECK_OFF" && data.entityId) {
        const { useHabitsStore } = await import("../state/habits-store");
        await useHabitsStore.getState().toggleHabit(data.entityId);
        return;
      }
      if (actionId === "SNOOZE_10M" && data.entityId) {
        const { useAlertStore } = await import("../state/alert-store");
        await useAlertStore.getState().snoozeAlert(data.entityId, 10);
        return;
      }
      if (actionId === "SNOOZE_15M") {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: response.notification.request.content.title ?? "Spine Reminder",
            body: response.notification.request.content.body ?? "",
            categoryIdentifier:
              data.kind === "task"
                ? "TASK_REMINDER"
                : data.kind === "habit"
                  ? "HABIT_NUDGE"
                  : "CALENDAR_REMINDER",
            data,
            ...(Platform.OS === "android" ? { channelId: "spine-reminders" } : {}),
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: 15 * 60,
          },
        });
        return;
      }
      if (actionId === "COMPLETE_SESSION") {
        const { useFocusStore } = await import("../state/focus-store");
        await useFocusStore.getState().completeSession();
        return;
      }

      if (data.deepLink) {
        onNavigate(data.deepLink);
      }
    })();
  });

  return () => sub.remove();
}

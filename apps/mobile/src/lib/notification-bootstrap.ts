/**
 * Keeps the OS notification schedule in step with local data and preferences.
 *
 * `RootLayout` used to call `resyncScheduledNotificationsFromStores()` in the
 * same effect that noticed the session had become ready. That is too early:
 * `TodayView`'s `loadTasks()` / `loadEvents()` / `loadHabits()` are still
 * awaiting SQLite at that point, so the resync read empty arrays and scheduled
 * nothing. A cold start produced zero reminders — the user's only recourse was
 * Settings → "Resync Alerts", which nobody knows to press.
 *
 * Two things follow from that:
 *
 *  1. The resync must run when the data *lands*, not when the session is ready.
 *     `resyncScheduledNotificationsFromStores` is idempotent — it cancels the
 *     `spine-sched-*` namespace it owns before re-scheduling — so running it on
 *     every store change is safe as long as it is debounced and gated on a real
 *     change.
 *
 *  2. The three alert-preference reminders (hydration, bedtime, nightly journal)
 *     are scheduled only from a switch's `onValueChange`, and `setBedtimeReminder`
 *     was imported and never called at all. A persisted "on" therefore meant
 *     nothing after a restart. They need reconciling from preferences on boot.
 */

import { useAlertStore } from "../state/alert-store";
import { useCalendarStore } from "../state/calendar-store";
import { useFinanceStore } from "../state/finance-store";
import { useFocusStore } from "../state/focus-store";
import { useHabitsStore } from "../state/habits-store";
import { useHealthStore } from "../state/health-store";
import { useKnowledgeStore } from "../state/knowledge-store";
import { useTasksStore } from "../state/tasks-store";
import {
  readNotificationSyncSnapshot,
  resyncScheduledNotificationsFromStores,
  setBedtimeReminder,
  setHydrationReminder,
  setNightlyJournalReminder,
} from "./notifications";

/** Long enough to collapse a load's `loading` flip and its follow-up writes into one pass. */
const RESYNC_DEBOUNCE_MS = 1_500;

type NotificationSyncSnapshot = Awaited<ReturnType<typeof readNotificationSyncSnapshot>>;

export interface ScheduleSignatureInput {
  tasks: NotificationSyncSnapshot["tasks"];
  events: NotificationSyncSnapshot["events"];
  habits: NotificationSyncSnapshot["habits"];
  financeDue: NotificationSyncSnapshot["financeDue"];
  alerts: NotificationSyncSnapshot["alerts"];
  activeFocus: NotificationSyncSnapshot["activeFocus"];
  reminders: Array<{ kind: string; enabled: boolean; hhmm: string }>;
}

/**
 * A stable fingerprint of everything that can change the schedule.
 *
 * Two deliberate omissions, both about avoiding pointless work rather than
 * hiding change:
 *
 *  - Titles are excluded. Retitling "Pay the landlord" must not force a full
 *    cancel-and-reschedule of every pending reminder.
 *  - A running focus session's `endsAtMs` ticks down every second, so it is
 *    compared at minute granularity. Sub-minute drift re-schedules a
 *    notification to a time it already fires at.
 */
export function computeScheduleSignature(input: ScheduleSignatureInput): string {
  const tasks = input.tasks
    .map((t) => `${t.id}:${t.due_date ?? ""}:${t.due_time_hhmm ?? ""}:${t.status}`)
    .join("|");
  const events = input.events
    .map(
      (e) =>
        `${e.id}:${e.start_date}:${e.start_time_hhmm ?? ""}:${e.is_all_day ? 1 : 0}:${
          e.reminder_mins_before ?? ""
        }:${e.is_cancelled ? 1 : 0}`,
    )
    .join("|");
  const habits = input.habits
    .map(
      (h) =>
        `${h.id}:${h.cutoff_time_hhmm ?? ""}:${h.is_archived ? 1 : 0}:${
          h.isCompletedToday ? 1 : 0
        }`,
    )
    .join("|");
  const finance = input.financeDue.map((f) => `${f.kind}:${f.id}:${f.dueAtMs}`).join("|");
  const alerts = input.alerts.map((a) => `${a.id}:${a.status}`).join("|");
  const focus = input.activeFocus
    ? `${input.activeFocus.id}:${input.activeFocus.status}:${
        input.activeFocus.endsAtMs === null ? "" : Math.round(input.activeFocus.endsAtMs / 60_000)
      }`
    : "";
  const reminders = input.reminders
    .map((r) => `${r.kind}:${r.enabled ? 1 : 0}:${r.hhmm}`)
    .join("|");
  return [tasks, events, habits, finance, alerts, focus, reminders].join("/");
}

/**
 * Re-schedules the three alert-preference reminders from persisted preferences.
 *
 * Without this, a user who enabled "3-Hour 0 ml Escalation Alert" gets it once
 * and never again after a restart — the preference says on, the OS schedule is
 * empty, and nothing reconciles the two.
 */
export async function reconcileAlertReminders(): Promise<void> {
  const targets = useHealthStore.getState().targets;
  const journalPrefs = useKnowledgeStore.getState().journalPrefs;

  await Promise.all([
    setHydrationReminder(targets.hydrationAlertEnabled),
    setBedtimeReminder(targets.bedtimeAlertEnabled, targets.targetBedtimeHhmm),
    setNightlyJournalReminder(journalPrefs.nightlyAlertEnabled, journalPrefs.nightlyCutoffHhmm),
  ]);
}

function readReminderPreferences(): ScheduleSignatureInput["reminders"] {
  const targets = useHealthStore.getState().targets;
  const journalPrefs = useKnowledgeStore.getState().journalPrefs;
  return [
    { kind: "hydration", enabled: targets.hydrationAlertEnabled, hhmm: "" },
    { kind: "bedtime", enabled: targets.bedtimeAlertEnabled, hhmm: targets.targetBedtimeHhmm },
    {
      kind: "journal",
      enabled: journalPrefs.nightlyAlertEnabled,
      hhmm: journalPrefs.nightlyCutoffHhmm,
    },
  ];
}

/**
 * Subscribes to every store the schedule depends on and keeps it current.
 * Returns an unsubscribe function for the caller's effect cleanup.
 *
 * The first pass runs immediately so reminders appear as soon as data lands on a
 * cold start; subsequent changes are debounced and gated on the signature.
 */
export function startNotificationScheduleSync(): () => void {
  let lastSignature: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let dirty = false;

  async function runPass(): Promise<void> {
    // A pass already running means the snapshot it read is stale; mark dirty and
    // let the finishing pass schedule another one rather than interleaving.
    if (inFlight) {
      dirty = true;
      return;
    }
    inFlight = true;
    try {
      const snapshot = await readNotificationSyncSnapshot();
      const signature = computeScheduleSignature({
        ...snapshot,
        reminders: readReminderPreferences(),
      });
      if (signature === lastSignature) return;
      lastSignature = signature;

      await reconcileAlertReminders();
      await resyncScheduledNotificationsFromStores();
      void import("./widget-sync").then((m) => m.syncWidgetsFromStores()).catch(() => {});
      void import("./blocker-sync").then((m) => m.syncBlockerToNative()).catch(() => {});
    } finally {
      inFlight = false;
      if (dirty) {
        dirty = false;
        schedule();
      }
    }
  }

  function schedule(): void {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      void runPass();
    }, RESYNC_DEBOUNCE_MS);
  }

  const unsubscribers = [
    useTasksStore.subscribe(schedule),
    useCalendarStore.subscribe(schedule),
    useHabitsStore.subscribe(schedule),
    useFinanceStore.subscribe(schedule),
    useAlertStore.subscribe(schedule),
    useFocusStore.subscribe(schedule),
    useHealthStore.subscribe(schedule),
    useKnowledgeStore.subscribe(schedule),
  ];

  // Eager first pass. At subscribe time the stores are empty, so this only
  // primes the baseline; the loads that follow fire the subscriptions.
  void runPass();

  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
    if (timer) clearTimeout(timer);
  };
}

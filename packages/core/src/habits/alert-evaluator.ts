import type { SyncEntityType } from "@spine/types";
import { BlockingAlertService } from "../alerts/index.js";
import { AutomationEngine } from "../automations/index.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { getCurrentHhmm, toDateString } from "./date-utils.js";
import { HabitService, getHabitPayload } from "./habit-service.js";

export interface HabitsAlertEvalResult {
  createdAlertIds: string[];
  habitsPastCutoff: number;
}

function alertKey(entityType: SyncEntityType | null, entityId: string | null): string {
  return `${entityType ?? "none"}:${entityId ?? "none"}`;
}

export async function evaluateHabitsAlerts(
  db: LocalDatabase,
  options: { nowMs?: number } = {},
): Promise<HabitsAlertEvalResult> {
  const nowMs = options.nowMs ?? Date.now();
  const todayDateStr = toDateString(nowMs);
  const currentHhmm = getCurrentHhmm(nowMs);

  const alertService = new BlockingAlertService(db);
  const automationEngine = new AutomationEngine(db);
  const habitService = new HabitService(db);

  const existingAlerts = await alertService.listAlerts({
    statuses: ["ACTIVE", "SNOOZED", "OVERRIDDEN", "COMPLETED"],
  });
  const relevantAlerts = existingAlerts.filter(
    (a) =>
      a.status === "ACTIVE" ||
      a.status === "SNOOZED" ||
      toDateString(a.triggered_at_ms) === todayDateStr,
  );
  const existingKeys = new Set(
    relevantAlerts.map((a) => alertKey(a.required_entity_type, a.required_entity_id)),
  );
  const existingTitles = new Set(relevantAlerts.map((a) => a.title));

  const createdAlertIds: string[] = [];
  let habitsPastCutoff = 0;

  async function maybeCreateAlert(input: {
    title: string;
    message: string;
    required_action_type: string;
    required_entity_type?: SyncEntityType;
    required_entity_id?: string;
  }) {
    if (existingTitles.has(input.title)) return;
    if (input.required_entity_type && input.required_entity_id) {
      const key = alertKey(input.required_entity_type, input.required_entity_id);
      if (existingKeys.has(key)) return;
      existingKeys.add(key);
    }
    existingTitles.add(input.title);
    const created = await alertService.createAlert({
      ...input,
      severity: "HARD_BLOCK",
      nowMs,
    });
    createdAlertIds.push(created.id);
  }

  const routineView = await habitService.getDailyRoutineView(todayDateStr);
  for (const group of routineView.groups) {
    for (const item of group.items) {
      const p = getHabitPayload(item.record);
      if (!p.blocking_alert_enabled || !p.cutoff_time_hhmm || !item.isScheduledToday) {
        continue;
      }
      const status = item.stats.todayCheckin?.payload.status;
      if (status === "COMPLETED" || status === "SKIPPED") continue;
      if (currentHhmm < p.cutoff_time_hhmm) continue;

      habitsPastCutoff += 1;
      await automationEngine.dispatchEvent(
        "habit.cutoff_missed",
        {
          habit_id: item.record.id,
          title: p.title,
          cutoff_time_hhmm: p.cutoff_time_hhmm,
          date: todayDateStr,
        },
        { nowMs },
      );

      await maybeCreateAlert({
        title: `Habit Cutoff: ${p.title}`,
        message: `Scheduled by ${p.cutoff_time_hhmm}. Complete your check-in to clear this gate.`,
        required_action_type: "complete_habit",
        required_entity_type: "habit",
        required_entity_id: item.record.id,
      });
    }
  }

  return {
    createdAlertIds,
    habitsPastCutoff,
  };
}

import type { SyncEntityType } from "@spine/types";
import { BlockingAlertService } from "../alerts/index.js";
import { getCurrentHhmm, toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { TaskService, getTaskPayload } from "./task-service.js";

export interface TasksAlertEvalResult {
  createdAlertIds: string[];
  blockingTasksOverdue: number;
}

function alertKey(entityType: SyncEntityType | null, entityId: string | null): string {
  return `${entityType ?? "none"}:${entityId ?? "none"}`;
}

export async function evaluateTasksAlerts(
  db: LocalDatabase,
  options: { nowMs?: number } = {},
): Promise<TasksAlertEvalResult> {
  const nowMs = options.nowMs ?? Date.now();
  const todayStr = toDateString(nowMs);
  const currentHhmm = getCurrentHhmm(nowMs);

  const alertService = new BlockingAlertService(db);
  const taskService = new TaskService(db);

  const existingAlerts = await alertService.listAlerts({ statuses: ["ACTIVE", "SNOOZED"] });
  const existingKeys = new Set(
    existingAlerts.map((a) => alertKey(a.required_entity_type, a.required_entity_id)),
  );

  const openTasks = await taskService.listTasks({ includeSubtasks: false });
  const createdAlertIds: string[] = [];
  let blockingTasksOverdue = 0;

  for (const row of openTasks) {
    const p = getTaskPayload(row);
    if (!p.is_blocking_task || p.status === "DONE" || p.status === "CANCELLED") continue;
    if (!p.due_date) continue;

    const isOverdueDate = p.due_date < todayStr;
    const isDueTodayPastTime =
      p.due_date === todayStr && p.due_time_hhmm !== null && currentHhmm >= p.due_time_hhmm;

    if (!isOverdueDate && !isDueTodayPastTime) continue;

    blockingTasksOverdue += 1;
    const key = alertKey("task", row.id);
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);

    const created = await alertService.createAlert({
      title: `Blocking Task: ${p.title}`,
      message: `Priority ${p.priority} task was due ${p.due_date}${p.due_time_hhmm ? ` at ${p.due_time_hhmm}` : ""}. Complete it to clear this gate.`,
      severity: "HARD_BLOCK",
      required_action_type: "complete_task",
      required_entity_type: "task",
      required_entity_id: row.id,
      nowMs,
    });
    createdAlertIds.push(created.id);
  }

  return {
    createdAlertIds,
    blockingTasksOverdue,
  };
}

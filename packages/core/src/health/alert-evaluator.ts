import { BlockingAlertService } from "../alerts/index.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { HealthService, getHydrationLogPayload } from "./health-service.js";

export const HYDRATION_ESCALATION_MS = 3 * 60 * 60 * 1000;
export const HYDRATION_ACTION_TYPE = "log_hydration";

export interface HydrationDeadlineInput {
  enabled: boolean;
  enabledAtMs: number | null;
  latestLogMs: number | null;
  nowMs?: number;
}

/**
 * Computes the next timestamp (epoch ms) at which a 3-hour hydration
 * Blocking Alert should fire, or `null` when hydration escalation is off.
 */
export function computeHydrationDeadlineMs(input: HydrationDeadlineInput): number | null {
  if (!input.enabled) return null;
  const latest = input.latestLogMs ?? 0;
  const enabledAt = input.enabledAtMs ?? 0;
  const anchorMs = Math.max(latest, enabledAt) || (input.nowMs ?? Date.now());
  return anchorMs + HYDRATION_ESCALATION_MS;
}

export async function evaluateHydrationAlert(
  db: LocalDatabase,
  options: { enabled: boolean; enabledAtMs: number | null; nowMs?: number },
): Promise<{ createdAlertId: string | null; deadlineMs: number | null }> {
  if (!options.enabled) {
    return { createdAlertId: null, deadlineMs: null };
  }

  const nowMs = options.nowMs ?? Date.now();
  const healthService = new HealthService(db);
  const logs = await healthService.listHydrationLogs();
  const latestLogMs = logs[0] ? getHydrationLogPayload(logs[0]).logged_at_ms : null;

  const deadlineMs = computeHydrationDeadlineMs({
    enabled: true,
    enabledAtMs: options.enabledAtMs,
    latestLogMs,
    nowMs,
  });

  const alertService = new BlockingAlertService(db);
  const existing = await alertService.listAlerts({ statuses: ["ACTIVE", "SNOOZED"] });
  const hasOpenHydrationAlert = existing.some(
    (a) => a.required_action_type === HYDRATION_ACTION_TYPE,
  );
  if (hasOpenHydrationAlert) {
    return { createdAlertId: null, deadlineMs };
  }

  if (deadlineMs !== null && nowMs >= deadlineMs) {
    const created = await alertService.createAlert({
      title: "Hydration Check",
      message: "No water logged for 3+ hours. Log +250 ml to clear this gate.",
      severity: "HARD_BLOCK",
      required_action_type: HYDRATION_ACTION_TYPE,
      required_entity_type: "hydration_log",
      required_entity_id: null,
      max_snoozes: 1,
      nowMs,
    });
    return { createdAlertId: created.id, deadlineMs };
  }

  return { createdAlertId: null, deadlineMs };
}

export async function resolveActiveHydrationAlerts(
  db: LocalDatabase,
  nowMs: number = Date.now(),
): Promise<number> {
  const alertService = new BlockingAlertService(db);
  const open = await alertService.listAlerts({ statuses: ["ACTIVE", "SNOOZED"] });
  let resolved = 0;
  for (const alert of open) {
    if (alert.required_action_type !== HYDRATION_ACTION_TYPE) continue;
    await alertService.complete(alert.id, nowMs);
    resolved += 1;
  }
  return resolved;
}

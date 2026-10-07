import type { SyncEntityType } from "./entity-types.js";

export interface VerifiableEntity {
  payload: Record<string, unknown>;
  deleted_at_ms: number | null;
}

/**
 * Statuses that mean "the work this alert is waiting on is done".
 *
 * Entities without explicit completion semantics fall back to the generic
 * terminal list below. Adding a module usually only needs one line here.
 */
const TERMINAL_STATUSES: Partial<Record<SyncEntityType, readonly string[]>> = {
  universal_inbox_item: ["TRIAGED"],
  task: ["COMPLETED", "DONE"],
  project: ["COMPLETED", "ARCHIVED"],
  goal: ["COMPLETED", "ACHIEVED"],
  habit: ["COMPLETED"],
  habit_checkin: ["COMPLETED", "LOGGED"],
  focus_session: ["COMPLETED"],
  job_app: ["OFFER", "REJECTED", "WITHDRAWN"],
  email_reminder: ["DONE", "SENT"],
  blocking_alert: ["COMPLETED", "OVERRIDDEN"],
};

const GENERIC_TERMINAL_STATUSES = new Set([
  "COMPLETED",
  "DONE",
  "TRIAGED",
  "RESOLVED",
  "ACHIEVED",
  "PAID",
]);

const COMPLETION_FLAGS = ["completed", "is_completed", "done", "paid"];

export function isRequiredEntitySatisfied(
  entityType: SyncEntityType,
  entity: VerifiableEntity | null,
): boolean {
  if (!entity || entity.deleted_at_ms !== null) return false;

  const rawStatus = entity.payload.status;
  const status = typeof rawStatus === "string" ? rawStatus.toUpperCase() : null;
  if (status) {
    const terminal = TERMINAL_STATUSES[entityType];
    if (terminal?.includes(status)) return true;
    if (GENERIC_TERMINAL_STATUSES.has(status)) return true;
  }

  return COMPLETION_FLAGS.some((flag) => entity.payload[flag] === true);
}

/**
 * Validates the state transition carried by a `blocking_alert` mutation.
 *
 * - `COMPLETED` with a `required_entity_*` link is only accepted when that
 *   entity actually exists and is in a terminal state. This is what stops a
 *   client from dismissing a hard block by simply writing the new status.
 * - `OVERRIDDEN` always needs a real reason, regardless of client checks.
 *
 * Returns a human-readable error, or `null` when the write may proceed.
 */
export function blockingAlertStateError(
  values: Record<string, unknown>,
  requiredEntity: VerifiableEntity | null,
): string | null {
  if (values.status === "OVERRIDDEN") {
    const reason = values.override_reason;
    if (typeof reason !== "string" || reason.trim().length < 10) {
      return "Emergency override requires a reason of at least 10 characters";
    }
    return null;
  }

  if (values.status !== "COMPLETED") return null;

  const entityType = values.required_entity_type;
  const entityId = values.required_entity_id;
  if (typeof entityType !== "string" || !entityType) return null;
  if (typeof entityId !== "string" || !entityId) return null;

  if (!requiredEntity) {
    return `Cannot complete: required ${entityType} ${entityId} does not exist on this device`;
  }
  if (requiredEntity.deleted_at_ms !== null) {
    return `Cannot complete: required ${entityType} ${entityId} no longer exists`;
  }
  if (!isRequiredEntitySatisfied(entityType as SyncEntityType, requiredEntity)) {
    return `Cannot complete: required ${entityType} ${entityId} is not finished yet`;
  }
  return null;
}

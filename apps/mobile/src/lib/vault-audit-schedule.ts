import * as SecureStore from "expo-secure-store";

const AUDIT_KEY_PREFIX = "spine_vault_audit_v1";

export type AuditInterval = "off" | "weekly" | "monthly";

export interface VaultAuditSchedule {
  interval: AuditInterval;
  lastLocalAuditAtMs: number | null;
  lastBreachCheckAtMs: number | null;
}

export const DEFAULT_AUDIT_SCHEDULE: VaultAuditSchedule = {
  interval: "weekly",
  lastLocalAuditAtMs: null,
  lastBreachCheckAtMs: null,
};

export const AUDIT_INTERVAL_OPTIONS: readonly AuditInterval[] = ["off", "weekly", "monthly"];

const DAY_MS = 24 * 60 * 60 * 1000;

export function auditIntervalMs(interval: AuditInterval): number {
  if (interval === "weekly") return 7 * DAY_MS;
  if (interval === "monthly") return 30 * DAY_MS;
  return 0;
}

function normalizeTimestamp(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

export function normalizeAuditSchedule(input: Partial<VaultAuditSchedule>): VaultAuditSchedule {
  const interval = input.interval;
  return {
    interval:
      interval === "off" || interval === "weekly" || interval === "monthly"
        ? interval
        : DEFAULT_AUDIT_SCHEDULE.interval,
    lastLocalAuditAtMs: normalizeTimestamp(input.lastLocalAuditAtMs),
    lastBreachCheckAtMs: normalizeTimestamp(input.lastBreachCheckAtMs),
  };
}

export function isLocalAuditDue(schedule: VaultAuditSchedule, nowMs: number): boolean {
  const period = auditIntervalMs(schedule.interval);
  if (period === 0) return false;
  if (schedule.lastLocalAuditAtMs === null) return true;
  return nowMs - schedule.lastLocalAuditAtMs >= period;
}

export function isBreachCheckDue(schedule: VaultAuditSchedule, nowMs: number): boolean {
  const period = auditIntervalMs(schedule.interval);
  if (period === 0) return false;
  if (schedule.lastBreachCheckAtMs === null) return true;
  return nowMs - schedule.lastBreachCheckAtMs >= period;
}

function scopedKey(scopeId: string): string {
  return `${AUDIT_KEY_PREFIX}_${scopeId}`;
}

export async function loadAuditSchedule(scopeId: string): Promise<VaultAuditSchedule> {
  try {
    const raw = await SecureStore.getItemAsync(scopedKey(scopeId));
    if (!raw) return DEFAULT_AUDIT_SCHEDULE;
    return normalizeAuditSchedule(JSON.parse(raw) as Partial<VaultAuditSchedule>);
  } catch {
    return DEFAULT_AUDIT_SCHEDULE;
  }
}

export async function saveAuditSchedule(
  scopeId: string,
  schedule: VaultAuditSchedule,
): Promise<void> {
  await SecureStore.setItemAsync(
    scopedKey(scopeId),
    JSON.stringify(normalizeAuditSchedule(schedule)),
  );
}

export async function clearAuditSchedule(scopeId: string): Promise<void> {
  await SecureStore.deleteItemAsync(scopedKey(scopeId));
}

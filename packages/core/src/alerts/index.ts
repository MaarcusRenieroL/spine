import type {
  BlockingAlertPayload,
  BlockingAlertRecord,
  BlockingAlertSeverity,
  BlockingAlertStatus,
  SyncEntityType,
} from "@spine/types";
import { blockingAlertStateError } from "@spine/types";
import { toDateString } from "../habits/date-utils.js";
import type { LocalDatabase, LocalEntityRecord } from "../sqlite/index.js";

export const EMERGENCY_OVERRIDE_PHRASE = "I ACKNOWLEDGE OVERRIDE";

export type AlertSortField = "triggered_at_ms" | "updated_at_ms";
export type AlertSortDirection = "asc" | "desc";

export interface ListAlertsOptions {
  statuses?: BlockingAlertStatus[];
  severities?: BlockingAlertSeverity[];
  query?: string;
  sortBy?: AlertSortField;
  sortDir?: AlertSortDirection;
  limit?: number;
}

function toAlertRecord(entity: LocalEntityRecord): BlockingAlertRecord {
  const p = entity.payload as unknown as BlockingAlertPayload;
  return {
    id: entity.id,
    created_at_ms: entity.created_at_ms,
    updated_at_ms: entity.updated_at_ms,
    deleted_at_ms: entity.deleted_at_ms,
    version: entity.version,
    server_seq: entity.server_seq,
    title: p.title,
    message: p.message,
    severity: p.severity,
    required_action_type: p.required_action_type,
    required_entity_type: p.required_entity_type ?? null,
    required_entity_id: p.required_entity_id ?? null,
    snooze_count: Number(p.snooze_count ?? 0),
    max_snoozes: Number(p.max_snoozes ?? 2),
    status: p.status,
    triggered_at_ms: Number(p.triggered_at_ms),
    snoozed_until_ms: p.snoozed_until_ms ?? null,
    resolved_at_ms: p.resolved_at_ms ?? null,
    override_reason: p.override_reason ?? null,
  };
}

export class BlockingAlertService {
  constructor(private readonly db: LocalDatabase) {}

  async createAlert(input: {
    title: string;
    message: string;
    severity?: BlockingAlertSeverity;
    required_action_type: string;
    required_entity_type?: SyncEntityType | null;
    required_entity_id?: string | null;
    max_snoozes?: number;
    nowMs?: number;
  }): Promise<BlockingAlertRecord> {
    const nowMs = input.nowMs ?? Date.now();
    const title = input.title.trim();
    const message = input.message.trim();
    const requiredAction = input.required_action_type.trim();
    if (!title || !message || !requiredAction) {
      throw new Error("Blocking alert requires title, message, and required_action_type");
    }

    const saved = await this.db.upsertEntity(
      "blocking_alert",
      {
        title,
        message,
        severity: input.severity ?? "HARD_BLOCK",
        required_action_type: requiredAction,
        required_entity_type: input.required_entity_type ?? null,
        required_entity_id: input.required_entity_id ?? null,
        snooze_count: 0,
        max_snoozes: input.max_snoozes ?? 2,
        status: "ACTIVE",
        triggered_at_ms: nowMs,
        snoozed_until_ms: null,
        resolved_at_ms: null,
        override_reason: null,
      },
      { nowMs },
    );
    return toAlertRecord(saved);
  }

  async getActiveBlockingAlert(nowMs: number = Date.now()): Promise<BlockingAlertRecord | null> {
    const all = await this.listAlerts({
      statuses: ["ACTIVE", "SNOOZED"],
      severities: ["HARD_BLOCK"],
      sortBy: "triggered_at_ms",
      sortDir: "asc",
    });

    for (const alert of all) {
      if (alert.status === "ACTIVE") {
        return alert;
      }
      if (
        alert.status === "SNOOZED" &&
        alert.snoozed_until_ms !== null &&
        alert.snoozed_until_ms <= nowMs
      ) {
        // Reading must not write. Return the effective state; persistence
        // happens explicitly in `reactivateExpiredSnoozes`.
        return { ...alert, status: "ACTIVE", snoozed_until_ms: null };
      }
    }
    return null;
  }

  /**
   * Persists expired snoozes as ACTIVE. Called on load/foreground instead of
   * mutating during a read, which previously could fail inside read-only
   * contexts and generated pointless sync mutations.
   */
  async reactivateExpiredSnoozes(nowMs: number = Date.now()): Promise<number> {
    const all = await this.listAlerts({ statuses: ["SNOOZED"], limit: 500 });
    let reactivated = 0;
    for (const alert of all) {
      if (alert.snoozed_until_ms === null || alert.snoozed_until_ms > nowMs) continue;
      await this.db.upsertEntity(
        "blocking_alert",
        { ...alert, status: "ACTIVE", snoozed_until_ms: null },
        { id: alert.id, nowMs },
      );
      reactivated += 1;
    }
    return reactivated;
  }

  async snooze(
    id: string,
    durationMins = 10,
    nowMs: number = Date.now(),
  ): Promise<BlockingAlertRecord> {
    const existing = await this.db.getEntity("blocking_alert", id);
    if (!existing || existing.deleted_at_ms !== null) {
      throw new Error("Blocking alert not found");
    }
    const alert = toAlertRecord(existing);
    if (alert.status !== "ACTIVE") {
      throw new Error("Only active alerts can be snoozed");
    }
    if (alert.snooze_count >= alert.max_snoozes) {
      throw new Error("Snooze limit reached for this blocking alert");
    }

    const updated = await this.db.upsertEntity(
      "blocking_alert",
      {
        ...existing.payload,
        snooze_count: alert.snooze_count + 1,
        status: "SNOOZED",
        snoozed_until_ms: nowMs + durationMins * 60_000,
      },
      { id, nowMs },
    );
    return toAlertRecord(updated);
  }

  async complete(id: string, nowMs: number = Date.now()): Promise<BlockingAlertRecord> {
    const existing = await this.db.getEntity("blocking_alert", id);
    if (!existing || existing.deleted_at_ms !== null) {
      throw new Error("Blocking alert not found");
    }
    const alert = toAlertRecord(existing);
    const denial = await this.completionError(alert, nowMs);
    if (denial) {
      throw new Error(denial);
    }
    const updated = await this.db.upsertEntity(
      "blocking_alert",
      {
        ...existing.payload,
        status: "COMPLETED",
        snoozed_until_ms: null,
        resolved_at_ms: nowMs,
      },
      { id, nowMs },
    );
    return toAlertRecord(updated);
  }

  private async completionError(
    alert: BlockingAlertRecord,
    nowMs: number = Date.now(),
  ): Promise<string | null> {
    if (!alert.required_entity_type || !alert.required_entity_id) return null;
    if (alert.required_entity_type === "habit") {
      const habit = await this.db.getEntity("habit", alert.required_entity_id);
      if (!habit || habit.deleted_at_ms !== null) {
        return null;
      }
      const today = toDateString(nowMs);
      const alertDate = toDateString(alert.triggered_at_ms);
      const checkins = await this.db.listEntities("habit_checkin");
      const doneToday = checkins.some((c) => {
        const p = c.payload as { habit_id?: string; checkin_date?: string; status?: string };
        return (
          p.habit_id === alert.required_entity_id &&
          (p.checkin_date === today || p.checkin_date === alertDate) &&
          (p.status === "COMPLETED" || p.status === "SKIPPED")
        );
      });
      return doneToday ? null : "Complete this habit for today before dismissing the alert.";
    }
    const required = await this.db.getEntity(alert.required_entity_type, alert.required_entity_id);
    return blockingAlertStateError(
      {
        status: "COMPLETED",
        required_entity_type: alert.required_entity_type,
        required_entity_id: alert.required_entity_id,
      },
      required ? { payload: required.payload, deleted_at_ms: required.deleted_at_ms } : null,
    );
  }

  async emergencyOverride(
    id: string,
    params: { confirmationPhrase: string; reason: string; nowMs?: number },
  ): Promise<BlockingAlertRecord> {
    const existing = await this.db.getEntity("blocking_alert", id);
    if (!existing || existing.deleted_at_ms !== null) {
      throw new Error("Blocking alert not found");
    }
    if (params.confirmationPhrase.trim().toUpperCase() !== EMERGENCY_OVERRIDE_PHRASE) {
      throw new Error(`Type "${EMERGENCY_OVERRIDE_PHRASE}" to confirm emergency override`);
    }
    const reason = params.reason.trim();
    if (reason.length < 10) {
      throw new Error("Emergency override requires a reason of at least 10 characters");
    }

    const nowMs = params.nowMs ?? Date.now();
    const updated = await this.db.upsertEntity(
      "blocking_alert",
      {
        ...existing.payload,
        status: "OVERRIDDEN",
        snoozed_until_ms: null,
        resolved_at_ms: nowMs,
        override_reason: reason,
      },
      { id, nowMs },
    );
    return toAlertRecord(updated);
  }

  async listAlerts(options: ListAlertsOptions = {}): Promise<BlockingAlertRecord[]> {
    const limit = options.limit ?? 200;
    const sortBy: AlertSortField = options.sortBy ?? "triggered_at_ms";
    const sortDir: AlertSortDirection = options.sortDir ?? "desc";

    let records: BlockingAlertRecord[];
    if (options.query?.trim()) {
      const hits = await this.db.searchFts(options.query, {
        entityType: "blocking_alert",
        limit,
      });
      const loaded = await Promise.all(
        hits.map((h) => this.db.getEntity("blocking_alert", h.entity_id)),
      );
      records = loaded
        .filter((r): r is LocalEntityRecord => r !== null && r.deleted_at_ms === null)
        .map(toAlertRecord);
    } else {
      records = (await this.db.listEntities("blocking_alert", { limit })).map(toAlertRecord);
    }

    if (options.statuses && options.statuses.length > 0) {
      const allowed = new Set(options.statuses);
      records = records.filter((a) => allowed.has(a.status));
    }
    if (options.severities && options.severities.length > 0) {
      const allowed = new Set(options.severities);
      records = records.filter((a) => allowed.has(a.severity));
    }

    records.sort((a, b) => {
      const diff = a[sortBy] - b[sortBy];
      return sortDir === "asc" ? diff : -diff;
    });
    return records;
  }
}

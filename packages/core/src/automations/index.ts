import {
  type AutomationAction,
  AutomationActionSchema,
  type AutomationConditionClause,
  type AutomationConditionGroup,
  AutomationConditionGroupSchema,
  type AutomationRulePayload,
  type AutomationRuleRecord,
  type AutomationRunRecord,
  type AutomationTriggerEvent,
  type SyncEntityType,
} from "@spine/types";
import { BlockingAlertService } from "../alerts/index.js";
import { EntityLinkService } from "../links/index.js";
import type { LocalDatabase, LocalEntityRecord } from "../sqlite/index.js";
import { uuidv7 } from "../utils/index.js";

export type AutomationSortField = "updated_at_ms" | "created_at_ms";
export type AutomationSortDirection = "asc" | "desc";

export interface ListAutomationRulesOptions {
  enabled?: boolean;
  triggers?: AutomationTriggerEvent[];
  query?: string;
  sortBy?: AutomationSortField;
  sortDir?: AutomationSortDirection;
  limit?: number;
}

function getFieldValue(payload: Record<string, unknown>, fieldPath: string): unknown {
  const parts = fieldPath.split(".");
  let current: unknown = payload;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function evaluateClause(
  clause: AutomationConditionClause,
  payload: Record<string, unknown>,
): boolean {
  const actual = getFieldValue(payload, clause.field);
  const expected = clause.value;

  switch (clause.op) {
    case "exists":
      return actual !== undefined && actual !== null && actual !== "";
    case "eq":
      return actual === expected;
    case "neq":
      return actual !== expected;
    case "contains": {
      if (typeof actual !== "string" || typeof expected !== "string") return false;
      return actual.toLowerCase().includes(expected.toLowerCase());
    }
    case "gt":
      return typeof actual === "number" && typeof expected === "number" && actual > expected;
    case "gte":
      return typeof actual === "number" && typeof expected === "number" && actual >= expected;
    case "lt":
      return typeof actual === "number" && typeof expected === "number" && actual < expected;
    case "lte":
      return typeof actual === "number" && typeof expected === "number" && actual <= expected;
  }
}

export function evaluateCondition(
  group: AutomationConditionGroup,
  payload: Record<string, unknown>,
): boolean {
  if (group.clauses.length === 0) return true;
  if (group.mode === "any") {
    return group.clauses.some((clause) => evaluateClause(clause, payload));
  }
  return group.clauses.every((clause) => evaluateClause(clause, payload));
}

function toRuleRecord(entity: LocalEntityRecord): AutomationRuleRecord {
  const p = entity.payload as unknown as AutomationRulePayload;
  return {
    id: entity.id,
    created_at_ms: entity.created_at_ms,
    updated_at_ms: entity.updated_at_ms,
    deleted_at_ms: entity.deleted_at_ms,
    version: entity.version,
    server_seq: entity.server_seq,
    name: p.name,
    is_enabled: Boolean(p.is_enabled),
    trigger_event: p.trigger_event,
    condition_json: p.condition_json,
    action_json: p.action_json,
  };
}

export class AutomationEngine {
  private readonly links: EntityLinkService;

  constructor(private readonly db: LocalDatabase) {
    this.links = new EntityLinkService(db);
  }

  async createRule(input: {
    name: string;
    trigger_event: AutomationTriggerEvent;
    condition?: AutomationConditionGroup;
    action: AutomationAction;
    is_enabled?: boolean;
    nowMs?: number;
  }): Promise<AutomationRuleRecord> {
    const condition = AutomationConditionGroupSchema.parse(
      input.condition ?? { mode: "all", clauses: [] },
    );
    const action = AutomationActionSchema.parse(input.action);

    const saved = await this.db.upsertEntity(
      "automation_rule",
      {
        name: input.name.trim(),
        is_enabled: input.is_enabled ?? true,
        trigger_event: input.trigger_event,
        condition_json: JSON.stringify(condition),
        action_json: JSON.stringify(action),
      },
      { nowMs: input.nowMs },
    );
    return toRuleRecord(saved);
  }

  async updateRule(
    id: string,
    patch: Partial<{
      name: string;
      is_enabled: boolean;
      trigger_event: AutomationTriggerEvent;
      condition: AutomationConditionGroup;
      action: AutomationAction;
    }>,
    nowMs: number = Date.now(),
  ): Promise<AutomationRuleRecord> {
    const existing = await this.db.getEntity("automation_rule", id);
    if (!existing || existing.deleted_at_ms !== null) {
      throw new Error("Automation rule not found");
    }
    const prev = toRuleRecord(existing);
    const updated = await this.db.upsertEntity(
      "automation_rule",
      {
        name: patch.name !== undefined ? patch.name.trim() : prev.name,
        is_enabled: patch.is_enabled !== undefined ? patch.is_enabled : prev.is_enabled,
        trigger_event: patch.trigger_event ?? prev.trigger_event,
        condition_json: patch.condition
          ? JSON.stringify(AutomationConditionGroupSchema.parse(patch.condition))
          : prev.condition_json,
        action_json: patch.action
          ? JSON.stringify(AutomationActionSchema.parse(patch.action))
          : prev.action_json,
      },
      { id, nowMs },
    );
    return toRuleRecord(updated);
  }

  async toggleRule(
    id: string,
    isEnabled: boolean,
    nowMs: number = Date.now(),
  ): Promise<AutomationRuleRecord> {
    return this.updateRule(id, { is_enabled: isEnabled }, nowMs);
  }

  async deleteRule(id: string, nowMs: number = Date.now()): Promise<boolean> {
    return this.db.deleteEntity("automation_rule", id, nowMs);
  }

  async listRules(options: ListAutomationRulesOptions = {}): Promise<AutomationRuleRecord[]> {
    const limit = options.limit ?? 200;
    const sortBy = options.sortBy ?? "updated_at_ms";
    const sortDir = options.sortDir ?? "desc";

    let records: AutomationRuleRecord[];
    if (options.query?.trim()) {
      const hits = await this.db.searchFts(options.query, {
        entityType: "automation_rule",
        limit,
      });
      const loaded = await Promise.all(
        hits.map((h) => this.db.getEntity("automation_rule", h.entity_id)),
      );
      records = loaded
        .filter((r): r is LocalEntityRecord => r !== null && r.deleted_at_ms === null)
        .map(toRuleRecord);
    } else {
      records = (await this.db.listEntities("automation_rule", { limit })).map(toRuleRecord);
    }

    if (options.enabled !== undefined) {
      records = records.filter((r) => r.is_enabled === options.enabled);
    }
    if (options.triggers && options.triggers.length > 0) {
      const allowed = new Set(options.triggers);
      records = records.filter((r) => allowed.has(r.trigger_event));
    }

    records.sort((a, b) => {
      const diff = a[sortBy] - b[sortBy];
      return sortDir === "asc" ? diff : -diff;
    });
    return records;
  }

  async listRuns(ruleId?: string, limit = 50): Promise<AutomationRunRecord[]> {
    if (ruleId) {
      return this.db.executor.all<AutomationRunRecord>(
        `SELECT * FROM automation_runs WHERE rule_id = ? ORDER BY executed_at_ms DESC LIMIT ?`,
        [ruleId, limit],
      );
    }
    return this.db.executor.all<AutomationRunRecord>(
      `SELECT * FROM automation_runs ORDER BY executed_at_ms DESC LIMIT ?`,
      [limit],
    );
  }

  private async recordRun(run: AutomationRunRecord): Promise<void> {
    await this.db.executor.run(
      `INSERT INTO automation_runs (id, rule_id, trigger_event, status, executed_at_ms, error_text)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [run.id, run.rule_id, run.trigger_event, run.status, run.executed_at_ms, run.error_text],
    );
  }

  async dispatchEvent(
    eventName: AutomationTriggerEvent,
    eventPayload: Record<string, unknown>,
    options: { depth?: number; nowMs?: number } = {},
  ): Promise<AutomationRunRecord[]> {
    const depth = options.depth ?? 0;
    if (depth >= 3) {
      return [];
    }

    const nowMs = options.nowMs ?? Date.now();
    const rules = await this.listRules({ enabled: true, triggers: [eventName] });
    const runs: AutomationRunRecord[] = [];

    for (const rule of rules) {
      let run: AutomationRunRecord;
      try {
        const condition = AutomationConditionGroupSchema.parse(JSON.parse(rule.condition_json));
        if (!evaluateCondition(condition, eventPayload)) {
          run = {
            id: uuidv7(nowMs),
            rule_id: rule.id,
            trigger_event: eventName,
            status: "SKIPPED",
            executed_at_ms: nowMs,
            error_text: null,
          };
          await this.recordRun(run);
          runs.push(run);
          continue;
        }

        const action = AutomationActionSchema.parse(JSON.parse(rule.action_json));
        await this.executeAction(action, eventPayload, nowMs);

        run = {
          id: uuidv7(nowMs),
          rule_id: rule.id,
          trigger_event: eventName,
          status: "SUCCESS",
          executed_at_ms: nowMs,
          error_text: null,
        };
        await this.recordRun(run);
        runs.push(run);
      } catch (err) {
        run = {
          id: uuidv7(nowMs),
          rule_id: rule.id,
          trigger_event: eventName,
          status: "FAILED",
          executed_at_ms: nowMs,
          error_text: err instanceof Error ? err.message : "Automation execution error",
        };
        await this.recordRun(run);
        runs.push(run);
      }
    }

    return runs;
  }

  private async executeAction(
    action: AutomationAction,
    eventPayload: Record<string, unknown>,
    nowMs: number,
  ): Promise<void> {
    switch (action.type) {
      case "capture_inbox": {
        await this.db.upsertEntity(
          "universal_inbox_item",
          {
            content_type: action.content_type ?? "TEXT",
            raw_text: action.raw_text,
            url: null,
            media_ref: null,
            triaged_to_type: null,
            triaged_to_id: null,
            status: "PENDING",
          },
          { nowMs },
        );
        return;
      }
      case "create_link": {
        const sourceType = eventPayload.entity_type as SyncEntityType | undefined;
        const sourceId = eventPayload.entity_id as string | undefined;
        if (!sourceType || !sourceId) {
          throw new Error("create_link requires entity_type and entity_id in event payload");
        }
        await this.links.link({
          source_type: sourceType,
          source_id: sourceId,
          target_type: action.target_type,
          target_id: action.target_id,
          relation_label: action.relation_label ?? null,
          nowMs,
        });
        return;
      }
      case "log_event":
        return;
      case "fire_blocking_alert": {
        const alerts = new BlockingAlertService(this.db);
        await alerts.createAlert({
          title: action.title,
          message: action.message,
          severity: action.severity,
          required_action_type: action.required_action_type,
          required_entity_type: (eventPayload.entity_type as SyncEntityType | undefined) ?? null,
          required_entity_id: (eventPayload.entity_id as string | undefined) ?? null,
          max_snoozes: action.max_snoozes,
          nowMs,
        });
        return;
      }
    }
  }
}

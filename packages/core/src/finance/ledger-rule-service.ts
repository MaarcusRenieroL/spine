import type { LedgerEntryPayload, LedgerRulePayload } from "@spine/types";
import type { SqliteParam } from "../sqlite/executor.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export interface CreateRuleInput {
  name: string;
  priority?: number;
  match_merchant_contains?: string | null;
  match_merchant_regex?: string | null;
  match_note_contains?: string | null;
  match_amount_min_paise?: number | null;
  match_amount_max_paise?: number | null;
  match_account_id?: string | null;
  match_source?: string | null;
  set_category?: string | null;
  set_tags?: string[];
  set_account_id?: string | null;
  set_counterparty_account_id?: string | null;
}

export interface UpdateRuleInput {
  name?: string;
  is_enabled?: boolean;
  priority?: number;
  match_merchant_contains?: string | null;
  match_merchant_regex?: string | null;
  match_note_contains?: string | null;
  match_amount_min_paise?: number | null;
  match_amount_max_paise?: number | null;
  match_account_id?: string | null;
  match_source?: string | null;
  set_category?: string | null;
  set_tags?: string[];
  set_account_id?: string | null;
  set_counterparty_account_id?: string | null;
}

export interface RuleMatchResult {
  rule: LedgerRulePayload & { id: string };
  matched: boolean;
  suggested_category?: string | null;
  suggested_tags?: string[];
  suggested_account_id?: string | null;
  suggested_counterparty_account_id?: string | null;
}

function getLedgerRulePayload(record: LocalEntityRecord): LedgerRulePayload {
  return record.payload as unknown as LedgerRulePayload;
}

export class LedgerRuleService {
  constructor(private db: LocalDatabase) {}

  async createRule(input: CreateRuleInput): Promise<LocalEntityRecord> {
    const nowMs = Date.now();
    const payload: LedgerRulePayload = {
      name: input.name,
      is_enabled: true,
      priority: input.priority ?? 50,
      match_merchant_contains: input.match_merchant_contains ?? null,
      match_merchant_regex: input.match_merchant_regex ?? null,
      match_note_contains: input.match_note_contains ?? null,
      match_amount_min_paise: input.match_amount_min_paise ?? null,
      match_amount_max_paise: input.match_amount_max_paise ?? null,
      match_account_id: input.match_account_id ?? null,
      match_source: input.match_source ?? null,
      set_category: input.set_category ?? null,
      set_tags: input.set_tags ?? [],
      set_account_id: input.set_account_id ?? null,
      set_counterparty_account_id: input.set_counterparty_account_id ?? null,
    };

    return this.db.upsertEntity("ledger_rule", payload, { nowMs });
  }

  async updateRule(ruleId: string, input: UpdateRuleInput): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("ledger_rule", ruleId);
    if (!existing) return null;

    const merged: LedgerRulePayload = {
      ...getLedgerRulePayload(existing),
      ...input,
    };

    return this.db.upsertEntity("ledger_rule", merged, { id: ruleId });
  }

  async deleteRule(ruleId: string): Promise<boolean> {
    return this.db.deleteEntity("ledger_rule", ruleId);
  }

  async getRule(ruleId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("ledger_rule", ruleId);
  }

  async listRules(
    options: {
      is_enabled?: boolean;
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<LocalEntityRecord[]> {
    const where: Partial<Record<string, SqliteParam>> = {};
    if (options.is_enabled !== undefined) where.is_enabled = options.is_enabled ? 1 : 0;

    const records = await this.db.listEntities("ledger_rule", {
      where: where as Readonly<Partial<Record<string, SqliteParam>>>,
      limit: options.limit,
      offset: options.offset,
    });

    // Sort by priority (highest first)
    return records.sort(
      (a, b) => getLedgerRulePayload(b).priority - getLedgerRulePayload(a).priority,
    );
  }

  async getEnabledRules(): Promise<LocalEntityRecord[]> {
    return this.listRules({ is_enabled: true });
  }

  /**
   * Apply rules to a ledger entry and return the first matching rule's suggestions.
   * Rules are evaluated in priority order (highest first).
   */
  async applyRules(entry: LedgerEntryPayload): Promise<RuleMatchResult | null> {
    const rules = await this.getEnabledRules();

    for (const rule of rules) {
      const match = this.ruleMatches(getLedgerRulePayload(rule), entry);
      if (match.matched) {
        return match;
      }
    }

    return null;
  }

  /**
   * Auto-categorize multiple entries based on rules.
   * Returns a map of entry_group_id -> rule match result.
   */
  async autoCategorize(entries: LedgerEntryPayload[]): Promise<Map<string, RuleMatchResult>> {
    const results = new Map<string, RuleMatchResult>();

    for (const entry of entries) {
      const match = await this.applyRules(entry);
      if (match?.rule.set_category) {
        results.set(entry.entry_group_id, match);
      }
    }

    return results;
  }

  private ruleMatches(rule: LedgerRulePayload, entry: LedgerEntryPayload): RuleMatchResult {
    const baseRule = { ...rule, id: "" } as LedgerRulePayload & { id: string };

    // Check merchant contains
    if (rule.match_merchant_contains) {
      if (
        !entry.merchant ||
        !entry.merchant.toLowerCase().includes(rule.match_merchant_contains.toLowerCase())
      ) {
        return { rule: baseRule, matched: false };
      }
    }

    // Check merchant regex
    if (rule.match_merchant_regex) {
      if (!entry.merchant) {
        return { rule: baseRule, matched: false };
      }
      try {
        const regex = new RegExp(rule.match_merchant_regex, "i");
        if (!regex.test(entry.merchant)) {
          return { rule: baseRule, matched: false };
        }
      } catch {
        // Invalid regex, treat as no match
        return { rule: baseRule, matched: false };
      }
    }

    // Check note contains
    if (rule.match_note_contains) {
      if (
        !entry.note ||
        !entry.note.toLowerCase().includes(rule.match_note_contains.toLowerCase())
      ) {
        return { rule: baseRule, matched: false };
      }
    }

    // Check amount range
    const absAmount = Math.abs(entry.amount_paise);
    if (rule.match_amount_min_paise !== null && absAmount < rule.match_amount_min_paise) {
      return { rule: baseRule, matched: false };
    }
    if (rule.match_amount_max_paise !== null && absAmount > rule.match_amount_max_paise) {
      return { rule: baseRule, matched: false };
    }

    // Check account
    if (rule.match_account_id && entry.account_id !== rule.match_account_id) {
      return { rule: baseRule, matched: false };
    }

    // Check source
    if (rule.match_source && entry.source !== rule.match_source) {
      return { rule: baseRule, matched: false };
    }

    // All conditions matched
    return {
      rule: baseRule,
      matched: true,
      suggested_category: rule.set_category,
      suggested_tags: rule.set_tags,
      suggested_account_id: rule.set_account_id,
      suggested_counterparty_account_id: rule.set_counterparty_account_id,
    };
  }
}

import type { BudgetPayload, BudgetPeriod, LedgerEntryPayload } from "@spine/types";
import type { SqliteParam } from "../sqlite/executor.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export interface CreateBudgetInput {
  category: string;
  period: BudgetPeriod;
  period_start_ms: number;
  amount_paise: number;
  rollover_enabled?: boolean;
  alert_threshold_pct?: number;
  trigger_blocking_alert?: boolean;
}

export interface UpdateBudgetInput {
  amount_paise?: number;
  rollover_enabled?: boolean;
  alert_threshold_pct?: number;
  trigger_blocking_alert?: boolean;
}

export interface BudgetStatus {
  budget: LocalEntityRecord;
  spent_paise: number;
  remaining_paise: number;
  percentage_used: number;
  is_over_budget: boolean;
  rollover_from_previous_paise: number;
  safe_to_spend_daily_paise: number;
}

export interface SafeToSpendResult {
  daily_safe_to_spend_paise: number;
  total_budgeted_paise: number;
  total_spent_paise: number;
  total_remaining_paise: number;
  days_remaining: number;
  by_category: Array<{
    category: string;
    budgeted_paise: number;
    spent_paise: number;
    remaining_paise: number;
    percentage_used: number;
  }>;
}

function getBudgetPayload(record: LocalEntityRecord): BudgetPayload {
  return record.payload as unknown as BudgetPayload;
}

function getEntryPayload(record: LocalEntityRecord): LedgerEntryPayload {
  return record.payload as unknown as LedgerEntryPayload;
}

interface LedgerServiceForBudget {
  listEntries(options: {
    category?: string;
    from_ms?: number;
    to_ms?: number;
    limit?: number;
  }): Promise<LocalEntityRecord[]>;
}

export class BudgetService {
  constructor(
    private db: LocalDatabase,
    private ledgerService: LedgerServiceForBudget,
  ) {}

  async createBudget(input: CreateBudgetInput): Promise<LocalEntityRecord> {
    const nowMs = Date.now();
    const payload: BudgetPayload = {
      category: input.category,
      period: input.period,
      period_start_ms: input.period_start_ms,
      amount_paise: input.amount_paise,
      rollover_enabled: input.rollover_enabled ?? true,
      alert_threshold_pct: input.alert_threshold_pct ?? 80,
      trigger_blocking_alert: input.trigger_blocking_alert ?? false,
    };

    return this.db.upsertEntity("budget", payload, { nowMs });
  }

  async updateBudget(
    budgetId: string,
    input: UpdateBudgetInput,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("budget", budgetId);
    if (!existing) return null;

    const merged: BudgetPayload = {
      ...getBudgetPayload(existing),
      ...input,
    };

    return this.db.upsertEntity("budget", merged, { id: budgetId });
  }

  async deleteBudget(budgetId: string): Promise<boolean> {
    return this.db.deleteEntity("budget", budgetId);
  }

  async getBudget(budgetId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("budget", budgetId);
  }

  async listBudgets(
    options: {
      category?: string;
      period?: BudgetPeriod;
      period_start_ms?: number;
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<LocalEntityRecord[]> {
    const where: Partial<Record<string, SqliteParam>> = {};
    if (options.category) where.category = options.category;
    if (options.period) where.period = options.period;
    if (options.period_start_ms) where.period_start_ms = options.period_start_ms;

    return this.db.listEntities("budget", {
      where: where as Readonly<Partial<Record<string, SqliteParam>>>,
      limit: options.limit,
      offset: options.offset,
    });
  }

  async getBudgetsForPeriod(
    periodStartMs: number,
    period: BudgetPeriod = "MONTHLY",
  ): Promise<LocalEntityRecord[]> {
    return this.listBudgets({ period, period_start_ms: periodStartMs });
  }

  async getBudgetStatus(budgetId: string): Promise<BudgetStatus | null> {
    const budget = await this.getBudget(budgetId);
    if (!budget) return null;

    const { period_start_ms, period, category, rollover_enabled } = getBudgetPayload(budget);
    const periodEndMs = this.getPeriodEnd(period_start_ms, period);

    const spent = await this.sumExpensesForCategory(category, period_start_ms, periodEndMs);

    let rolloverFromPrevious = 0;
    if (rollover_enabled) {
      const prevStartMs = this.getPreviousPeriodStart(period_start_ms, period);
      const prevBudgets = await this.getBudgetsForPeriod(prevStartMs, period);
      const prevBudget = prevBudgets.find((b) => getBudgetPayload(b).category === category);
      if (prevBudget) {
        const prevAmount = getBudgetPayload(prevBudget).amount_paise;
        const prevEndMs = this.getPeriodEnd(prevStartMs, period);
        const prevSpent = await this.sumExpensesForCategory(category, prevStartMs, prevEndMs);
        rolloverFromPrevious = Math.max(0, prevAmount - prevSpent);
      }
    }
    const effectiveBudget = getBudgetPayload(budget).amount_paise + rolloverFromPrevious;
    const remaining = effectiveBudget - spent;
    const percentage = effectiveBudget > 0 ? (spent / effectiveBudget) * 100 : 0;

    // Calculate daily safe-to-spend
    const nowMs = Date.now();
    const daysRemaining = Math.max(1, Math.ceil((periodEndMs - nowMs) / (24 * 60 * 60 * 1000)));
    const safeToSpendDaily = daysRemaining > 0 ? Math.floor(remaining / daysRemaining) : 0;

    return {
      budget,
      spent_paise: spent,
      remaining_paise: remaining,
      percentage_used: percentage,
      is_over_budget: spent > effectiveBudget,
      rollover_from_previous_paise: rolloverFromPrevious,
      safe_to_spend_daily_paise: safeToSpendDaily,
    };
  }

  async getAllBudgetStatuses(
    periodStartMs: number,
    period: BudgetPeriod = "MONTHLY",
  ): Promise<BudgetStatus[]> {
    const budgets = await this.getBudgetsForPeriod(periodStartMs, period);
    const statuses: BudgetStatus[] = [];

    for (const budget of budgets) {
      const status = await this.getBudgetStatus(budget.id);
      if (status) statuses.push(status);
    }

    return statuses;
  }

  async calculateSafeToSpend(
    periodStartMs: number,
    period: BudgetPeriod = "MONTHLY",
  ): Promise<SafeToSpendResult> {
    const budgets = await this.getBudgetsForPeriod(periodStartMs, period);
    const periodEndMs = this.getPeriodEnd(periodStartMs, period);
    const nowMs = Date.now();
    const daysRemaining = Math.max(1, Math.ceil((periodEndMs - nowMs) / (24 * 60 * 60 * 1000)));

    let totalBudgeted = 0;
    let totalSpent = 0;
    const byCategory: SafeToSpendResult["by_category"] = [];

    for (const budget of budgets) {
      const status = await this.getBudgetStatus(budget.id);
      if (!status) continue;

      totalBudgeted += getBudgetPayload(status.budget).amount_paise;
      totalSpent += status.spent_paise;

      byCategory.push({
        category: getBudgetPayload(budget).category,
        budgeted_paise: getBudgetPayload(budget).amount_paise,
        spent_paise: status.spent_paise,
        remaining_paise: status.remaining_paise,
        percentage_used: status.percentage_used,
      });
    }

    const totalRemaining = totalBudgeted - totalSpent;
    const dailySafeToSpend = daysRemaining > 0 ? Math.floor(totalRemaining / daysRemaining) : 0;

    return {
      daily_safe_to_spend_paise: dailySafeToSpend,
      total_budgeted_paise: totalBudgeted,
      total_spent_paise: totalSpent,
      total_remaining_paise: totalRemaining,
      days_remaining: daysRemaining,
      by_category: byCategory,
    };
  }

  private getPeriodEnd(startMs: number, period: BudgetPeriod): number {
    const start = new Date(startMs);
    let end: Date;

    switch (period) {
      case "MONTHLY":
        end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59, 999);
        break;
      case "QUARTERLY":
        end = new Date(start.getFullYear(), start.getMonth() + 3, 0, 23, 59, 59, 999);
        break;
      case "YEARLY":
        end = new Date(start.getFullYear() + 1, 0, 0, 23, 59, 59, 999);
        break;
      default:
        end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59, 999);
    }

    return end.getTime();
  }

  private async sumExpensesForCategory(
    category: string,
    fromMs: number,
    toMs: number,
  ): Promise<number> {
    const entries = await this.ledgerService.listEntries({
      category,
      from_ms: fromMs,
      to_ms: toMs,
      limit: 10000,
    });

    let spent = 0;
    const seenGroups = new Set<string>();
    for (const entry of entries) {
      const payload = getEntryPayload(entry);
      if (payload.status === "VOIDED") continue;
      if (payload.entry_type === "EXPENSE" && !seenGroups.has(payload.entry_group_id)) {
        seenGroups.add(payload.entry_group_id);
        spent += Math.abs(payload.amount_paise);
      }
    }
    return spent;
  }

  private getPreviousPeriodStart(startMs: number, period: BudgetPeriod): number {
    const start = new Date(startMs);
    switch (period) {
      case "MONTHLY":
        return new Date(start.getFullYear(), start.getMonth() - 1, 1, 0, 0, 0, 0).getTime();
      case "QUARTERLY":
        return new Date(start.getFullYear(), start.getMonth() - 3, 1, 0, 0, 0, 0).getTime();
      case "YEARLY":
        return new Date(start.getFullYear() - 1, 0, 1, 0, 0, 0, 0).getTime();
      default:
        return new Date(start.getFullYear(), start.getMonth() - 1, 1, 0, 0, 0, 0).getTime();
    }
  }
}

import type { LedgerEntryPayload, RecurringFrequency, SubscriptionPayload } from "@spine/types";
import type { SqliteParam } from "../sqlite/executor.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export interface CreateSubscriptionInput {
  name: string;
  merchant?: string | null;
  amount_paise: number;
  currency?: string;
  frequency: RecurringFrequency;
  billing_day: number; // 1-28
  start_at_ms: number;
  end_at_ms?: number | null;
  category?: string | null;
  account_id?: string | null;
  reminder_days_before?: number;
  trigger_blocking_alert?: boolean;
}

export interface UpdateSubscriptionInput {
  name?: string;
  merchant?: string | null;
  amount_paise?: number;
  frequency?: RecurringFrequency;
  billing_day?: number;
  end_at_ms?: number | null;
  category?: string | null;
  account_id?: string | null;
  reminder_days_before?: number;
  trigger_blocking_alert?: boolean;
  is_active?: boolean;
  is_paused?: boolean;
}

export interface SubscriptionStatus {
  subscription: LocalEntityRecord;
  next_billing_ms: number;
  days_until_next: number;
  is_due_soon: boolean;
  is_overdue: boolean;
  total_paid_paise: number;
}

export interface UpcomingBilling {
  subscription: LocalEntityRecord;
  next_billing_ms: number;
  days_until: number;
}

function getSubscriptionPayload(record: LocalEntityRecord): SubscriptionPayload {
  return record.payload as unknown as SubscriptionPayload;
}

function getEntryPayload(record: LocalEntityRecord): LedgerEntryPayload {
  return record.payload as unknown as LedgerEntryPayload;
}

interface LedgerServiceForSubscription {
  listEntries(options: {
    account_id?: string;
    limit?: number;
  }): Promise<LocalEntityRecord[]>;
}

export class SubscriptionService {
  constructor(
    private db: LocalDatabase,
    private ledgerService: LedgerServiceForSubscription,
  ) {}

  async createSubscription(input: CreateSubscriptionInput): Promise<LocalEntityRecord> {
    const nowMs = Date.now();
    const payload: SubscriptionPayload = {
      name: input.name,
      merchant: input.merchant ?? null,
      amount_paise: input.amount_paise,
      currency: input.currency ?? "INR",
      frequency: input.frequency,
      billing_day: input.billing_day,
      start_at_ms: input.start_at_ms,
      end_at_ms: input.end_at_ms ?? null,
      category: input.category ?? null,
      account_id: input.account_id ?? null,
      reminder_days_before: input.reminder_days_before ?? 2,
      trigger_blocking_alert: input.trigger_blocking_alert ?? false,
      is_active: true,
      is_paused: false,
    };

    return this.db.upsertEntity("subscription", payload, { nowMs });
  }

  async updateSubscription(
    subscriptionId: string,
    input: UpdateSubscriptionInput,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("subscription", subscriptionId);
    if (!existing) return null;

    const merged: SubscriptionPayload = {
      ...getSubscriptionPayload(existing),
      ...input,
    };

    return this.db.upsertEntity("subscription", merged, { id: subscriptionId });
  }

  async deleteSubscription(subscriptionId: string): Promise<boolean> {
    return this.db.deleteEntity("subscription", subscriptionId);
  }

  async getSubscription(subscriptionId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("subscription", subscriptionId);
  }

  async listSubscriptions(
    options: {
      is_active?: boolean;
      is_paused?: boolean;
      category?: string;
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<LocalEntityRecord[]> {
    const where: Partial<Record<string, SqliteParam>> = {};
    if (options.is_active !== undefined) where.is_active = options.is_active ? 1 : 0;
    if (options.is_paused !== undefined) where.is_paused = options.is_paused ? 1 : 0;
    if (options.category) where.category = options.category;

    return this.db.listEntities("subscription", {
      where: where as Readonly<Partial<Record<string, SqliteParam>>>,
      limit: options.limit,
      offset: options.offset,
    });
  }

  async getActiveSubscriptions(): Promise<LocalEntityRecord[]> {
    return this.listSubscriptions({ is_active: true, is_paused: false });
  }

  async getSubscriptionStatus(subscriptionId: string): Promise<SubscriptionStatus | null> {
    const sub = await this.getSubscription(subscriptionId);
    if (!sub) return null;

    const nextBillingMs = this.getNextBillingDate(sub);
    const nowMs = Date.now();
    const daysUntil = Math.ceil((nextBillingMs - nowMs) / (24 * 60 * 60 * 1000));

    // Calculate total paid from ledger entries
    let totalPaid = 0;
    const accountId = getSubscriptionPayload(sub).account_id ?? undefined;
    if (accountId) {
      const entries = await this.ledgerService.listEntries({
        account_id: accountId,
        limit: 10000,
      });

      for (const entry of entries) {
        const payload = getEntryPayload(entry);
        // Match subscription by category and amount
        if (
          payload.category === getSubscriptionPayload(sub).category &&
          Math.abs(payload.amount_paise) === getSubscriptionPayload(sub).amount_paise
        ) {
          totalPaid += Math.abs(payload.amount_paise);
        }
      }
    }

    return {
      subscription: sub,
      next_billing_ms: nextBillingMs,
      days_until_next: daysUntil,
      is_due_soon: daysUntil <= getSubscriptionPayload(sub).reminder_days_before && daysUntil >= 0,
      is_overdue: daysUntil < 0 && getSubscriptionPayload(sub).is_active,
      total_paid_paise: totalPaid,
    };
  }

  async getUpcomingBillings(days = 30): Promise<UpcomingBilling[]> {
    const subs = await this.getActiveSubscriptions();
    const nowMs = Date.now();
    const cutoffMs = nowMs + days * 24 * 60 * 60 * 1000;

    const upcoming: UpcomingBilling[] = [];

    for (const sub of subs) {
      const nextBillingMs = this.getNextBillingDate(sub);
      if (nextBillingMs <= cutoffMs) {
        upcoming.push({
          subscription: sub,
          next_billing_ms: nextBillingMs,
          days_until: Math.ceil((nextBillingMs - nowMs) / (24 * 60 * 60 * 1000)),
        });
      }
    }

    // Sort by nearest due date
    upcoming.sort((a, b) => a.next_billing_ms - b.next_billing_ms);

    return upcoming;
  }

  async getMonthlyProjection(
    months = 12,
  ): Promise<
    Array<{ month: string; projected_paise: number; by_category: Record<string, number> }>
  > {
    const subs = await this.getActiveSubscriptions();
    const now = new Date();
    const results: Array<{
      month: string;
      projected_paise: number;
      by_category: Record<string, number>;
    }> = [];

    for (let i = 0; i < months; i++) {
      const year = now.getFullYear();
      const month = now.getMonth() + 1 + i;
      const adjustedYear = year + Math.floor((month - 1) / 12);
      const adjustedMonth = ((month - 1) % 12) + 1;

      const monthStart = new Date(adjustedYear, adjustedMonth - 1, 1);
      const monthEnd = new Date(adjustedYear, adjustedMonth, 0, 23, 59, 59, 999);

      let projected = 0;
      const byCategory: Record<string, number> = {};

      for (const sub of subs) {
        const payload = getSubscriptionPayload(sub);
        // Check if subscription is active during this month
        if (payload.start_at_ms > monthEnd.getTime()) continue;
        if (payload.end_at_ms !== null && payload.end_at_ms < monthStart.getTime()) continue;

        // Calculate how many times this subscription bills in this month
        const billingsInMonth = this.countBillingsInPeriod(
          sub,
          monthStart.getTime(),
          monthEnd.getTime(),
        );
        const amount = getSubscriptionPayload(sub).amount_paise * billingsInMonth;
        projected += amount;

        const cat = getSubscriptionPayload(sub).category ?? "Uncategorized";
        byCategory[cat] = (byCategory[cat] ?? 0) + amount;
      }

      results.push({
        month: `${adjustedYear}-${String(adjustedMonth).padStart(2, "0")}`,
        projected_paise: projected,
        by_category: byCategory,
      });
    }

    return results;
  }

  async checkAndCreateAlerts(subscriptionId: string): Promise<boolean> {
    const status = await this.getSubscriptionStatus(subscriptionId);
    if (!status) return false;

    const sub = status.subscription;
    if (
      getSubscriptionPayload(sub).trigger_blocking_alert &&
      (status.is_due_soon || status.is_overdue)
    ) {
      return true;
    }

    return false;
  }

  private getNextBillingDate(sub: LocalEntityRecord): number {
    const payload = getSubscriptionPayload(sub);
    const start = new Date(payload.start_at_ms);
    const billingDay = payload.billing_day;
    const now = new Date();
    const frequency = payload.frequency;

    // Start from the billing day of the current or next period
    let nextDate = new Date(now.getFullYear(), now.getMonth(), billingDay);

    // If today is past the billing day this month, move to next period
    if (nextDate <= now) {
      switch (frequency) {
        case "DAILY":
          nextDate.setDate(nextDate.getDate() + 1);
          break;
        case "WEEKLY":
          nextDate.setDate(nextDate.getDate() + 7);
          break;
        case "MONTHLY":
          nextDate.setMonth(nextDate.getMonth() + 1);
          break;
        case "QUARTERLY":
          nextDate.setMonth(nextDate.getMonth() + 3);
          break;
        case "YEARLY":
          nextDate.setFullYear(nextDate.getFullYear() + 1);
          break;
      }
    }

    // Ensure we don't go before start date
    if (nextDate < start) {
      nextDate = new Date(start);
      nextDate.setDate(billingDay);
    }

    // Check end date
    if (payload.end_at_ms && nextDate.getTime() > payload.end_at_ms) {
      return payload.end_at_ms;
    }

    return nextDate.getTime();
  }

  private countBillingsInPeriod(
    sub: LocalEntityRecord,
    periodStartMs: number,
    periodEndMs: number,
  ): number {
    const payload = getSubscriptionPayload(sub);
    const start = new Date(Math.max(payload.start_at_ms, periodStartMs));
    const end = payload.end_at_ms
      ? new Date(Math.min(payload.end_at_ms, periodEndMs))
      : new Date(periodEndMs);

    if (start > end) return 0;

    const frequency = payload.frequency;
    const billingDay = payload.billing_day;

    let count = 0;
    const current = new Date(start.getFullYear(), start.getMonth(), billingDay);

    // If the first billing day is before start, move to next
    if (current < start) {
      switch (frequency) {
        case "DAILY":
          current.setDate(current.getDate() + 1);
          break;
        case "WEEKLY":
          current.setDate(current.getDate() + 7);
          break;
        case "MONTHLY":
          current.setMonth(current.getMonth() + 1);
          break;
        case "QUARTERLY":
          current.setMonth(current.getMonth() + 3);
          break;
        case "YEARLY":
          current.setFullYear(current.getFullYear() + 1);
          break;
      }
    }

    while (current <= end) {
      count++;
      switch (frequency) {
        case "DAILY":
          current.setDate(current.getDate() + 1);
          break;
        case "WEEKLY":
          current.setDate(current.getDate() + 7);
          break;
        case "MONTHLY":
          current.setMonth(current.getMonth() + 1);
          break;
        case "QUARTERLY":
          current.setMonth(current.getMonth() + 3);
          break;
        case "YEARLY":
          current.setFullYear(current.getFullYear() + 1);
          break;
      }
    }

    return count;
  }
}

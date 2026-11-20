import type { CreditCardPayload, LedgerAccountPayload, LedgerEntryPayload } from "@spine/types";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export interface CreateCreditCardInput {
  account_id: string;
  statement_day: number; // 1-28
  payment_due_day: number; // 1-28
  utilization_alert_pct?: number;
  due_date_alert_days_before?: number;
  trigger_blocking_alert_on_due?: boolean;
  trigger_blocking_alert_on_utilization?: boolean;
  reward_program?: string | null;
}

export interface UpdateCreditCardInput {
  statement_day?: number;
  payment_due_day?: number;
  utilization_alert_pct?: number;
  due_date_alert_days_before?: number;
  trigger_blocking_alert_on_due?: boolean;
  trigger_blocking_alert_on_utilization?: boolean;
  reward_program?: string | null;
  reward_points?: number;
}

export interface CreditCardStatus {
  card: LocalEntityRecord;
  utilization_pct: number;
  days_until_due: number;
  is_due_soon: boolean;
  is_over_utilized: boolean;
  next_statement_date_ms: number;
  next_due_date_ms: number;
}

function getCreditCardPayload(record: LocalEntityRecord): CreditCardPayload {
  return record.payload as unknown as CreditCardPayload;
}

function getEntryPayload(record: LocalEntityRecord): LedgerEntryPayload {
  return record.payload as unknown as LedgerEntryPayload;
}

function getAccountPayload(record: LocalEntityRecord): LedgerAccountPayload {
  return record.payload as unknown as LedgerAccountPayload;
}

interface LedgerServiceForCreditCard {
  getAccount(id: string): Promise<LocalEntityRecord | null>;
  listEntries(options: {
    account_id?: string;
    limit?: number;
  }): Promise<LocalEntityRecord[]>;
}

export class CreditCardService {
  constructor(
    private db: LocalDatabase,
    private ledgerService: LedgerServiceForCreditCard,
  ) {}

  async createCreditCard(input: CreateCreditCardInput): Promise<LocalEntityRecord> {
    const nowMs = Date.now();
    const payload: CreditCardPayload = {
      account_id: input.account_id,
      statement_day: input.statement_day,
      payment_due_day: input.payment_due_day,
      current_statement_start_ms: null,
      current_statement_end_ms: null,
      current_billed_paise: 0,
      current_unbilled_paise: 0,
      last_payment_paise: null,
      last_payment_at_ms: null,
      utilization_alert_pct: input.utilization_alert_pct ?? 70,
      due_date_alert_days_before: input.due_date_alert_days_before ?? 3,
      trigger_blocking_alert_on_due: input.trigger_blocking_alert_on_due ?? true,
      trigger_blocking_alert_on_utilization: input.trigger_blocking_alert_on_utilization ?? false,
      reward_program: input.reward_program ?? null,
      reward_points: 0,
    };

    return this.db.upsertEntity("credit_card", payload, { nowMs });
  }

  async updateCreditCard(
    cardId: string,
    input: UpdateCreditCardInput,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("credit_card", cardId);
    if (!existing) return null;

    const merged: CreditCardPayload = {
      ...getCreditCardPayload(existing),
      ...input,
    };

    return this.db.upsertEntity("credit_card", merged, { id: cardId });
  }

  async deleteCreditCard(cardId: string): Promise<boolean> {
    return this.db.deleteEntity("credit_card", cardId);
  }

  async getCreditCard(cardId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("credit_card", cardId);
  }

  async getCreditCardByAccount(accountId: string): Promise<LocalEntityRecord | null> {
    const cards = await this.db.listEntities("credit_card", {
      where: { account_id: accountId },
      limit: 1,
    });
    return cards[0] ?? null;
  }

  async listCreditCards(): Promise<LocalEntityRecord[]> {
    return this.db.listEntities("credit_card", {});
  }

  /**
   * Recalculate statement periods and amounts based on ledger entries.
   * Should be called after new transactions are added.
   */
  async recalculateStatement(cardId: string): Promise<LocalEntityRecord | null> {
    const card = await this.getCreditCard(cardId);
    if (!card) return null;

    const account = await this.ledgerService.getAccount(getCreditCardPayload(card).account_id);
    if (!account) return null;

    // Get all entries for this credit card account
    const entries = await this.ledgerService.listEntries({
      account_id: getCreditCardPayload(card).account_id,
      limit: 10000,
    });

    // Calculate current cycle dates
    const now = new Date();
    const statementDay = getCreditCardPayload(card).statement_day;
    const paymentDueDay = getCreditCardPayload(card).payment_due_day;

    // Current statement start = last statement day
    const currentStatementStart = new Date(now.getFullYear(), now.getMonth(), statementDay);
    if (currentStatementStart > now) {
      currentStatementStart.setMonth(currentStatementStart.getMonth() - 1);
    }

    // Current statement end = next statement day - 1
    const currentStatementEnd = new Date(currentStatementStart);
    currentStatementEnd.setMonth(currentStatementEnd.getMonth() + 1);
    currentStatementEnd.setDate(currentStatementEnd.getDate() - 1);
    currentStatementEnd.setHours(23, 59, 59, 999);

    // Next due date
    const nextDueDate = new Date(currentStatementEnd);
    nextDueDate.setDate(paymentDueDay);
    if (nextDueDate <= currentStatementEnd) {
      nextDueDate.setMonth(nextDueDate.getMonth() + 1);
    }

    // Calculate billed (posted before statement end) and unbilled (after statement end)
    const statementEndMs = currentStatementEnd.getTime();
    let billed = 0;
    let unbilled = 0;

    for (const entry of entries) {
      const payload = getEntryPayload(entry);
      if (payload.status === "VOIDED") continue;
      // For credit card, negative amount = charge (credit to liability account)
      // Positive amount = payment (debit to liability account)
      if (payload.amount_paise < 0) {
        // This is a charge
        if (payload.occurred_at_ms <= statementEndMs) {
          billed += Math.abs(payload.amount_paise);
        } else {
          unbilled += Math.abs(payload.amount_paise);
        }
      } else if (payload.amount_paise > 0) {
        // This is a payment - reduces both billed and unbilled
        if (payload.occurred_at_ms <= statementEndMs) {
          billed = Math.max(0, billed - payload.amount_paise);
        } else {
          unbilled = Math.max(0, unbilled - payload.amount_paise);
        }
      }
    }

    // Update card with calculated values
    const updated = await this.db.upsertEntity(
      "credit_card",
      {
        ...getCreditCardPayload(card),
        current_statement_start_ms: currentStatementStart.getTime(),
        current_statement_end_ms: statementEndMs,
        current_billed_paise: billed,
        current_unbilled_paise: unbilled,
      },
      { id: cardId },
    );

    return updated;
  }

  async getCreditCardStatus(cardId: string): Promise<CreditCardStatus | null> {
    const card = await this.recalculateStatement(cardId);
    if (!card) return null;

    const account = await this.ledgerService.getAccount(getCreditCardPayload(card).account_id);
    if (!account) return null;

    const creditLimit = getAccountPayload(account).credit_limit_paise ?? 0;
    const totalBalance =
      getCreditCardPayload(card).current_billed_paise +
      getCreditCardPayload(card).current_unbilled_paise;
    const utilizationPct = creditLimit > 0 ? (totalBalance / creditLimit) * 100 : 0;

    const nowMs = Date.now();
    const dueDateMs = this.getNextDueDate(card).getTime();
    const daysUntilDue = Math.ceil((dueDateMs - nowMs) / (24 * 60 * 60 * 1000));

    return {
      card,
      utilization_pct: utilizationPct,
      days_until_due: daysUntilDue,
      is_due_soon: daysUntilDue <= getCreditCardPayload(card).due_date_alert_days_before,
      is_over_utilized: utilizationPct >= getCreditCardPayload(card).utilization_alert_pct,
      next_statement_date_ms: getCreditCardPayload(card).current_statement_end_ms ?? 0,
      next_due_date_ms: dueDateMs,
    };
  }

  async recordPayment(
    cardId: string,
    amountPaise: number,
    occurredAtMs: number = Date.now(),
  ): Promise<LocalEntityRecord | null> {
    const card = await this.getCreditCard(cardId);
    if (!card) return null;

    const updated = await this.db.upsertEntity(
      "credit_card",
      {
        ...getCreditCardPayload(card),
        last_payment_paise: amountPaise,
        last_payment_at_ms: occurredAtMs,
      },
      { id: cardId },
    );

    // The ledger entry creation is handled by the caller via LedgerService
    // This just updates the credit card tracker

    return updated;
  }

  private getNextDueDate(card: LocalEntityRecord): Date {
    const statementEndMs = getCreditCardPayload(card).current_statement_end_ms ?? Date.now();
    const statementEnd = new Date(statementEndMs);
    const dueDay = getCreditCardPayload(card).payment_due_day;

    const dueDate = new Date(statementEnd.getFullYear(), statementEnd.getMonth(), dueDay);
    if (dueDate <= statementEnd) {
      dueDate.setMonth(dueDate.getMonth() + 1);
    }

    return dueDate;
  }

  async checkAndCreateAlerts(cardId: string): Promise<{
    due_alert: boolean;
    utilization_alert: boolean;
  }> {
    const status = await this.getCreditCardStatus(cardId);
    if (!status) return { due_alert: false, utilization_alert: false };

    const card = status.card;
    const alerts = { due_alert: false, utilization_alert: false };

    // Check due date alert
    if (
      getCreditCardPayload(card).trigger_blocking_alert_on_due &&
      status.is_due_soon &&
      status.days_until_due >= 0
    ) {
      alerts.due_alert = true;
    }

    // Check utilization alert
    if (
      getCreditCardPayload(card).trigger_blocking_alert_on_utilization &&
      status.is_over_utilized
    ) {
      alerts.utilization_alert = true;
    }

    return alerts;
  }
}

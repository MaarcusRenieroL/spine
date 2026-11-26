import type { LedgerEntryPayload, LoanEmiPayload } from "@spine/types";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export interface CreateLoanEmiInput {
  account_id: string;
  original_principal_paise: number;
  interest_rate_annual_bps: number; // basis points (e.g., 1050 = 10.50%)
  tenure_months: number;
  emi_amount_paise: number;
  next_due_at_ms: number;
  due_date_alert_days_before?: number;
  trigger_blocking_alert_on_due?: boolean;
}

export interface UpdateLoanEmiInput {
  interest_rate_annual_bps?: number;
  tenure_months?: number;
  emi_amount_paise?: number;
  next_due_at_ms?: number;
  due_date_alert_days_before?: number;
  trigger_blocking_alert_on_due?: boolean;
}

export interface LoanEmiStatus {
  loan: LocalEntityRecord;
  progress_pct: number;
  months_remaining: number;
  next_due_date: Date;
  is_due_soon: boolean;
  total_interest_paid_paise: number;
  estimated_total_interest_paise: number;
}

export interface PaymentScheduleEntry {
  due_at_ms: number;
  principal_paise: number;
  interest_paise: number;
  total_paise: number;
  remaining_principal_paise: number;
}

function getLoanEmiPayload(record: LocalEntityRecord): LoanEmiPayload {
  return record.payload as unknown as LoanEmiPayload;
}

function getEntryPayload(record: LocalEntityRecord): LedgerEntryPayload {
  return record.payload as unknown as LedgerEntryPayload;
}

interface LedgerServiceForLoanEmi {
  getAccount(id: string): Promise<LocalEntityRecord | null>;
  listEntries(options: {
    account_id?: string;
    limit?: number;
  }): Promise<LocalEntityRecord[]>;
}

export class LoanEmiService {
  constructor(
    private db: LocalDatabase,
    private ledgerService: LedgerServiceForLoanEmi,
  ) {}

  async createLoanEmi(input: CreateLoanEmiInput): Promise<LocalEntityRecord> {
    const nowMs = Date.now();
    const payload: LoanEmiPayload = {
      account_id: input.account_id,
      original_principal_paise: input.original_principal_paise,
      interest_rate_annual_bps: input.interest_rate_annual_bps,
      tenure_months: input.tenure_months,
      emi_amount_paise: input.emi_amount_paise,
      remaining_principal_paise: input.original_principal_paise,
      remaining_tenure_months: input.tenure_months,
      next_due_at_ms: input.next_due_at_ms,
      total_paid_paise: 0,
      total_interest_paid_paise: 0,
      last_payment_paise: null,
      last_payment_at_ms: null,
      due_date_alert_days_before: input.due_date_alert_days_before ?? 3,
      trigger_blocking_alert_on_due: input.trigger_blocking_alert_on_due ?? true,
    };

    return this.db.upsertEntity("loan_emi", payload, { nowMs });
  }

  async updateLoanEmi(
    loanId: string,
    input: UpdateLoanEmiInput,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("loan_emi", loanId);
    if (!existing) return null;

    const merged: LoanEmiPayload = {
      ...getLoanEmiPayload(existing),
      ...input,
    };

    return this.db.upsertEntity("loan_emi", merged, { id: loanId });
  }

  async deleteLoanEmi(loanId: string): Promise<boolean> {
    return this.db.deleteEntity("loan_emi", loanId);
  }

  async getLoanEmi(loanId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("loan_emi", loanId);
  }

  async getLoanEmiByAccount(accountId: string): Promise<LocalEntityRecord | null> {
    const loans = await this.db.listEntities("loan_emi", {
      where: { account_id: accountId },
      limit: 1,
    });
    return loans[0] ?? null;
  }

  async listLoanEmis(): Promise<LocalEntityRecord[]> {
    return this.db.listEntities("loan_emi", {});
  }

  /**
   * Recalculate loan state based on ledger payments.
   * Should be called after new payment entries are added.
   */
  async recalculateLoan(loanId: string): Promise<LocalEntityRecord | null> {
    const loan = await this.getLoanEmi(loanId);
    if (!loan) return null;

    const account = await this.ledgerService.getAccount(getLoanEmiPayload(loan).account_id);
    if (!account) return null;

    // Get all payment entries for this loan account
    const entries = await this.ledgerService.listEntries({
      account_id: getLoanEmiPayload(loan).account_id,
      limit: 10000,
    });

    let totalPaid = 0;
    let totalInterestPaid = 0;
    let lastPaymentAmount: number | null = null;
    let lastPaymentAt: number | null = null;

    // Calculate interest and principal for each payment
    let remainingPrincipal = getLoanEmiPayload(loan).original_principal_paise;
    const monthlyRate = getLoanEmiPayload(loan).interest_rate_annual_bps / 10000 / 12; // monthly rate as decimal

    // Sort entries by date
    entries.sort((a, b) => getEntryPayload(a).occurred_at_ms - getEntryPayload(b).occurred_at_ms);

    for (const entry of entries) {
      const payload = getEntryPayload(entry);
      if (payload.status === "VOIDED") continue;
      if (payload.amount_paise > 0) {
        // This is a payment (debit to liability account)
        const paymentAmount = payload.amount_paise;
        const interestDue = Math.round(remainingPrincipal * monthlyRate);
        const principalPaid = Math.max(
          0,
          Math.min(paymentAmount - interestDue, remainingPrincipal),
        );
        const actualInterest = paymentAmount - principalPaid;

        totalPaid += paymentAmount;
        totalInterestPaid += actualInterest;
        remainingPrincipal = Math.max(0, remainingPrincipal - principalPaid);
        lastPaymentAmount = paymentAmount;
        lastPaymentAt = payload.occurred_at_ms;
      }
    }

    const remainingTenure = this.calculateRemainingTenure(
      remainingPrincipal,
      getLoanEmiPayload(loan).emi_amount_paise,
      monthlyRate,
    );

    const updated = await this.db.upsertEntity(
      "loan_emi",
      {
        ...getLoanEmiPayload(loan),
        remaining_principal_paise: remainingPrincipal,
        remaining_tenure_months: remainingTenure,
        total_paid_paise: totalPaid,
        total_interest_paid_paise: totalInterestPaid,
        last_payment_paise: lastPaymentAmount,
        last_payment_at_ms: lastPaymentAt,
        next_due_at_ms: getLoanEmiPayload(loan).next_due_at_ms,
      },
      { id: loanId },
    );

    return updated;
  }

  async getLoanEmiStatus(loanId: string): Promise<LoanEmiStatus | null> {
    const loan = await this.recalculateLoan(loanId);
    if (!loan) return null;

    const payload = getLoanEmiPayload(loan);
    const progressPct =
      payload.original_principal_paise > 0
        ? ((payload.original_principal_paise - payload.remaining_principal_paise) /
            payload.original_principal_paise) *
          100
        : 100;

    const monthlyRate = payload.interest_rate_annual_bps / 10000 / 12;
    const estimatedTotalInterest = this.calculateTotalInterest(
      payload.original_principal_paise,
      payload.emi_amount_paise,
      monthlyRate,
    );

    const nowMs = Date.now();
    const dueDate = new Date(payload.next_due_at_ms);
    const daysUntilDue = Math.ceil((dueDate.getTime() - nowMs) / (24 * 60 * 60 * 1000));

    return {
      loan,
      progress_pct: progressPct,
      months_remaining: payload.remaining_tenure_months,
      next_due_date: dueDate,
      is_due_soon: daysUntilDue <= payload.due_date_alert_days_before && daysUntilDue >= 0,
      total_interest_paid_paise: payload.total_interest_paid_paise,
      estimated_total_interest_paise: estimatedTotalInterest,
    };
  }

  async recordPayment(
    loanId: string,
    amountPaise: number,
    occurredAtMs: number = Date.now(),
  ): Promise<LocalEntityRecord | null> {
    const loan = await this.getLoanEmi(loanId);
    if (!loan) return null;

    const updated = await this.db.upsertEntity(
      "loan_emi",
      {
        ...getLoanEmiPayload(loan),
        last_payment_paise: amountPaise,
        last_payment_at_ms: occurredAtMs,
      },
      { id: loanId },
    );

    // The ledger entry creation is handled by the caller via LedgerService
    return updated;
  }

  async getPaymentSchedule(loanId: string): Promise<PaymentScheduleEntry[]> {
    const loan = await this.getLoanEmi(loanId);
    if (!loan) return [];

    const payload = getLoanEmiPayload(loan);
    const schedule: PaymentScheduleEntry[] = [];
    let remainingPrincipal = payload.remaining_principal_paise;
    const emi = payload.emi_amount_paise;
    const monthlyRate = payload.interest_rate_annual_bps / 10000 / 12;
    const dueDate = new Date(payload.next_due_at_ms);

    for (let i = 0; i < payload.remaining_tenure_months; i++) {
      if (remainingPrincipal <= 0) break;
      const interestDue = Math.round(remainingPrincipal * monthlyRate);
      const principalPaid = Math.max(0, Math.min(emi - interestDue, remainingPrincipal));
      const totalPayment = principalPaid + interestDue;

      schedule.push({
        due_at_ms: dueDate.getTime(),
        principal_paise: principalPaid,
        interest_paise: interestDue,
        total_paise: totalPayment,
        remaining_principal_paise: remainingPrincipal - principalPaid,
      });

      remainingPrincipal -= principalPaid;
      dueDate.setMonth(dueDate.getMonth() + 1);
    }

    return schedule;
  }

  async checkAndCreateAlert(loanId: string): Promise<boolean> {
    const status = await this.getLoanEmiStatus(loanId);
    if (!status) return false;

    const loan = status.loan;
    if (getLoanEmiPayload(loan).trigger_blocking_alert_on_due && status.is_due_soon) {
      return true;
    }

    return false;
  }

  private calculateRemainingTenure(
    remainingPrincipal: number,
    emi: number,
    monthlyRate: number,
  ): number {
    if (remainingPrincipal <= 0) return 0;
    if (emi <= 0) return 999; // Never pays off
    if (monthlyRate <= 0) {
      return Math.ceil(remainingPrincipal / emi);
    }
    if (emi <= remainingPrincipal * monthlyRate) return 999; // Never pays off

    // Formula: n = -log(1 - r*P/EMI) / log(1 + r)
    const numerator = Math.log(1 - (monthlyRate * remainingPrincipal) / emi);
    const denominator = Math.log(1 + monthlyRate);
    const months = Math.ceil(-numerator / denominator);

    return Math.max(0, months);
  }

  private calculateNextDueDate(lastDueMs: number, hasRemaining: boolean): number {
    if (!hasRemaining) return lastDueMs;

    const nextDue = new Date(lastDueMs);
    nextDue.setMonth(nextDue.getMonth() + 1);
    return nextDue.getTime();
  }

  private calculateTotalInterest(principal: number, emi: number, monthlyRate: number): number {
    if (principal <= 0) return 0;
    const tenure = this.calculateRemainingTenure(principal, emi, monthlyRate);
    if (tenure >= 999) return -1; // Infinite

    return emi * tenure - principal;
  }
}

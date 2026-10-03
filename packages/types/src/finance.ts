import { z } from "zod";
import { SyncEntityTypeSchema } from "./entity-types.js";
import type { SyncColumns } from "./sync.js";

/**
 * Account types for the double-entry ledger.
 * ASSET = money you have (bank, cash, upi)
 * LIABILITY = money you owe (credit card, loan)
 * EQUITY = net worth (opening balance, retained earnings)
 * INCOME = money coming in (salary, interest, rewards)
 * EXPENSE = money going out (groceries, rent, entertainment)
 */
export const LedgerAccountTypeSchema = z.enum([
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "INCOME",
  "EXPENSE",
]);
export type LedgerAccountType = z.infer<typeof LedgerAccountTypeSchema>;

/**
 * Account sub-types for UI grouping and defaults.
 */
export const LedgerAccountSubTypeSchema = z.enum([
  "BANK",
  "UPI",
  "CASH_IN_HAND",
  "CREDIT_CARD",
  "LOAN",
  "INCOME",
  "EXPENSE",
  "EQUITY",
]);
export type LedgerAccountSubType = z.infer<typeof LedgerAccountSubTypeSchema>;

/**
 * Entry types for the ledger.
 */
export const LedgerEntryTypeSchema = z.enum(["EXPENSE", "INCOME", "TRANSFER", "EXCHANGE"]);
export type LedgerEntryType = z.infer<typeof LedgerEntryTypeSchema>;

/**
 * Transaction status.
 */
export const LedgerEntryStatusSchema = z.enum(["PENDING", "POSTED", "VOIDED"]);
export type LedgerEntryStatus = z.infer<typeof LedgerEntryStatusSchema>;

/**
 * Budget period.
 */
export const BudgetPeriodSchema = z.enum(["MONTHLY", "QUARTERLY", "YEARLY"]);
export type BudgetPeriod = z.infer<typeof BudgetPeriodSchema>;

/**
 * Credit card statement cycle anchor.
 */
export const StatementCycleAnchorSchema = z.enum(["DAY_OF_MONTH", "DAY_OF_WEEK"]);
export type StatementCycleAnchor = z.infer<typeof StatementCycleAnchorSchema>;

/**
 * Recurring frequency for subscriptions and rules.
 */
export const RecurringFrequencySchema = z.enum([
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "YEARLY",
]);
export type RecurringFrequency = z.infer<typeof RecurringFrequencySchema>;

/**
 * Syncable database payload for `ledger_account`.
 * All amounts stored as integer paise (1 INR = 100 paise).
 */
export const LedgerAccountPayloadSchema = z.object({
  name: z.string().min(1).max(120),
  type: LedgerAccountTypeSchema,
  sub_type: LedgerAccountSubTypeSchema,
  currency: z.string().length(3).default("INR"),
  // Current balance in paise (for asset/liability accounts)
  balance_paise: z.number().int().default(0),
  // For credit cards: credit limit in paise
  credit_limit_paise: z.number().int().nullable().default(null),
  // For loans: original principal in paise
  principal_paise: z.number().int().nullable().default(null),
  // For loans: remaining tenure in months
  remaining_tenure_months: z.number().int().positive().nullable().default(null),
  // For loans: EMI amount in paise
  emi_amount_paise: z.number().int().nullable().default(null),
  // Account metadata
  institution: z.string().nullable().default(null),
  account_number_last4: z.string().nullable().default(null),
  upi_id: z.string().nullable().default(null),
  // Display
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .nullable()
    .default(null),
  icon: z.string().nullable().default(null),
  sort_order: z.number().int().default(0),
  // Flags
  is_hidden: z.boolean().default(false),
  is_closed: z.boolean().default(false),
  // Budgeting
  monthly_budget_paise: z.number().int().nullable().default(null),
});
export type LedgerAccountPayload = z.infer<typeof LedgerAccountPayloadSchema>;
export type LedgerAccountRecord = SyncColumns & LedgerAccountPayload;

/**
 * Syncable database payload for `ledger_entry`.
 * Double-entry: every entry has at least two legs (postings) that sum to zero.
 * This payload represents ONE leg; the other leg(s) are separate rows with same
 * entry_group_id. For transfers, two legs (asset → asset/liability).
 * For income/expense, two legs (income/expense account ↔ asset/liability).
 */
export const LedgerEntryPayloadSchema = z.object({
  // Links all legs of the same logical transaction
  entry_group_id: z.string().min(1),
  // Which leg number this is (1, 2, 3... for multi-split)
  leg_number: z.number().int().positive(),
  // Total number of legs in this entry group
  total_legs: z.number().int().positive().default(2),

  entry_type: LedgerEntryTypeSchema,
  status: LedgerEntryStatusSchema.default("POSTED"),

  // The account this leg affects
  account_id: z.string().min(1),

  // Amount in paise (positive for debit to this account, negative for credit)
  // ASSET/EXPENSE increase on debit (positive), LIABILITY/INCOME/EQUITY increase on credit (negative)
  amount_paise: z.number().int(),

  // Optional: counterparty account for display (the "other side")
  counterparty_account_id: z.string().nullable().default(null),

  // Transaction metadata
  note: z.string().max(500).nullable().default(null),
  merchant: z.string().max(120).nullable().default(null),
  category: z.string().max(60).nullable().default(null),
  tags: z.array(z.string().max(30)).default([]),

  // Dates
  occurred_at_ms: z.number().int().positive(),
  posted_at_ms: z.number().int().positive().nullable().default(null),

  // Reconciliation
  is_reconciled: z.boolean().default(false),
  reconciled_at_ms: z.number().int().nullable().default(null),

  // Source tracking
  source: z.enum(["MANUAL", "EMAIL", "SMS", "SHORTCUTS", "PDF_CSV", "RULE"]).default("MANUAL"),
  source_ref: z.string().nullable().default(null), // e.g., email message-id, SMS id
  deduplication_hash: z.string().max(64).nullable().default(null), // SHA-256 for dedup

  // Links to other entities
  credit_card_id: z.string().nullable().default(null),
  loan_emi_id: z.string().nullable().default(null),
  subscription_id: z.string().nullable().default(null),
});
export type LedgerEntryPayload = z.infer<typeof LedgerEntryPayloadSchema>;
export type LedgerEntryRecord = SyncColumns & LedgerEntryPayload;

/**
 * Syncable database payload for `ledger_rule`.
 * Auto-categorization rules: IF condition THEN set category/tags/account.
 */
export const LedgerRulePayloadSchema = z.object({
  name: z.string().min(1).max(80),
  is_enabled: z.boolean().default(true),
  priority: z.number().int().min(0).max(100).default(50),

  // Conditions (all must match)
  match_merchant_contains: z.string().nullable().default(null),
  match_merchant_regex: z.string().nullable().default(null),
  match_note_contains: z.string().nullable().default(null),
  match_amount_min_paise: z.number().int().nullable().default(null),
  match_amount_max_paise: z.number().int().nullable().default(null),
  match_account_id: z.string().nullable().default(null),
  match_source: z.string().nullable().default(null),

  // Actions (applied when conditions match)
  set_category: z.string().max(60).nullable().default(null),
  set_tags: z.array(z.string().max(30)).default([]),
  set_account_id: z.string().nullable().default(null), // for default destination account
  set_counterparty_account_id: z.string().nullable().default(null),
});
export type LedgerRulePayload = z.infer<typeof LedgerRulePayloadSchema>;
export type LedgerRuleRecord = SyncColumns & LedgerRulePayload;

/**
 * Syncable database payload for `budget`.
 * Monthly category budgets with rollover and safe-to-spend.
 */
export const BudgetPayloadSchema = z.object({
  category: z.string().min(1).max(60),
  period: BudgetPeriodSchema.default("MONTHLY"),
  // Budget period anchor (e.g., 2025-01 for January 2025)
  period_start_ms: z.number().int().positive(),
  // Budgeted amount in paise
  amount_paise: z.number().int().positive(),
  // Rollover unused amount to next period
  rollover_enabled: z.boolean().default(true),
  // Alert threshold (percentage of budget used)
  alert_threshold_pct: z.number().int().min(1).max(100).default(80),
  // Whether this budget triggers blocking alerts
  trigger_blocking_alert: z.boolean().default(false),
});
export type BudgetPayload = z.infer<typeof BudgetPayloadSchema>;
export type BudgetRecord = SyncColumns & BudgetPayload;

/**
 * Syncable database payload for `credit_card`.
 * Credit card tracker with statement cycle, due dates, utilization.
 */
export const CreditCardPayloadSchema = z.object({
  account_id: z.string().min(1), // Links to ledger_account (sub_type=CREDIT_CARD)

  // Statement cycle
  statement_day: z.number().int().min(1).max(28), // Day of month statement generates
  payment_due_day: z.number().int().min(1).max(28), // Day of month payment due

  // Current cycle tracking (denormalized for quick access)
  current_statement_start_ms: z.number().int().nullable().default(null),
  current_statement_end_ms: z.number().int().nullable().default(null),
  current_billed_paise: z.number().int().default(0),
  current_unbilled_paise: z.number().int().default(0),
  last_payment_paise: z.number().int().nullable().default(null),
  last_payment_at_ms: z.number().int().nullable().default(null),

  // Alerts
  utilization_alert_pct: z.number().int().min(1).max(100).default(70),
  due_date_alert_days_before: z.number().int().min(0).max(14).default(3),
  trigger_blocking_alert_on_due: z.boolean().default(true),
  trigger_blocking_alert_on_utilization: z.boolean().default(false),

  // Rewards / perks (optional)
  reward_program: z.string().nullable().default(null),
  reward_points: z.number().int().default(0),
});
export type CreditCardPayload = z.infer<typeof CreditCardPayloadSchema>;
export type CreditCardRecord = SyncColumns & CreditCardPayload;

/**
 * Syncable database payload for `loan_emi`.
 * Loan/EMI tracker with payment calendar.
 */
export const LoanEmiPayloadSchema = z.object({
  account_id: z.string().min(1), // Links to ledger_account (sub_type=LOAN)

  // Loan details
  original_principal_paise: z.number().int().positive(),
  interest_rate_annual_bps: z.number().int().nonnegative(), // basis points (e.g., 1050 = 10.50%)
  tenure_months: z.number().int().positive(),
  emi_amount_paise: z.number().int().positive(),

  // Current state
  remaining_principal_paise: z.number().int().nonnegative(),
  remaining_tenure_months: z.number().int().nonnegative(),
  next_due_at_ms: z.number().int().positive(),

  // Payment tracking
  total_paid_paise: z.number().int().default(0),
  total_interest_paid_paise: z.number().int().default(0),
  last_payment_paise: z.number().int().nullable().default(null),
  last_payment_at_ms: z.number().int().nullable().default(null),

  // Alerts
  due_date_alert_days_before: z.number().int().min(0).max(14).default(3),
  trigger_blocking_alert_on_due: z.boolean().default(true),
});
export type LoanEmiPayload = z.infer<typeof LoanEmiPayloadSchema>;
export type LoanEmiRecord = SyncColumns & LoanEmiPayload;

/**
 * Syncable database payload for `subscription`.
 * Recurring bills/subscriptions calendar.
 */
export const SubscriptionPayloadSchema = z.object({
  name: z.string().min(1).max(100),
  merchant: z.string().max(120).nullable().default(null),

  // Amount and billing
  amount_paise: z.number().int().positive(),
  currency: z.string().length(3).default("INR"),
  frequency: RecurringFrequencySchema.default("MONTHLY"),
  billing_day: z.number().int().min(1).max(28), // Day of month/period

  // Date range
  start_at_ms: z.number().int().positive(),
  end_at_ms: z.number().int().nullable().default(null), // null = ongoing

  // Category & account
  category: z.string().max(60).nullable().default(null),
  account_id: z.string().nullable().default(null), // Payment source account

  // Alerts
  reminder_days_before: z.number().int().min(0).max(14).default(2),
  trigger_blocking_alert: z.boolean().default(false),

  // Status
  is_active: z.boolean().default(true),
  is_paused: z.boolean().default(false),
});
export type SubscriptionPayload = z.infer<typeof SubscriptionPayloadSchema>;
export type SubscriptionRecord = SyncColumns & SubscriptionPayload;

/**
 * IOU / Split Expense direction and status.
 */
export const IouDirectionSchema = z.enum(["LENT", "BORROWED"]);
export type IouDirection = z.infer<typeof IouDirectionSchema>;

export const IouStatusSchema = z.enum(["OPEN", "PARTIAL", "SETTLED"]);
export type IouStatus = z.infer<typeof IouStatusSchema>;

/**
 * Syncable database payload for `finance_iou`.
 * Tracks money lent to or borrowed from friends/contacts.
 */
export const FinanceIouPayloadSchema = z.object({
  person_name: z.string().min(1).max(120),
  contact_id: z.string().nullable().default(null),
  direction: IouDirectionSchema,
  total_amount_paise: z.number().int().positive(),
  settled_amount_paise: z.number().int().nonnegative().default(0),
  currency: z.string().length(3).default("INR"),
  note: z.string().max(500).nullable().default(null),
  occurred_at_ms: z.number().int().positive(),
  due_at_ms: z.number().int().nullable().default(null),
  status: IouStatusSchema.default("OPEN"),
  account_id: z.string().nullable().default(null),
  trigger_blocking_alert: z.boolean().default(false),
});
export type FinanceIouPayload = z.infer<typeof FinanceIouPayloadSchema>;
export type FinanceIouRecord = SyncColumns & FinanceIouPayload;

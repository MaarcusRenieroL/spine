import type {
  BudgetPeriod,
  IouDirection,
  LedgerAccountSubType,
  LedgerAccountType,
  RecurringFrequency,
} from "@spine/types";
import type { FinanceAccount, FinanceTransaction } from "../../state/finance-store";
import type { SelectOption } from "../ui";

export type FinanceEntityKind =
  | "account"
  | "transaction"
  | "budget"
  | "credit_card"
  | "loan"
  | "subscription"
  | "rule"
  | "iou";

export const IOU_DIRECTION_OPTIONS: readonly SelectOption<IouDirection>[] = [
  { value: "LENT", label: "Lent (Owed to me)" },
  { value: "BORROWED", label: "Borrowed (I owe)" },
];

export const ACCOUNT_TYPE_OPTIONS: readonly SelectOption<LedgerAccountType>[] = [
  { value: "ASSET", label: "Asset (Bank, Cash, UPI)" },
  { value: "LIABILITY", label: "Liability (Card, Loan)" },
];

export const ACCOUNT_SUBTYPE_OPTIONS: readonly SelectOption<LedgerAccountSubType>[] = [
  { value: "BANK", label: "Bank Account" },
  { value: "UPI", label: "UPI Wallet" },
  { value: "CASH_IN_HAND", label: "Cash in Hand" },
  { value: "CREDIT_CARD", label: "Credit Card" },
  { value: "LOAN", label: "Loan" },
];

export const EXPENSE_CATEGORIES: readonly SelectOption<string>[] = [
  { value: "Food", label: "Food & Dining" },
  { value: "Groceries", label: "Groceries" },
  { value: "Transport", label: "Transport & Fuel" },
  { value: "Housing", label: "Rent & Housing" },
  { value: "Utilities", label: "Bills & Utilities" },
  { value: "Shopping", label: "Shopping" },
  { value: "Health", label: "Health & Medical" },
  { value: "Entertainment", label: "Entertainment" },
  { value: "Subscriptions", label: "Subscriptions" },
  { value: "Travel", label: "Travel" },
  { value: "Education", label: "Education" },
  { value: "Other", label: "Other" },
];

export const INCOME_CATEGORIES: readonly SelectOption<string>[] = [
  { value: "Salary", label: "Salary" },
  { value: "Freelance", label: "Freelance" },
  { value: "Interest", label: "Interest & Dividends" },
  { value: "Refund", label: "Refund & Cashback" },
  { value: "Gift", label: "Gift" },
  { value: "Other", label: "Other" },
];

export const BUDGET_PERIOD_OPTIONS: readonly SelectOption<BudgetPeriod>[] = [
  { value: "MONTHLY", label: "Monthly" },
  { value: "QUARTERLY", label: "Quarterly" },
  { value: "YEARLY", label: "Yearly" },
];

export const FREQUENCY_OPTIONS: readonly SelectOption<RecurringFrequency>[] = [
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "QUARTERLY", label: "Quarterly" },
  { value: "YEARLY", label: "Yearly" },
];

export function formatPaise(paise: number, options?: { showPlus?: boolean }): string {
  const sign = paise < 0 ? "−" : options?.showPlus && paise > 0 ? "+" : "";
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const paisa = abs % 100;
  const formattedRupees = rupees.toLocaleString("en-IN");
  return `${sign}₹${formattedRupees}.${paisa.toString().padStart(2, "0")}`;
}

export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "").trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100);
}

export function paiseToRupeeInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return "";
  return (paise / 100).toFixed(2).replace(/\.00$/, "");
}

export function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatMsToDateInput(ms: number | null | undefined): string {
  if (!ms) return "";
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseDateInputToMs(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Parse YYYY-MM-DD as local calendar date anchored at local noon
  // to avoid timezone drift (matching packages/core/src/habits/date-utils.ts convention)
  const isoDateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateMatch) {
    const year = Number(isoDateMatch[1]);
    const month = Number(isoDateMatch[2]);
    const day = Number(isoDateMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return new Date(year, month - 1, day, 12, 0, 0, 0).getTime();
    }
  }

  // Graceful fallback for other valid date strings (ISO with time, etc.)
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatMonthLabel(year: number, month: number): string {
  return new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "short" });
}

export interface GroupedTransaction {
  entryGroupId: string;
  entryType: string;
  status: string;
  primaryLeg: FinanceTransaction;
  legs: FinanceTransaction[];
  displayAmountPaise: number;
  accountName: string;
  merchantOrNote: string;
  category: string;
  occurredAtMs: number;
}

export function groupTransactions(
  entries: readonly FinanceTransaction[],
  accountMap: ReadonlyMap<string, FinanceAccount>,
): GroupedTransaction[] {
  const byGroup = new Map<string, FinanceTransaction[]>();
  for (const entry of entries) {
    const gid = entry.payload.entry_group_id;
    const list = byGroup.get(gid) ?? [];
    list.push(entry);
    byGroup.set(gid, list);
  }

  const grouped: GroupedTransaction[] = [];
  for (const [entryGroupId, legs] of byGroup.entries()) {
    legs.sort((a, b) => a.payload.leg_number - b.payload.leg_number);
    // Prefer a non-hidden user account leg if present; otherwise leg 1
    const primaryLeg = legs.find((l) => accountMap.has(l.payload.account_id)) ?? legs[0]!;
    const p = primaryLeg.payload;
    const accountName = accountMap.get(p.account_id)?.payload.name ?? "Account";
    const displayAmountPaise =
      p.entry_type === "EXPENSE"
        ? -Math.abs(p.amount_paise)
        : p.entry_type === "INCOME"
          ? Math.abs(p.amount_paise)
          : p.amount_paise;

    grouped.push({
      entryGroupId,
      entryType: p.entry_type,
      status: p.status,
      primaryLeg,
      legs,
      displayAmountPaise,
      accountName,
      merchantOrNote: p.merchant ?? p.note ?? p.category ?? "Transaction",
      category: p.category ?? "Uncategorized",
      occurredAtMs: p.occurred_at_ms,
    });
  }

  return grouped.sort((a, b) => b.occurredAtMs - a.occurredAtMs);
}

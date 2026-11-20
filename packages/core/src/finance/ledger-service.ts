import type {
  LedgerAccountPayload,
  LedgerAccountSubType,
  LedgerAccountType,
  LedgerEntryPayload,
  LedgerEntryStatus,
  LedgerEntryType,
} from "@spine/types";
import type { SqliteParam } from "../sqlite/executor.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export interface CreateAccountInput {
  name: string;
  type: LedgerAccountType;
  sub_type: LedgerAccountSubType;
  currency?: string;
  balance_paise?: number;
  credit_limit_paise?: number | null;
  principal_paise?: number | null;
  remaining_tenure_months?: number | null;
  emi_amount_paise?: number | null;
  institution?: string | null;
  account_number_last4?: string | null;
  upi_id?: string | null;
  color?: string | null;
  icon?: string | null;
  sort_order?: number;
  monthly_budget_paise?: number | null;
}

export interface UpdateAccountInput {
  name?: string;
  balance_paise?: number;
  credit_limit_paise?: number | null;
  principal_paise?: number | null;
  remaining_tenure_months?: number | null;
  emi_amount_paise?: number | null;
  institution?: string | null;
  account_number_last4?: string | null;
  upi_id?: string | null;
  color?: string | null;
  icon?: string | null;
  sort_order?: number;
  is_hidden?: boolean;
  is_closed?: boolean;
  monthly_budget_paise?: number | null;
}

export interface CreateEntryInput {
  entry_type: LedgerEntryType;
  status?: LedgerEntryStatus;
  legs: Array<{
    account_id: string;
    amount_paise: number; // positive = debit to this account
    counterparty_account_id?: string | null;
    category?: string | null;
  }>;
  note?: string | null;
  merchant?: string | null;
  category?: string | null;
  tags?: string[];
  occurred_at_ms: number;
  posted_at_ms?: number | null;
  source?: "MANUAL" | "EMAIL" | "SMS" | "SHORTCUTS" | "PDF_CSV" | "RULE";
  source_ref?: string | null;
  deduplication_hash?: string | null;
  credit_card_id?: string | null;
  loan_emi_id?: string | null;
  subscription_id?: string | null;
}

export interface EntryGroup {
  entry_group_id: string;
  entry_type: LedgerEntryType;
  legs: Array<{
    id: string;
    leg_number: number;
    total_legs: number;
    account_id: string;
    amount_paise: number;
    counterparty_account_id: string | null;
    note: string | null;
    merchant: string | null;
    category: string | null;
    tags: string[];
    occurred_at_ms: number;
    posted_at_ms: number | null;
    status: LedgerEntryStatus;
    is_reconciled: boolean;
    reconciled_at_ms: number | null;
    source: string;
    source_ref: string | null;
    deduplication_hash: string | null;
    credit_card_id: string | null;
    loan_emi_id: string | null;
    subscription_id: string | null;
  }>;
}

export interface AccountBalance {
  account_id: string;
  balance_paise: number;
  as_of_ms: number;
}

export interface MonthlySummary {
  year: number;
  month: number; // 1-12
  total_income_paise: number;
  total_expense_paise: number;
  net_paise: number;
  by_category: Record<string, { income_paise: number; expense_paise: number }>;
}

// Type-safe payload accessors
function getAccountPayload(record: LocalEntityRecord): LedgerAccountPayload {
  return record.payload as unknown as LedgerAccountPayload;
}

function getEntryPayload(record: LocalEntityRecord): LedgerEntryPayload {
  return record.payload as unknown as LedgerEntryPayload;
}

export class LedgerService {
  constructor(private db: LocalDatabase) {}

  // ==================== ACCOUNTS ====================

  async createAccount(input: CreateAccountInput, scopeId: string): Promise<LocalEntityRecord> {
    const nowMs = Date.now();
    const payload: LedgerAccountPayload = {
      name: input.name,
      type: input.type,
      sub_type: input.sub_type,
      currency: input.currency ?? "INR",
      balance_paise: input.balance_paise ?? 0,
      credit_limit_paise: input.credit_limit_paise ?? null,
      principal_paise: input.principal_paise ?? null,
      remaining_tenure_months: input.remaining_tenure_months ?? null,
      emi_amount_paise: input.emi_amount_paise ?? null,
      institution: input.institution ?? null,
      account_number_last4: input.account_number_last4 ?? null,
      upi_id: input.upi_id ?? null,
      color: input.color ?? null,
      icon: input.icon ?? null,
      sort_order: input.sort_order ?? 0,
      is_hidden: false,
      is_closed: false,
      monthly_budget_paise: input.monthly_budget_paise ?? null,
    };

    return this.db.upsertEntity("ledger_account", payload, { nowMs });
  }

  async updateAccount(
    accountId: string,
    input: UpdateAccountInput,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("ledger_account", accountId);
    if (!existing) return null;

    const merged: LedgerAccountPayload = {
      ...getAccountPayload(existing),
      ...input,
    };

    return this.db.upsertEntity("ledger_account", merged, { id: accountId });
  }

  async deleteAccount(accountId: string): Promise<boolean> {
    // Check if account has entries
    const entries = await this.db.listEntities("ledger_entry", {
      where: { account_id: accountId },
      limit: 1,
    });
    if (entries.length > 0) {
      throw new Error("Cannot delete account with existing entries. Close it instead.");
    }
    return this.db.deleteEntity("ledger_account", accountId);
  }

  async getAccount(accountId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("ledger_account", accountId);
  }

  async listAccounts(
    options: {
      includeHidden?: boolean;
      includeClosed?: boolean;
      type?: LedgerAccountType;
      sub_type?: LedgerAccountSubType;
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<LocalEntityRecord[]> {
    const where: Partial<Record<string, SqliteParam>> = {};
    if (!options.includeClosed) where.is_closed = 0;
    if (!options.includeHidden) where.is_hidden = 0;
    if (options.type) where.type = options.type;
    if (options.sub_type) where.sub_type = options.sub_type;

    return this.db.listEntities("ledger_account", {
      where: where as Readonly<Partial<Record<string, SqliteParam>>>,
      limit: options.limit,
      offset: options.offset,
    });
  }

  async getAccountsByType(type: LedgerAccountType): Promise<LocalEntityRecord[]> {
    return this.listAccounts({ type, includeClosed: false, includeHidden: false });
  }

  // ==================== ENTRIES (Double-Entry) ====================

  /**
   * Create a double-entry transaction.
   * Validates that sum of all leg amounts equals zero (balanced entry).
   */
  async createEntry(input: CreateEntryInput): Promise<EntryGroup> {
    // Validate double-entry balance
    const totalAmount = input.legs.reduce((sum, leg) => sum + leg.amount_paise, 0);
    if (totalAmount !== 0) {
      throw new Error(
        `Unbalanced entry: sum of leg amounts must be zero, got ${totalAmount} paise`,
      );
    }

    if (input.legs.length < 2) {
      throw new Error("Entry must have at least 2 legs (double-entry)");
    }

    const entryGroupId = uuidv7(input.occurred_at_ms);
    const nowMs = Date.now();
    const postedAtMs = input.posted_at_ms ?? nowMs;

    // Check for duplicate deduplication_hash
    if (input.deduplication_hash) {
      const existing = await this.db.listEntities("ledger_entry", {
        where: { deduplication_hash: input.deduplication_hash },
        limit: 1,
      });
      if (existing.length > 0) {
        throw new Error("Duplicate transaction detected (deduplication hash already exists)");
      }
    }

    // Create all legs and update account balances
    const legs: EntryGroup["legs"] = [];

    for (let i = 0; i < input.legs.length; i++) {
      const leg = input.legs[i]!;
      const legNumber = i + 1;
      const legId = uuidv7(nowMs + i);

      const status: LedgerEntryStatus = input.status ?? "POSTED";
      const payload: LedgerEntryPayload = {
        entry_group_id: entryGroupId,
        leg_number: legNumber,
        total_legs: input.legs.length,
        entry_type: input.entry_type,
        status,
        account_id: leg.account_id,
        amount_paise: leg.amount_paise,
        counterparty_account_id: leg.counterparty_account_id ?? null,
        note: input.note ?? null,
        merchant: input.merchant ?? null,
        category: leg.category !== undefined ? leg.category : (input.category ?? null),
        tags: input.tags ?? [],
        occurred_at_ms: input.occurred_at_ms,
        posted_at_ms: status === "POSTED" ? postedAtMs : null,
        is_reconciled: false,
        reconciled_at_ms: null,
        source: input.source ?? "MANUAL",
        source_ref: input.source_ref ?? null,
        deduplication_hash: input.deduplication_hash ?? null,
        credit_card_id: input.credit_card_id ?? null,
        loan_emi_id: input.loan_emi_id ?? null,
        subscription_id: input.subscription_id ?? null,
      };

      const record = await this.db.upsertEntity("ledger_entry", payload, {
        id: legId,
        nowMs,
      });

      const p = getEntryPayload(record);
      legs.push({
        id: record.id,
        leg_number: p.leg_number,
        total_legs: p.total_legs,
        account_id: p.account_id,
        amount_paise: p.amount_paise,
        counterparty_account_id: p.counterparty_account_id,
        note: p.note,
        merchant: p.merchant,
        category: p.category,
        tags: p.tags,
        occurred_at_ms: p.occurred_at_ms,
        posted_at_ms: p.posted_at_ms,
        status: p.status,
        is_reconciled: p.is_reconciled,
        reconciled_at_ms: p.reconciled_at_ms,
        source: p.source,
        source_ref: p.source_ref,
        deduplication_hash: p.deduplication_hash,
        credit_card_id: p.credit_card_id,
        loan_emi_id: p.loan_emi_id,
        subscription_id: p.subscription_id,
      });

      // Update account balance
      await this.adjustAccountBalance(leg.account_id, leg.amount_paise);
    }

    return {
      entry_group_id: entryGroupId,
      entry_type: input.entry_type,
      legs,
    };
  }

  async getEntryGroup(entryGroupId: string): Promise<EntryGroup | null> {
    const records = await this.db.listEntities("ledger_entry", {
      where: { entry_group_id: entryGroupId } as Partial<Record<string, SqliteParam>>,
      limit: 100,
    });

    if (records.length === 0) return null;

    const first = getEntryPayload(records[0]!);

    return {
      entry_group_id: entryGroupId,
      entry_type: first.entry_type,
      legs: records.map((r) => {
        const p = getEntryPayload(r);
        return {
          id: r.id,
          leg_number: p.leg_number,
          total_legs: p.total_legs,
          account_id: p.account_id,
          amount_paise: p.amount_paise,
          counterparty_account_id: p.counterparty_account_id,
          note: p.note,
          merchant: p.merchant,
          category: p.category,
          tags: p.tags,
          occurred_at_ms: p.occurred_at_ms,
          posted_at_ms: p.posted_at_ms,
          status: p.status,
          is_reconciled: p.is_reconciled,
          reconciled_at_ms: p.reconciled_at_ms,
          source: p.source,
          source_ref: p.source_ref,
          deduplication_hash: p.deduplication_hash,
          credit_card_id: p.credit_card_id,
          loan_emi_id: p.loan_emi_id,
          subscription_id: p.subscription_id,
        };
      }),
    };
  }

  async listEntries(
    options: {
      account_id?: string;
      entry_group_id?: string;
      category?: string;
      merchant?: string;
      from_ms?: number;
      to_ms?: number;
      entry_type?: LedgerEntryType;
      status?: LedgerEntryStatus;
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<LocalEntityRecord[]> {
    const where: Partial<Record<string, SqliteParam>> = {};
    if (options.account_id) where.account_id = options.account_id;
    if (options.entry_group_id) where.entry_group_id = options.entry_group_id;
    if (options.category) where.category = options.category;
    if (options.merchant) where.merchant = options.merchant;
    if (options.entry_type) where.entry_type = options.entry_type;
    if (options.status) where.status = options.status;

    const records = await this.db.listEntities("ledger_entry", {
      where: where as Readonly<Partial<Record<string, SqliteParam>>>,
      limit: options.limit,
      offset: options.offset,
    });

    const filtered =
      options.from_ms || options.to_ms
        ? records.filter((e) => {
            const occurred = getEntryPayload(e).occurred_at_ms;
            if (options.from_ms && occurred < options.from_ms) return false;
            if (options.to_ms && occurred > options.to_ms) return false;
            return true;
          })
        : records;

    return filtered.sort(
      (a, b) => getEntryPayload(b).occurred_at_ms - getEntryPayload(a).occurred_at_ms,
    );
  }

  async voidEntryGroup(entryGroupId: string): Promise<boolean> {
    const group = await this.getEntryGroup(entryGroupId);
    if (!group) return false;

    // Check if already voided
    if (group.legs[0]?.status === "VOIDED") return true;

    // Reverse balances and mark each leg VOIDED
    for (const leg of group.legs) {
      await this.adjustAccountBalance(leg.account_id, -leg.amount_paise);

      // Update leg status to VOIDED
      const { id: legId, ...legPayload } = leg;
      await this.db.upsertEntity(
        "ledger_entry",
        {
          ...legPayload,
          entry_group_id: group.entry_group_id,
          entry_type: group.entry_type,
          status: "VOIDED",
        },
        { id: legId },
      );
    }
    return true;
  }

  async deleteEntryGroup(entryGroupId: string): Promise<boolean> {
    const group = await this.getEntryGroup(entryGroupId);
    if (!group) return false;

    for (const leg of group.legs) {
      if (leg.status !== "VOIDED") {
        try {
          await this.adjustAccountBalance(leg.account_id, -leg.amount_paise);
        } catch {
          // Ignore missing/placeholder account (e.g. pending ingested entries)
        }
      }
      await this.db.deleteEntity("ledger_entry", leg.id);
    }

    return true;
  }

  async approveEntryGroup(
    entryGroupId: string,
    updates: { category?: string | null; merchant?: string | null; note?: string | null } = {},
  ): Promise<boolean> {
    const group = await this.getEntryGroup(entryGroupId);
    if (!group) return false;

    const nowMs = Date.now();
    for (const leg of group.legs) {
      const { id: legId, ...legPayload } = leg;
      await this.db.upsertEntity(
        "ledger_entry",
        {
          ...legPayload,
          entry_group_id: group.entry_group_id,
          entry_type: group.entry_type,
          status: "POSTED",
          posted_at_ms: leg.posted_at_ms ?? nowMs,
          category: updates.category !== undefined ? updates.category : leg.category,
          merchant: updates.merchant !== undefined ? updates.merchant : leg.merchant,
          note: updates.note !== undefined ? updates.note : leg.note,
        },
        { id: legId },
      );
    }
    return true;
  }

  async ensureSystemAccount(type: "INCOME" | "EXPENSE" | "EQUITY"): Promise<LocalEntityRecord> {
    const existing = await this.listAccounts({
      type,
      includeHidden: true,
      includeClosed: false,
      limit: 1,
    });
    if (existing[0]) return existing[0];

    const nameByType = {
      INCOME: "Income",
      EXPENSE: "Expenses",
      EQUITY: "Opening Balance",
    } as const;

    return this.db.upsertEntity("ledger_account", {
      name: nameByType[type],
      type,
      sub_type: type,
      currency: "INR",
      balance_paise: 0,
      credit_limit_paise: null,
      principal_paise: null,
      remaining_tenure_months: null,
      emi_amount_paise: null,
      institution: null,
      account_number_last4: null,
      upi_id: null,
      color: null,
      icon: null,
      sort_order: 999,
      is_hidden: true,
      is_closed: false,
      monthly_budget_paise: null,
    });
  }

  // ==================== BALANCE & REPORTING ====================

  private async adjustAccountBalance(accountId: string, deltaPaise: number): Promise<void> {
    const account = await this.db.getEntity("ledger_account", accountId);
    if (!account) throw new Error(`Account not found: ${accountId}`);

    const newBalance = Number(getAccountPayload(account).balance_paise) + deltaPaise;
    await this.db.upsertEntity(
      "ledger_account",
      {
        ...getAccountPayload(account),
        balance_paise: newBalance,
      },
      { id: accountId },
    );
  }

  async getAccountBalance(accountId: string): Promise<AccountBalance | null> {
    const account = await this.db.getEntity("ledger_account", accountId);
    if (!account) return null;

    return {
      account_id: accountId,
      balance_paise: Number(getAccountPayload(account).balance_paise),
      as_of_ms: Date.now(),
    };
  }

  async getAllAccountBalances(): Promise<AccountBalance[]> {
    const accounts = await this.listAccounts({ includeClosed: false, includeHidden: false });
    return accounts.map((acc) => ({
      account_id: acc.id,
      balance_paise: Number(getAccountPayload(acc).balance_paise),
      as_of_ms: Date.now(),
    }));
  }

  async getMonthlySummary(year: number, month: number): Promise<MonthlySummary> {
    const startMs = new Date(year, month - 1, 1).getTime();
    const endMs = new Date(year, month, 0, 23, 59, 59, 999).getTime();

    const entries = await this.listEntries({ from_ms: startMs, to_ms: endMs, limit: 10000 });

    let totalIncome = 0;
    let totalExpense = 0;
    const byCategory: MonthlySummary["by_category"] = {};

    for (const entry of entries) {
      const payload = getEntryPayload(entry);
      if (payload.status === "VOIDED") continue;
      const amount = Math.abs(payload.amount_paise);

      // Determine if this leg is income or expense based on account type
      const account = await this.db.getEntity("ledger_account", payload.account_id);
      if (!account) continue;

      const category = payload.category ?? "Uncategorized";
      if (!byCategory[category]) {
        byCategory[category] = { income_paise: 0, expense_paise: 0 };
      }

      // For INCOME accounts, positive amount = income
      // For EXPENSE accounts, positive amount = expense
      // For ASSET/LIABILITY, we look at the entry_type
      if (payload.entry_type === "INCOME" && getAccountPayload(account).type === "INCOME") {
        totalIncome += amount;
        byCategory[category].income_paise += amount;
      } else if (
        payload.entry_type === "EXPENSE" &&
        getAccountPayload(account).type === "EXPENSE"
      ) {
        totalExpense += amount;
        byCategory[category].expense_paise += amount;
      }
    }

    return {
      year,
      month,
      total_income_paise: totalIncome,
      total_expense_paise: totalExpense,
      net_paise: totalIncome - totalExpense,
      by_category: byCategory,
    };
  }

  async getCashFlow(months = 12): Promise<MonthlySummary[]> {
    const results: MonthlySummary[] = [];
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    for (let i = months - 1; i >= 0; i--) {
      let year = currentYear;
      let month = currentMonth - i;
      while (month <= 0) {
        month += 12;
        year -= 1;
      }
      results.push(await this.getMonthlySummary(year, month));
    }

    return results;
  }
}

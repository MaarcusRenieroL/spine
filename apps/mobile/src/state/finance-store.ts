import {
  BudgetService,
  type CreateAccountInput,
  type CreateBudgetInput,
  type CreateCreditCardInput,
  type CreateEntryInput,
  type CreateLoanEmiInput,
  type CreateSubscriptionInput,
  CreditCardService,
  LedgerRuleService,
  LedgerService,
  LoanEmiService,
  SubscriptionService,
} from "@spine/core";
import { create } from "zustand";
import { createAccountScopeId } from "../lib/account-scope";
import { getLocalDb } from "../lib/local-db";
import { useAuthStore } from "./auth-store";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

export interface FinanceAccount {
  id: string;
  entity_type: "ledger_account";
  payload: {
    name: string;
    type: string;
    sub_type: string;
    currency: string;
    balance_paise: number;
    credit_limit_paise: number | null;
    principal_paise: number | null;
    remaining_tenure_months: number | null;
    emi_amount_paise: number | null;
    institution: string | null;
    account_number_last4: string | null;
    upi_id: string | null;
    color: string | null;
    icon: string | null;
    sort_order: number;
    is_hidden: boolean;
    is_closed: boolean;
    monthly_budget_paise: number | null;
  };
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceTransaction {
  id: string;
  entity_type: "ledger_entry";
  payload: {
    entry_group_id: string;
    leg_number: number;
    total_legs: number;
    entry_type: string;
    status: string;
    account_id: string;
    amount_paise: number;
    counterparty_account_id: string | null;
    note: string | null;
    merchant: string | null;
    category: string | null;
    tags: string[];
    occurred_at_ms: number;
    posted_at_ms: number | null;
    is_reconciled: boolean;
    reconciled_at_ms: number | null;
    source: string;
    source_ref: string | null;
    deduplication_hash: string | null;
    credit_card_id: string | null;
    loan_emi_id: string | null;
    subscription_id: string | null;
  };
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceBudget {
  id: string;
  entity_type: "budget";
  payload: {
    category: string;
    period: string;
    period_start_ms: number;
    amount_paise: number;
    rollover_enabled: boolean;
    alert_threshold_pct: number;
    trigger_blocking_alert: boolean;
  };
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceCreditCard {
  id: string;
  entity_type: "credit_card";
  payload: {
    account_id: string;
    statement_day: number;
    payment_due_day: number;
    current_statement_start_ms: number | null;
    current_statement_end_ms: number | null;
    current_billed_paise: number;
    current_unbilled_paise: number;
    last_payment_paise: number | null;
    last_payment_at_ms: number | null;
    utilization_alert_pct: number;
    due_date_alert_days_before: number;
    trigger_blocking_alert_on_due: boolean;
    trigger_blocking_alert_on_utilization: boolean;
    reward_program: string | null;
    reward_points: number;
  };
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceLoan {
  id: string;
  entity_type: "loan_emi";
  payload: {
    account_id: string;
    original_principal_paise: number;
    interest_rate_annual_bps: number;
    tenure_months: number;
    emi_amount_paise: number;
    remaining_principal_paise: number;
    remaining_tenure_months: number;
    next_due_at_ms: number;
    total_paid_paise: number;
    total_interest_paid_paise: number;
    last_payment_paise: number | null;
    last_payment_at_ms: number | null;
    due_date_alert_days_before: number;
    trigger_blocking_alert_on_due: boolean;
  };
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceSubscription {
  id: string;
  entity_type: "subscription";
  payload: {
    name: string;
    merchant: string | null;
    amount_paise: number;
    currency: string;
    frequency: string;
    billing_day: number;
    start_at_ms: number;
    end_at_ms: number | null;
    category: string | null;
    account_id: string | null;
    reminder_days_before: number;
    trigger_blocking_alert: boolean;
    is_active: boolean;
    is_paused: boolean;
  };
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

interface FinanceState {
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  budgets: FinanceBudget[];
  creditCards: FinanceCreditCard[];
  loans: FinanceLoan[];
  subscriptions: FinanceSubscription[];
  loading: boolean;
  error: string | null;

  loadData: () => Promise<void>;
  createAccount: (input: CreateAccountInput) => Promise<FinanceAccount | null>;
  createTransaction: (input: CreateEntryInput) => Promise<any>;
  createBudget: (input: CreateBudgetInput) => Promise<FinanceBudget | null>;
  createCreditCard: (input: CreateCreditCardInput) => Promise<FinanceCreditCard | null>;
  createLoan: (input: CreateLoanEmiInput) => Promise<FinanceLoan | null>;
  createSubscription: (input: CreateSubscriptionInput) => Promise<FinanceSubscription | null>;

  clearError: () => void;
}

async function getFinanceServices(scopeId: string) {
  const db = await getLocalDb(scopeId);
  const ledgerService = new LedgerService(db);
  const budgetService = new BudgetService(db, ledgerService);
  const creditCardService = new CreditCardService(db, ledgerService);
  const loanEmiService = new LoanEmiService(db, ledgerService);
  const subscriptionService = new SubscriptionService(db, ledgerService);
  const ledgerRuleService = new LedgerRuleService(db);

  return {
    ledgerService,
    budgetService,
    creditCardService,
    loanEmiService,
    subscriptionService,
    ledgerRuleService,
  };
}

function mapAccount(row: any): FinanceAccount {
  return {
    id: row.id,
    entity_type: "ledger_account",
    payload: row.payload,
    created_at_ms: row.created_at_ms,
    updated_at_ms: row.updated_at_ms,
    deleted_at_ms: row.deleted_at_ms,
    version: row.version,
    server_seq: row.server_seq,
  };
}

function mapTransaction(row: any): FinanceTransaction {
  return {
    id: row.id,
    entity_type: "ledger_entry",
    payload: row.payload,
    created_at_ms: row.created_at_ms,
    updated_at_ms: row.updated_at_ms,
    deleted_at_ms: row.deleted_at_ms,
    version: row.version,
    server_seq: row.server_seq,
  };
}

function mapBudget(row: any): FinanceBudget {
  return {
    id: row.id,
    entity_type: "budget",
    payload: row.payload,
    created_at_ms: row.created_at_ms,
    updated_at_ms: row.updated_at_ms,
    deleted_at_ms: row.deleted_at_ms,
    version: row.version,
    server_seq: row.server_seq,
  };
}

function mapCreditCard(row: any): FinanceCreditCard {
  return {
    id: row.id,
    entity_type: "credit_card",
    payload: row.payload,
    created_at_ms: row.created_at_ms,
    updated_at_ms: row.updated_at_ms,
    deleted_at_ms: row.deleted_at_ms,
    version: row.version,
    server_seq: row.server_seq,
  };
}

function mapLoan(row: any): FinanceLoan {
  return {
    id: row.id,
    entity_type: "loan_emi",
    payload: row.payload,
    created_at_ms: row.created_at_ms,
    updated_at_ms: row.updated_at_ms,
    deleted_at_ms: row.deleted_at_ms,
    version: row.version,
    server_seq: row.server_seq,
  };
}

function mapSubscription(row: any): FinanceSubscription {
  return {
    id: row.id,
    entity_type: "subscription",
    payload: row.payload,
    created_at_ms: row.created_at_ms,
    updated_at_ms: row.updated_at_ms,
    deleted_at_ms: row.deleted_at_ms,
    version: row.version,
    server_seq: row.server_seq,
  };
}

export const useFinanceStore = create<FinanceState>((set, get) => ({
  accounts: [],
  transactions: [],
  budgets: [],
  creditCards: [],
  loans: [],
  subscriptions: [],
  loading: false,
  error: null,

  clearError: () => set({ error: null }),

  loadData: async () => {
    const auth = useAuthStore.getState();
    const scopeId = auth.user?.id
      ? createAccountScopeId({ serverUrl: auth.serverUrl, userId: auth.user.id })
      : null;
    if (!scopeId) return;

    set({ loading: true, error: null });
    try {
      const {
        ledgerService,
        budgetService,
        creditCardService,
        loanEmiService,
        subscriptionService,
      } = await getFinanceServices(scopeId);

      const [accounts, transactions, budgets, creditCards, loans, subscriptions] =
        await Promise.all([
          ledgerService.listAccounts({ includeClosed: false, includeHidden: false }),
          ledgerService.listEntries({ limit: 200 }),
          budgetService.listBudgets({ limit: 100 }),
          creditCardService.listCreditCards(),
          loanEmiService.listLoanEmis(),
          subscriptionService.listSubscriptions({ limit: 100 }),
        ]);

      set({
        accounts: accounts.map(mapAccount),
        transactions: transactions.map(mapTransaction),
        budgets: budgets.map(mapBudget),
        creditCards: creditCards.map(mapCreditCard),
        loans: loans.map(mapLoan),
        subscriptions: subscriptions.map(mapSubscription),
        loading: false,
      });
    } catch (e) {
      set({
        error: e instanceof Error ? e.message : "Failed to load finance data",
        loading: false,
      });
    }
  },

  createAccount: async (input: CreateAccountInput) => {
    const auth = useAuthStore.getState();
    const scopeId = auth.user?.id
      ? createAccountScopeId({ serverUrl: auth.serverUrl, userId: auth.user.id })
      : null;
    if (!scopeId) return null;

    try {
      const { ledgerService } = await getFinanceServices(scopeId);
      const account = await ledgerService.createAccount(input, scopeId);
      const mapped = mapAccount(account);
      set((state) => ({ accounts: [mapped, ...state.accounts] }));
      return mapped;
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "Failed to create account" });
      return null;
    }
  },

  createTransaction: async (input: CreateEntryInput) => {
    const auth = useAuthStore.getState();
    const scopeId = auth.user?.id
      ? createAccountScopeId({ serverUrl: auth.serverUrl, userId: auth.user.id })
      : null;
    if (!scopeId) return null;

    try {
      const { ledgerService } = await getFinanceServices(scopeId);
      const entryGroup = await ledgerService.createEntry(input);
      // Reload transactions to get the new entries
      const transactions = await ledgerService.listEntries({ limit: 200 });
      set({ transactions: transactions.map(mapTransaction) });
      return entryGroup;
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "Failed to create transaction" });
      return null;
    }
  },

  createBudget: async (input: CreateBudgetInput) => {
    const auth = useAuthStore.getState();
    const scopeId = auth.user?.id
      ? createAccountScopeId({ serverUrl: auth.serverUrl, userId: auth.user.id })
      : null;
    if (!scopeId) return null;

    try {
      const { budgetService } = await getFinanceServices(scopeId);
      const budget = await budgetService.createBudget(input);
      const mapped = mapBudget(budget);
      set((state) => ({ budgets: [mapped, ...state.budgets] }));
      return mapped;
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "Failed to create budget" });
      return null;
    }
  },

  createCreditCard: async (input: CreateCreditCardInput) => {
    const auth = useAuthStore.getState();
    const scopeId = auth.user?.id
      ? createAccountScopeId({ serverUrl: auth.serverUrl, userId: auth.user.id })
      : null;
    if (!scopeId) return null;

    try {
      const { creditCardService } = await getFinanceServices(scopeId);
      const card = await creditCardService.createCreditCard(input);
      const mapped = mapCreditCard(card);
      set((state) => ({ creditCards: [mapped, ...state.creditCards] }));
      return mapped;
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "Failed to create credit card" });
      return null;
    }
  },

  createLoan: async (input: CreateLoanEmiInput) => {
    const auth = useAuthStore.getState();
    const scopeId = auth.user?.id
      ? createAccountScopeId({ serverUrl: auth.serverUrl, userId: auth.user.id })
      : null;
    if (!scopeId) return null;

    try {
      const { loanEmiService } = await getFinanceServices(scopeId);
      const loan = await loanEmiService.createLoanEmi(input);
      const mapped = mapLoan(loan);
      set((state) => ({ loans: [mapped, ...state.loans] }));
      return mapped;
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "Failed to create loan" });
      return null;
    }
  },

  createSubscription: async (input: CreateSubscriptionInput) => {
    const auth = useAuthStore.getState();
    const scopeId = auth.user?.id
      ? createAccountScopeId({ serverUrl: auth.serverUrl, userId: auth.user.id })
      : null;
    if (!scopeId) return null;

    try {
      const { subscriptionService } = await getFinanceServices(scopeId);
      const sub = await subscriptionService.createSubscription(input);
      const mapped = mapSubscription(sub);
      set((state) => ({ subscriptions: [mapped, ...state.subscriptions] }));
      return mapped;
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "Failed to create subscription" });
      return null;
    }
  },
}));

// Register post-sync hook to refresh finance data
registerPostSyncHook(async () => {
  const { loadData } = useFinanceStore.getState();
  await loadData();
});

import {
  AutomationEngine,
  BudgetService,
  type BudgetStatus,
  type CreateAccountInput,
  type CreateBudgetInput,
  type CreateCreditCardInput,
  type CreateIouInput,
  type CreateLoanEmiInput,
  type CreateRuleInput,
  type CreateSubscriptionInput,
  CreditCardService,
  type CreditCardStatus,
  IouService,
  type IouSummary,
  LedgerRuleService,
  LedgerService,
  LoanEmiService,
  type LoanEmiStatus,
  type LocalEntityRecord,
  type MonthlySummary,
  type ParsedFinanceTransaction,
  type SafeToSpendResult,
  SubscriptionService,
  type SubscriptionStatus,
  type UpdateAccountInput,
  type UpdateBudgetInput,
  type UpdateCreditCardInput,
  type UpdateIouInput,
  type UpdateLoanEmiInput,
  type UpdateRuleInput,
  type UpdateSubscriptionInput,
  evaluateFinanceAlerts,
  parseBankAlertText,
  parseBankCsvStatement,
} from "@spine/core";
import type {
  BudgetPayload,
  CreditCardPayload,
  FinanceIouPayload,
  LedgerAccountPayload,
  LedgerEntryPayload,
  LedgerRulePayload,
  LoanEmiPayload,
  SubscriptionPayload,
} from "@spine/types";
import { create } from "zustand";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { toggleFacetValue } from "../lib/table-filter";
import { useAlertStore } from "./alert-store";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

export interface FinanceAccount {
  id: string;
  entity_type: "ledger_account";
  payload: LedgerAccountPayload;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceTransaction {
  id: string;
  entity_type: "ledger_entry";
  payload: LedgerEntryPayload;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceBudget {
  id: string;
  entity_type: "budget";
  payload: BudgetPayload;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceCreditCard {
  id: string;
  entity_type: "credit_card";
  payload: CreditCardPayload;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceLoan {
  id: string;
  entity_type: "loan_emi";
  payload: LoanEmiPayload;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceSubscription {
  id: string;
  entity_type: "subscription";
  payload: SubscriptionPayload;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceRule {
  id: string;
  entity_type: "ledger_rule";
  payload: LedgerRulePayload;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export interface FinanceIou {
  id: string;
  entity_type: "finance_iou";
  payload: FinanceIouPayload;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  version: number;
  server_seq: number | null;
}

export type TxSortField = "occurred_at_ms" | "amount_paise" | "merchant";
export type BudgetSortField = "category" | "amount_paise" | "percentage_used";

export interface RecordSimpleTransactionInput {
  kind: "EXPENSE" | "INCOME" | "TRANSFER";
  accountId: string;
  counterpartyAccountId?: string | null;
  amountPaise: number;
  merchant?: string | null;
  category?: string | null;
  note?: string | null;
  occurredAtMs?: number;
  creditCardId?: string | null;
  loanEmiId?: string | null;
  subscriptionId?: string | null;
}

export interface RecordSplitTransactionInput {
  kind: "EXPENSE" | "INCOME";
  accountId: string;
  merchant?: string | null;
  note?: string | null;
  occurredAtMs?: number;
  splits: Array<{ category: string; amountPaise: number }>;
}

interface FinanceAccountState {
  scopeId: string | null;
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  budgets: FinanceBudget[];
  budgetStatuses: Record<string, BudgetStatus>;
  safeToSpend: SafeToSpendResult | null;
  monthlySummary: MonthlySummary | null;
  cashFlow: MonthlySummary[];
  creditCards: FinanceCreditCard[];
  cardStatuses: Record<string, CreditCardStatus>;
  loans: FinanceLoan[];
  loanStatuses: Record<string, LoanEmiStatus>;
  subscriptions: FinanceSubscription[];
  subscriptionStatuses: Record<string, SubscriptionStatus>;
  rules: FinanceRule[];
  ious: FinanceIou[];
  iouSummary: IouSummary | null;

  // Filter / sort state
  txSearchQuery: string;
  txTypeFilters: string[];
  txStatusFilters: string[];
  txSortBy: TxSortField;
  txSortDir: "asc" | "desc";

  budgetSearchQuery: string;
  budgetPeriodFilters: string[];
  budgetSortBy: BudgetSortField;
  budgetSortDir: "asc" | "desc";

  loading: boolean;
  saving: boolean;
  error: string | null;
}

interface FinanceState extends FinanceAccountState {
  loadData: () => Promise<void>;
  clearError: () => void;
  resetFinanceState: () => void;

  // Filter / sort actions
  setTxSearchQuery: (q: string) => void;
  toggleTxTypeFilter: (val: string) => void;
  toggleTxStatusFilter: (val: string) => void;
  setTxSort: (field: TxSortField, dir: "asc" | "desc") => void;
  resetTxFilters: () => void;
  filterPendingTransactions: () => void;

  setBudgetSearchQuery: (q: string) => void;
  toggleBudgetPeriodFilter: (val: string) => void;
  setBudgetSort: (field: BudgetSortField, dir: "asc" | "desc") => void;
  resetBudgetFilters: () => void;

  // Account CRUD
  createAccount: (input: CreateAccountInput) => Promise<FinanceAccount | null>;
  updateAccount: (accountId: string, input: UpdateAccountInput) => Promise<FinanceAccount | null>;
  deleteAccount: (accountId: string) => Promise<boolean>;

  // Transactions & Ingestion
  recordSimpleTransaction: (input: RecordSimpleTransactionInput) => Promise<boolean>;
  recordSplitTransaction: (input: RecordSplitTransactionInput) => Promise<boolean>;
  approveTransaction: (
    entryGroupId: string,
    updates?: { category?: string | null; merchant?: string | null; note?: string | null },
  ) => Promise<boolean>;
  voidTransaction: (entryGroupId: string) => Promise<boolean>;
  deleteTransaction: (entryGroupId: string) => Promise<boolean>;
  importCsvStatement: (
    csvText: string,
    accountId: string,
  ) => Promise<{ imported: number; skipped: number }>;
  ingestAlertText: (
    text: string,
    accountId: string,
    source: "EMAIL" | "SMS" | "SHORTCUTS",
  ) => Promise<{ ok: boolean; parsed?: ParsedFinanceTransaction; error?: string }>;
  runAlertCheck: () => Promise<number>;

  // Budgets
  createBudget: (input: CreateBudgetInput) => Promise<FinanceBudget | null>;
  updateBudget: (budgetId: string, input: UpdateBudgetInput) => Promise<FinanceBudget | null>;
  deleteBudget: (budgetId: string) => Promise<boolean>;

  // Credit Cards
  createCreditCard: (input: CreateCreditCardInput) => Promise<FinanceCreditCard | null>;
  updateCreditCard: (
    cardId: string,
    input: UpdateCreditCardInput,
  ) => Promise<FinanceCreditCard | null>;
  deleteCreditCard: (cardId: string) => Promise<boolean>;
  recordCardPayment: (
    cardId: string,
    fromAccountId: string,
    amountPaise: number,
  ) => Promise<boolean>;

  // Loans
  createLoan: (input: CreateLoanEmiInput) => Promise<FinanceLoan | null>;
  updateLoan: (loanId: string, input: UpdateLoanEmiInput) => Promise<FinanceLoan | null>;
  deleteLoan: (loanId: string) => Promise<boolean>;
  recordLoanPayment: (
    loanId: string,
    fromAccountId: string,
    amountPaise: number,
  ) => Promise<boolean>;

  // Subscriptions
  createSubscription: (input: CreateSubscriptionInput) => Promise<FinanceSubscription | null>;
  updateSubscription: (
    subscriptionId: string,
    input: UpdateSubscriptionInput,
  ) => Promise<FinanceSubscription | null>;
  deleteSubscription: (subscriptionId: string) => Promise<boolean>;
  toggleSubscriptionPause: (subscriptionId: string) => Promise<boolean>;

  // Rules
  createRule: (input: CreateRuleInput) => Promise<FinanceRule | null>;
  updateRule: (ruleId: string, input: UpdateRuleInput) => Promise<FinanceRule | null>;
  deleteRule: (ruleId: string) => Promise<boolean>;
  toggleRule: (ruleId: string) => Promise<boolean>;

  // IOUs
  createIou: (input: CreateIouInput) => Promise<FinanceIou | null>;
  updateIou: (iouId: string, input: UpdateIouInput) => Promise<FinanceIou | null>;
  deleteIou: (iouId: string) => Promise<boolean>;
  settleIou: (iouId: string, amountPaise: number) => Promise<boolean>;
}

interface ScopeOperation {
  scopeId: string;
  epoch: number;
}

function emptyAccountState(scopeId: string | null): FinanceAccountState {
  return {
    scopeId,
    accounts: [],
    transactions: [],
    budgets: [],
    budgetStatuses: {},
    safeToSpend: null,
    monthlySummary: null,
    cashFlow: [],
    creditCards: [],
    cardStatuses: {},
    loans: [],
    loanStatuses: {},
    subscriptions: [],
    subscriptionStatuses: {},
    rules: [],
    ious: [],
    iouSummary: null,
    txSearchQuery: "",
    txTypeFilters: [],
    txStatusFilters: [],
    txSortBy: "occurred_at_ms",
    txSortDir: "desc",
    budgetSearchQuery: "",
    budgetPeriodFilters: [],
    budgetSortBy: "category",
    budgetSortDir: "asc",
    loading: false,
    saving: false,
    error: null,
  };
}

const financeMutationHooks = new Set<() => Promise<unknown> | unknown>();

export function registerFinanceMutationHook(hook: () => Promise<unknown> | unknown): () => void {
  financeMutationHooks.add(hook);
  return () => {
    financeMutationHooks.delete(hook);
  };
}

function triggerBackgroundSync(scopeId: string): void {
  for (const hook of financeMutationHooks) {
    void Promise.resolve(hook()).catch(() => {});
  }
  void useSyncStore
    .getState()
    .hydrateSyncStatus()
    .then(() => {
      if (getLocalDbScopeId() !== scopeId) return;
      return useSyncStore.getState().syncNow();
    })
    .catch(() => {});
}

async function getFinanceServices(scopeId: string) {
  const db = await getLocalDb(scopeId);
  const ledgerService = new LedgerService(db);
  const budgetService = new BudgetService(db, ledgerService);
  const creditCardService = new CreditCardService(db, ledgerService);
  const loanEmiService = new LoanEmiService(db, ledgerService);
  const subscriptionService = new SubscriptionService(db, ledgerService);
  const ledgerRuleService = new LedgerRuleService(db);
  const iouService = new IouService(db);
  const automationEngine = new AutomationEngine(db);

  return {
    db,
    ledgerService,
    budgetService,
    creditCardService,
    loanEmiService,
    subscriptionService,
    ledgerRuleService,
    iouService,
    automationEngine,
  };
}

function mapEntity<T>(row: LocalEntityRecord, entityType: string): T {
  return {
    id: row.id,
    entity_type: entityType,
    payload: row.payload,
    created_at_ms: row.created_at_ms,
    updated_at_ms: row.updated_at_ms,
    deleted_at_ms: row.deleted_at_ms,
    version: row.version,
    server_seq: row.server_seq,
  } as T;
}

export const useFinanceStore = create<FinanceState>((set, get) => {
  let scopeEpoch = 0;

  function captureScopeOperation(): ScopeOperation {
    return { scopeId: getLocalDbScopeId(), epoch: scopeEpoch };
  }

  function isScopeOperationCurrent(operation: ScopeOperation): boolean {
    return operation.epoch === scopeEpoch && getLocalDbScopeId() === operation.scopeId;
  }

  function bindScope(scopeId: string): void {
    if (get().scopeId === scopeId) return;
    set(emptyAccountState(scopeId));
  }

  function discardStaleScope(operation: ScopeOperation): void {
    if (operation.epoch !== scopeEpoch) return;
    const currentScopeId = getLocalDbScopeId();
    if (currentScopeId === operation.scopeId || get().scopeId !== operation.scopeId) return;
    set(emptyAccountState(currentScopeId));
  }

  return {
    ...emptyAccountState(null),

    clearError: () => set({ error: null }),

    resetFinanceState: () => {
      scopeEpoch += 1;
      set(emptyAccountState(null));
    },

    setTxSearchQuery: (q) => set({ txSearchQuery: q }),
    toggleTxTypeFilter: (val) =>
      set((s) => ({ txTypeFilters: toggleFacetValue(s.txTypeFilters, val) })),
    toggleTxStatusFilter: (val) =>
      set((s) => ({ txStatusFilters: toggleFacetValue(s.txStatusFilters, val) })),
    setTxSort: (field, dir) => set({ txSortBy: field, txSortDir: dir }),
    resetTxFilters: () =>
      set({
        txSearchQuery: "",
        txTypeFilters: [],
        txStatusFilters: [],
        txSortBy: "occurred_at_ms",
        txSortDir: "desc",
      }),
    filterPendingTransactions: () =>
      set({
        txSearchQuery: "",
        txTypeFilters: [],
        txStatusFilters: ["PENDING"],
        txSortBy: "occurred_at_ms",
        txSortDir: "desc",
      }),

    setBudgetSearchQuery: (q) => set({ budgetSearchQuery: q }),
    toggleBudgetPeriodFilter: (val) =>
      set((s) => ({ budgetPeriodFilters: toggleFacetValue(s.budgetPeriodFilters, val) })),
    setBudgetSort: (field, dir) => set({ budgetSortBy: field, budgetSortDir: dir }),
    resetBudgetFilters: () =>
      set({
        budgetSearchQuery: "",
        budgetPeriodFilters: [],
        budgetSortBy: "category",
        budgetSortDir: "asc",
      }),

    loadData: async () => {
      const op = captureScopeOperation();
      bindScope(op.scopeId);
      set({ loading: true, error: null });

      try {
        const {
          db,
          ledgerService,
          budgetService,
          creditCardService,
          loanEmiService,
          subscriptionService,
          ledgerRuleService,
          iouService,
        } = await getFinanceServices(op.scopeId);

        const now = new Date();
        const monthStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

        const [
          accountsRaw,
          transactionsRaw,
          budgetsRaw,
          creditCardsRaw,
          loansRaw,
          subscriptionsRaw,
          rulesRaw,
          iousRaw,
          iouSummary,
          safeToSpend,
          monthlySummary,
          cashFlow,
        ] = await Promise.all([
          ledgerService.listAccounts({ includeClosed: false, includeHidden: false }),
          ledgerService.listEntries({ limit: 500 }),
          budgetService.listBudgets({ limit: 100 }),
          creditCardService.listCreditCards(),
          loanEmiService.listLoanEmis(),
          subscriptionService.listSubscriptions({ limit: 100 }),
          ledgerRuleService.listRules({ limit: 200 }),
          iouService.listIous({ limit: 200 }),
          iouService.getSummary(),
          budgetService.calculateSafeToSpend(monthStartMs, "MONTHLY"),
          ledgerService.getMonthlySummary(now.getFullYear(), now.getMonth() + 1),
          ledgerService.getCashFlow(6),
        ]);

        const [budgetStatusList, cardStatusList, loanStatusList, subStatusList] = await Promise.all(
          [
            Promise.all(budgetsRaw.map((b) => budgetService.getBudgetStatus(b.id))),
            Promise.all(creditCardsRaw.map((c) => creditCardService.getCreditCardStatus(c.id))),
            Promise.all(loansRaw.map((l) => loanEmiService.getLoanEmiStatus(l.id))),
            Promise.all(
              subscriptionsRaw.map((s) => subscriptionService.getSubscriptionStatus(s.id)),
            ),
          ],
        );

        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return;
        }

        const budgetStatuses: Record<string, BudgetStatus> = {};
        for (const st of budgetStatusList) {
          if (st) budgetStatuses[st.budget.id] = st;
        }

        const cardStatuses: Record<string, CreditCardStatus> = {};
        for (const st of cardStatusList) {
          if (st) cardStatuses[st.card.id] = st;
        }

        const loanStatuses: Record<string, LoanEmiStatus> = {};
        for (const st of loanStatusList) {
          if (st) loanStatuses[st.loan.id] = st;
        }

        const subscriptionStatuses: Record<string, SubscriptionStatus> = {};
        for (const st of subStatusList) {
          if (st) subscriptionStatuses[st.subscription.id] = st;
        }

        set({
          accounts: accountsRaw.map((r) => mapEntity<FinanceAccount>(r, "ledger_account")),
          transactions: transactionsRaw.map((r) =>
            mapEntity<FinanceTransaction>(r, "ledger_entry"),
          ),
          budgets: budgetsRaw.map((r) => mapEntity<FinanceBudget>(r, "budget")),
          budgetStatuses,
          safeToSpend,
          monthlySummary,
          cashFlow,
          creditCards: creditCardsRaw.map((r) => mapEntity<FinanceCreditCard>(r, "credit_card")),
          cardStatuses,
          loans: loansRaw.map((r) => mapEntity<FinanceLoan>(r, "loan_emi")),
          loanStatuses,
          subscriptions: subscriptionsRaw.map((r) =>
            mapEntity<FinanceSubscription>(r, "subscription"),
          ),
          subscriptionStatuses,
          rules: rulesRaw.map((r) => mapEntity<FinanceRule>(r, "ledger_rule")),
          ious: iousRaw.map((r) => mapEntity<FinanceIou>(r, "finance_iou")),
          iouSummary,
          loading: false,
        });
      } catch (e) {
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return;
        }
        set({
          error: e instanceof Error ? e.message : "Failed to load finance data",
          loading: false,
        });
      }
    },

    createAccount: async (input) => {
      const op = captureScopeOperation();
      bindScope(op.scopeId);
      set({ saving: true, error: null });
      try {
        const { ledgerService } = await getFinanceServices(op.scopeId);
        const created = await ledgerService.createAccount(input, op.scopeId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return mapEntity<FinanceAccount>(created, "ledger_account");
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to create account" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    updateAccount: async (accountId, input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerService } = await getFinanceServices(op.scopeId);
        const updated = await ledgerService.updateAccount(accountId, input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return updated ? mapEntity<FinanceAccount>(updated, "ledger_account") : null;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to update account" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    deleteAccount: async (accountId) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerService } = await getFinanceServices(op.scopeId);
        const ok = await ledgerService.deleteAccount(accountId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to delete account" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    recordSimpleTransaction: async (input) => {
      const op = captureScopeOperation();
      bindScope(op.scopeId);
      set({ saving: true, error: null });
      try {
        const {
          db,
          ledgerService,
          creditCardService,
          loanEmiService,
          ledgerRuleService,
          automationEngine,
        } = await getFinanceServices(op.scopeId);
        const absAmount = Math.abs(Math.round(input.amountPaise));
        if (absAmount <= 0) {
          throw new Error("Amount must be greater than zero.");
        }

        const occurredAtMs = input.occurredAtMs ?? Date.now();
        let resolvedCategory = input.category ?? null;
        let resolvedTags: string[] = [];

        if (input.kind !== "TRANSFER" && (!resolvedCategory || resolvedCategory === "Other")) {
          const ruleMatch = await ledgerRuleService.applyRules({
            entry_group_id: "preview",
            leg_number: 1,
            total_legs: 2,
            entry_type: input.kind,
            status: "POSTED",
            account_id: input.accountId,
            amount_paise: input.kind === "EXPENSE" ? -absAmount : absAmount,
            counterparty_account_id: null,
            note: input.note ?? null,
            merchant: input.merchant ?? null,
            category: resolvedCategory,
            tags: [],
            occurred_at_ms: occurredAtMs,
            posted_at_ms: null,
            is_reconciled: false,
            reconciled_at_ms: null,
            source: "MANUAL",
            source_ref: null,
            deduplication_hash: null,
            credit_card_id: input.creditCardId ?? null,
            loan_emi_id: input.loanEmiId ?? null,
            subscription_id: input.subscriptionId ?? null,
          });
          if (ruleMatch?.suggested_category) {
            resolvedCategory = ruleMatch.suggested_category;
          }
          if (ruleMatch?.suggested_tags?.length) {
            resolvedTags = ruleMatch.suggested_tags;
          }
        }

        let legs: Array<{
          account_id: string;
          amount_paise: number;
          counterparty_account_id?: string | null;
        }>;

        if (input.kind === "EXPENSE") {
          const expenseSys = await ledgerService.ensureSystemAccount("EXPENSE");
          legs = [
            {
              account_id: input.accountId,
              amount_paise: -absAmount,
              counterparty_account_id: expenseSys.id,
            },
            {
              account_id: expenseSys.id,
              amount_paise: absAmount,
              counterparty_account_id: input.accountId,
            },
          ];
        } else if (input.kind === "INCOME") {
          const incomeSys = await ledgerService.ensureSystemAccount("INCOME");
          legs = [
            {
              account_id: input.accountId,
              amount_paise: absAmount,
              counterparty_account_id: incomeSys.id,
            },
            {
              account_id: incomeSys.id,
              amount_paise: -absAmount,
              counterparty_account_id: input.accountId,
            },
          ];
        } else {
          if (!input.counterpartyAccountId) {
            throw new Error("Please select a destination account for the transfer.");
          }
          if (input.counterpartyAccountId === input.accountId) {
            throw new Error("Source and destination accounts must be different.");
          }
          legs = [
            {
              account_id: input.accountId,
              amount_paise: -absAmount,
              counterparty_account_id: input.counterpartyAccountId,
            },
            {
              account_id: input.counterpartyAccountId,
              amount_paise: absAmount,
              counterparty_account_id: input.accountId,
            },
          ];
        }

        const created = await ledgerService.createEntry({
          entry_type: input.kind,
          legs,
          merchant: input.merchant ?? null,
          category: resolvedCategory,
          tags: resolvedTags,
          note: input.note ?? null,
          occurred_at_ms: occurredAtMs,
          credit_card_id: input.creditCardId ?? null,
          loan_emi_id: input.loanEmiId ?? null,
          subscription_id: input.subscriptionId ?? null,
        });

        if (input.creditCardId) {
          await creditCardService.recalculateStatement(input.creditCardId);
        }
        if (input.loanEmiId) {
          await loanEmiService.recalculateLoan(input.loanEmiId);
        }

        await automationEngine.dispatchEvent("ledger.tx_created", {
          entry_group_id: created.entry_group_id,
          entry_type: input.kind,
          amount_paise: absAmount,
          category: resolvedCategory,
          merchant: input.merchant ?? null,
        });
        await evaluateFinanceAlerts(db);
        void useAlertStore.getState().loadAlerts();

        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return true;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to record transaction" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    recordSplitTransaction: async (input) => {
      const op = captureScopeOperation();
      bindScope(op.scopeId);
      set({ saving: true, error: null });
      try {
        const { db, ledgerService } = await getFinanceServices(op.scopeId);
        const validSplits = input.splits.filter((s) => s.amountPaise > 0);
        if (validSplits.length < 2) {
          throw new Error("Add at least two split lines with positive amounts.");
        }
        const totalPaise = validSplits.reduce((sum, s) => sum + Math.round(s.amountPaise), 0);
        const sysAcc = await ledgerService.ensureSystemAccount(input.kind);
        const occurredAtMs = input.occurredAtMs ?? Date.now();

        const legs = [
          {
            account_id: input.accountId,
            amount_paise: input.kind === "EXPENSE" ? -totalPaise : totalPaise,
            counterparty_account_id: sysAcc.id,
            category: validSplits.map((s) => s.category).join(", "),
          },
          ...validSplits.map((s) => ({
            account_id: sysAcc.id,
            amount_paise:
              input.kind === "EXPENSE" ? Math.round(s.amountPaise) : -Math.round(s.amountPaise),
            counterparty_account_id: input.accountId,
            category: s.category,
          })),
        ];

        await ledgerService.createEntry({
          entry_type: input.kind,
          legs,
          merchant: input.merchant ?? null,
          category: validSplits[0]!.category,
          note: input.note ?? null,
          occurred_at_ms: occurredAtMs,
        });

        await evaluateFinanceAlerts(db);
        void useAlertStore.getState().loadAlerts();

        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return true;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to record split transaction" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    approveTransaction: async (entryGroupId, updates) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerService } = await getFinanceServices(op.scopeId);
        const ok = await ledgerService.approveEntryGroup(entryGroupId, updates);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to approve transaction" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    voidTransaction: async (entryGroupId) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerService } = await getFinanceServices(op.scopeId);
        const ok = await ledgerService.voidEntryGroup(entryGroupId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to void transaction" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    deleteTransaction: async (entryGroupId) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerService } = await getFinanceServices(op.scopeId);
        const ok = await ledgerService.deleteEntryGroup(entryGroupId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to delete transaction" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    importCsvStatement: async (csvText, accountId) => {
      const op = captureScopeOperation();
      bindScope(op.scopeId);
      set({ saving: true, error: null });
      let imported = 0;
      let skipped = 0;

      try {
        const parsedRows = parseBankCsvStatement(csvText);
        const { ledgerService, ledgerRuleService } = await getFinanceServices(op.scopeId);
        const expenseSys = await ledgerService.ensureSystemAccount("EXPENSE");
        const incomeSys = await ledgerService.ensureSystemAccount("INCOME");

        for (const row of parsedRows) {
          const isExpense = row.entry_type === "EXPENSE";
          const sysAcc = isExpense ? expenseSys : incomeSys;
          const ruleMatch = await ledgerRuleService.applyRules({
            entry_group_id: "csv",
            leg_number: 1,
            total_legs: 2,
            entry_type: row.entry_type,
            status: "PENDING",
            account_id: accountId,
            amount_paise: isExpense ? -row.amount_paise : row.amount_paise,
            counterparty_account_id: sysAcc.id,
            note: row.note,
            merchant: row.merchant,
            category: null,
            tags: [],
            occurred_at_ms: row.occurred_at_ms,
            posted_at_ms: null,
            is_reconciled: false,
            reconciled_at_ms: null,
            source: "PDF_CSV",
            source_ref: row.source_ref,
            deduplication_hash: row.deduplication_hash,
            credit_card_id: null,
            loan_emi_id: null,
            subscription_id: null,
          });

          try {
            await ledgerService.createEntry({
              entry_type: row.entry_type,
              status: "PENDING",
              occurred_at_ms: row.occurred_at_ms,
              merchant: row.merchant,
              note: row.note,
              category: ruleMatch?.suggested_category ?? null,
              tags: ruleMatch?.suggested_tags ?? [],
              source: "PDF_CSV",
              source_ref: row.source_ref,
              deduplication_hash: row.deduplication_hash,
              legs: [
                {
                  account_id: accountId,
                  amount_paise: isExpense ? -row.amount_paise : row.amount_paise,
                  counterparty_account_id: sysAcc.id,
                },
                {
                  account_id: sysAcc.id,
                  amount_paise: isExpense ? row.amount_paise : -row.amount_paise,
                  counterparty_account_id: accountId,
                },
              ],
            });
            imported += 1;
          } catch {
            skipped += 1;
          }
        }

        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return { imported, skipped };
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return { imported, skipped };
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to import CSV" });
        }
        return { imported, skipped };
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    ingestAlertText: async (text, accountId, source) => {
      const op = captureScopeOperation();
      bindScope(op.scopeId);
      set({ saving: true, error: null });
      try {
        const parsed = parseBankAlertText(text, { source });
        if (!parsed) {
          return { ok: false, error: "Could not detect an INR amount in that message." };
        }

        const { ledgerService, ledgerRuleService } = await getFinanceServices(op.scopeId);
        const isExpense = parsed.entry_type === "EXPENSE";
        const sysAcc = await ledgerService.ensureSystemAccount(isExpense ? "EXPENSE" : "INCOME");
        const ruleMatch = await ledgerRuleService.applyRules({
          entry_group_id: "alert",
          leg_number: 1,
          total_legs: 2,
          entry_type: parsed.entry_type,
          status: "PENDING",
          account_id: accountId,
          amount_paise: isExpense ? -parsed.amount_paise : parsed.amount_paise,
          counterparty_account_id: sysAcc.id,
          note: parsed.note,
          merchant: parsed.merchant,
          category: null,
          tags: [],
          occurred_at_ms: parsed.occurred_at_ms,
          posted_at_ms: null,
          is_reconciled: false,
          reconciled_at_ms: null,
          source: parsed.source,
          source_ref: parsed.source_ref,
          deduplication_hash: parsed.deduplication_hash,
          credit_card_id: null,
          loan_emi_id: null,
          subscription_id: null,
        });

        await ledgerService.createEntry({
          entry_type: parsed.entry_type,
          status: "PENDING",
          occurred_at_ms: parsed.occurred_at_ms,
          merchant: parsed.merchant,
          note: parsed.note,
          category: ruleMatch?.suggested_category ?? null,
          tags: ruleMatch?.suggested_tags ?? [],
          source: parsed.source,
          source_ref: parsed.source_ref,
          deduplication_hash: parsed.deduplication_hash,
          legs: [
            {
              account_id: accountId,
              amount_paise: isExpense ? -parsed.amount_paise : parsed.amount_paise,
              counterparty_account_id: sysAcc.id,
            },
            {
              account_id: sysAcc.id,
              amount_paise: isExpense ? parsed.amount_paise : -parsed.amount_paise,
              counterparty_account_id: accountId,
            },
          ],
        });

        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return { ok: true, parsed };
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return { ok: true, parsed };
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Failed to ingest alert text";
        if (isScopeOperationCurrent(op)) set({ error: msg });
        return { ok: false, error: msg };
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    runAlertCheck: async () => {
      const op = captureScopeOperation();
      try {
        const { db } = await getFinanceServices(op.scopeId);
        const res = await evaluateFinanceAlerts(db);
        if (res.createdAlertIds.length > 0) {
          void useAlertStore.getState().loadAlerts();
          triggerBackgroundSync(op.scopeId);
        }
        return res.createdAlertIds.length;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to evaluate finance alerts" });
        }
        return 0;
      }
    },

    createBudget: async (input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { budgetService } = await getFinanceServices(op.scopeId);
        const created = await budgetService.createBudget(input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return mapEntity<FinanceBudget>(created, "budget");
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to create budget" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    updateBudget: async (budgetId, input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { budgetService } = await getFinanceServices(op.scopeId);
        const updated = await budgetService.updateBudget(budgetId, input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return updated ? mapEntity<FinanceBudget>(updated, "budget") : null;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to update budget" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    deleteBudget: async (budgetId) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { budgetService } = await getFinanceServices(op.scopeId);
        const ok = await budgetService.deleteBudget(budgetId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to delete budget" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    createCreditCard: async (input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { creditCardService } = await getFinanceServices(op.scopeId);
        const created = await creditCardService.createCreditCard(input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return mapEntity<FinanceCreditCard>(created, "credit_card");
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to create credit card" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    updateCreditCard: async (cardId, input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { creditCardService } = await getFinanceServices(op.scopeId);
        const updated = await creditCardService.updateCreditCard(cardId, input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return updated ? mapEntity<FinanceCreditCard>(updated, "credit_card") : null;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to update credit card" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    deleteCreditCard: async (cardId) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { creditCardService } = await getFinanceServices(op.scopeId);
        const ok = await creditCardService.deleteCreditCard(cardId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to delete credit card" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    recordCardPayment: async (cardId, fromAccountId, amountPaise) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerService, creditCardService } = await getFinanceServices(op.scopeId);
        const card = await creditCardService.getCreditCard(cardId);
        if (!card) throw new Error("Credit card not found.");
        const cardAccountId = (card.payload as unknown as CreditCardPayload).account_id;
        const absAmount = Math.abs(Math.round(amountPaise));
        if (absAmount <= 0) throw new Error("Payment amount must be positive.");

        const nowMs = Date.now();
        await ledgerService.createEntry({
          entry_type: "TRANSFER",
          legs: [
            {
              account_id: fromAccountId,
              amount_paise: -absAmount,
              counterparty_account_id: cardAccountId,
            },
            {
              account_id: cardAccountId,
              amount_paise: absAmount,
              counterparty_account_id: fromAccountId,
            },
          ],
          category: "Credit Card Payment",
          note: "Credit card bill payment",
          occurred_at_ms: nowMs,
          credit_card_id: cardId,
        });
        await creditCardService.recordPayment(cardId, absAmount, nowMs);
        await creditCardService.recalculateStatement(cardId);

        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return true;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to record card payment" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    createLoan: async (input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { loanEmiService } = await getFinanceServices(op.scopeId);
        const created = await loanEmiService.createLoanEmi(input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return mapEntity<FinanceLoan>(created, "loan_emi");
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to create loan" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    updateLoan: async (loanId, input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { loanEmiService } = await getFinanceServices(op.scopeId);
        const updated = await loanEmiService.updateLoanEmi(loanId, input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return updated ? mapEntity<FinanceLoan>(updated, "loan_emi") : null;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to update loan" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    deleteLoan: async (loanId) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { loanEmiService } = await getFinanceServices(op.scopeId);
        const ok = await loanEmiService.deleteLoanEmi(loanId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to delete loan" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    recordLoanPayment: async (loanId, fromAccountId, amountPaise) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerService, loanEmiService } = await getFinanceServices(op.scopeId);
        const loan = await loanEmiService.getLoanEmi(loanId);
        if (!loan) throw new Error("Loan not found.");
        const loanAccountId = (loan.payload as unknown as LoanEmiPayload).account_id;
        const absAmount = Math.abs(Math.round(amountPaise));
        if (absAmount <= 0) throw new Error("Payment amount must be positive.");

        const nowMs = Date.now();
        await ledgerService.createEntry({
          entry_type: "TRANSFER",
          legs: [
            {
              account_id: fromAccountId,
              amount_paise: -absAmount,
              counterparty_account_id: loanAccountId,
            },
            {
              account_id: loanAccountId,
              amount_paise: absAmount,
              counterparty_account_id: fromAccountId,
            },
          ],
          category: "Loan EMI",
          note: "Loan EMI payment",
          occurred_at_ms: nowMs,
          loan_emi_id: loanId,
        });
        await loanEmiService.recordPayment(loanId, absAmount, nowMs);
        await loanEmiService.recalculateLoan(loanId);

        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return true;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to record EMI payment" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    createSubscription: async (input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { subscriptionService } = await getFinanceServices(op.scopeId);
        const created = await subscriptionService.createSubscription(input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return mapEntity<FinanceSubscription>(created, "subscription");
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to create subscription" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    updateSubscription: async (subscriptionId, input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { subscriptionService } = await getFinanceServices(op.scopeId);
        const updated = await subscriptionService.updateSubscription(subscriptionId, input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return updated ? mapEntity<FinanceSubscription>(updated, "subscription") : null;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to update subscription" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    deleteSubscription: async (subscriptionId) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { subscriptionService } = await getFinanceServices(op.scopeId);
        const ok = await subscriptionService.deleteSubscription(subscriptionId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to delete subscription" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    toggleSubscriptionPause: async (subscriptionId) => {
      const target = get().subscriptions.find((s) => s.id === subscriptionId);
      if (!target) return false;
      const updated = await get().updateSubscription(subscriptionId, {
        is_paused: !target.payload.is_paused,
      });
      return Boolean(updated);
    },

    createRule: async (input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerRuleService } = await getFinanceServices(op.scopeId);
        const created = await ledgerRuleService.createRule(input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return mapEntity<FinanceRule>(created, "ledger_rule");
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to create rule" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    updateRule: async (ruleId, input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerRuleService } = await getFinanceServices(op.scopeId);
        const updated = await ledgerRuleService.updateRule(ruleId, input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return updated ? mapEntity<FinanceRule>(updated, "ledger_rule") : null;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to update rule" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    deleteRule: async (ruleId) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { ledgerRuleService } = await getFinanceServices(op.scopeId);
        const ok = await ledgerRuleService.deleteRule(ruleId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to delete rule" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    toggleRule: async (ruleId) => {
      const target = get().rules.find((r) => r.id === ruleId);
      if (!target) return false;
      const updated = await get().updateRule(ruleId, {
        is_enabled: !target.payload.is_enabled,
      });
      return Boolean(updated);
    },

    createIou: async (input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { iouService } = await getFinanceServices(op.scopeId);
        const created = await iouService.createIou(input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return mapEntity<FinanceIou>(created, "finance_iou");
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to create IOU" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    updateIou: async (iouId, input) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { iouService } = await getFinanceServices(op.scopeId);
        const updated = await iouService.updateIou(iouId, input);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return null;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return updated ? mapEntity<FinanceIou>(updated, "finance_iou") : null;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to update IOU" });
        }
        return null;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    deleteIou: async (iouId) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { iouService } = await getFinanceServices(op.scopeId);
        const ok = await iouService.deleteIou(iouId);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return ok;
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to delete IOU" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },

    settleIou: async (iouId, amountPaise) => {
      const op = captureScopeOperation();
      set({ saving: true, error: null });
      try {
        const { iouService } = await getFinanceServices(op.scopeId);
        const updated = await iouService.recordSettlement(iouId, amountPaise);
        if (!isScopeOperationCurrent(op)) {
          discardStaleScope(op);
          return false;
        }
        await get().loadData();
        triggerBackgroundSync(op.scopeId);
        return Boolean(updated);
      } catch (e) {
        if (isScopeOperationCurrent(op)) {
          set({ error: e instanceof Error ? e.message : "Failed to record settlement" });
        }
        return false;
      } finally {
        if (isScopeOperationCurrent(op)) set({ saving: false });
      }
    },
  };
});

// Register post-sync hook to refresh finance data
registerPostSyncHook(async () => {
  const { loadData } = useFinanceStore.getState();
  await loadData();
});

import { BudgetService, LedgerService, LocalDatabase, initLocalDatabase } from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("BudgetService rollover", () => {
  let executor: NodeSqliteExecutor;
  let ledger: LedgerService;
  let budgets: BudgetService;
  let accountId: string;
  let expenseAccountId: string;

  beforeEach(async () => {
    executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    const db = new LocalDatabase(executor);
    ledger = new LedgerService(db);
    budgets = new BudgetService(db, ledger);
    const account = await ledger.createAccount(
      {
        name: "Checking",
        type: "ASSET",
        sub_type: "BANK",
        balance_paise: 1_000_000,
      },
      "local",
    );
    const expenseAccount = await ledger.createAccount(
      {
        name: "Expenses",
        type: "EXPENSE",
        sub_type: "EXPENSE",
        balance_paise: 0,
      },
      "local",
    );
    accountId = account.id;
    expenseAccountId = expenseAccount.id;
  });

  afterEach(async () => {
    await executor.close();
  });

  it("rolls over unused integer paise from the previous period when rollover_enabled is true", async () => {
    const novStart = new Date(2026, 10, 1, 0, 0, 0, 0).getTime();
    const decStart = new Date(2026, 11, 1, 0, 0, 0, 0).getTime();

    await budgets.createBudget({
      category: "Food",
      amount_paise: 500_000,
      period: "MONTHLY",
      period_start_ms: novStart,
      rollover_enabled: true,
    });
    await ledger.createEntry({
      entry_type: "EXPENSE",
      category: "Food",
      occurred_at_ms: new Date(2026, 10, 15, 12, 0, 0, 0).getTime(),
      legs: [
        { account_id: expenseAccountId, amount_paise: 320_000, category: "Food" },
        { account_id: accountId, amount_paise: -320_000, category: "Food" },
      ],
    });

    const decBudget = await budgets.createBudget({
      category: "Food",
      amount_paise: 500_000,
      period: "MONTHLY",
      period_start_ms: decStart,
      rollover_enabled: true,
    });
    await ledger.createEntry({
      entry_type: "EXPENSE",
      category: "Food",
      occurred_at_ms: new Date(2026, 11, 5, 12, 0, 0, 0).getTime(),
      legs: [
        { account_id: expenseAccountId, amount_paise: 100_000, category: "Food" },
        { account_id: accountId, amount_paise: -100_000, category: "Food" },
      ],
    });

    const status = await budgets.getBudgetStatus(decBudget.id);
    expect(status?.rollover_from_previous_paise).toBe(180_000);
    expect(status?.spent_paise).toBe(100_000);
    expect(status?.remaining_paise).toBe(580_000);
  });

  it("never rolls over negative deficit when previous period was overspent", async () => {
    const novStart = new Date(2026, 10, 1, 0, 0, 0, 0).getTime();
    const decStart = new Date(2026, 11, 1, 0, 0, 0, 0).getTime();

    await budgets.createBudget({
      category: "Travel",
      amount_paise: 200_000,
      period: "MONTHLY",
      period_start_ms: novStart,
      rollover_enabled: true,
    });
    await ledger.createEntry({
      entry_type: "EXPENSE",
      category: "Travel",
      occurred_at_ms: new Date(2026, 10, 10, 12, 0, 0, 0).getTime(),
      legs: [
        { account_id: expenseAccountId, amount_paise: 250_000, category: "Travel" },
        { account_id: accountId, amount_paise: -250_000, category: "Travel" },
      ],
    });

    const decBudget = await budgets.createBudget({
      category: "Travel",
      amount_paise: 200_000,
      period: "MONTHLY",
      period_start_ms: decStart,
      rollover_enabled: true,
    });

    const status = await budgets.getBudgetStatus(decBudget.id);
    expect(status?.rollover_from_previous_paise).toBe(0);
    expect(status?.remaining_paise).toBe(200_000);
  });

  it("ignores previous surplus when rollover_enabled is false", async () => {
    const novStart = new Date(2026, 10, 1, 0, 0, 0, 0).getTime();
    const decStart = new Date(2026, 11, 1, 0, 0, 0, 0).getTime();

    await budgets.createBudget({
      category: "Books",
      amount_paise: 100_000,
      period: "MONTHLY",
      period_start_ms: novStart,
      rollover_enabled: true,
    });

    const decBudget = await budgets.createBudget({
      category: "Books",
      amount_paise: 100_000,
      period: "MONTHLY",
      period_start_ms: decStart,
      rollover_enabled: false,
    });

    const status = await budgets.getBudgetStatus(decBudget.id);
    expect(status?.rollover_from_previous_paise).toBe(0);
    expect(status?.remaining_paise).toBe(100_000);
  });
});

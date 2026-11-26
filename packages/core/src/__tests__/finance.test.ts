import {
  BlockingAlertService,
  BudgetService,
  CreditCardService,
  IouService,
  LedgerRuleService,
  LedgerService,
  LoanEmiService,
  LocalDatabase,
  SubscriptionService,
  computeExpenseShares,
  computeFinanceDeduplicationHash,
  evaluateFinanceAlerts,
  initLocalDatabase,
  normalizeMerchant,
  parseBankAlertText,
  parseBankCsvStatement,
  simplifySplitDebts,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { describe, expect, it } from "vitest";

async function setupFinanceDb() {
  const executor = new NodeSqliteExecutor(":memory:");
  await initLocalDatabase(executor);
  const db = new LocalDatabase(executor);
  const ledger = new LedgerService(db);
  const budgets = new BudgetService(db, ledger);
  const cards = new CreditCardService(db, ledger);
  const loans = new LoanEmiService(db, ledger);
  const subs = new SubscriptionService(db, ledger);
  const rules = new LedgerRuleService(db);
  return { executor, db, ledger, budgets, cards, loans, subs, rules };
}

describe("Finance core services", () => {
  it("updates accounts and balances in place without creating duplicate rows", async () => {
    const { executor, ledger } = await setupFinanceDb();
    try {
      const bank = await ledger.createAccount(
        {
          name: "HDFC Savings",
          type: "ASSET",
          sub_type: "BANK",
          balance_paise: 100_000,
        },
        "scope-1",
      );

      await ledger.updateAccount(bank.id, { name: "HDFC Primary" });
      const expenseAcc = await ledger.ensureSystemAccount("EXPENSE");

      const entry = await ledger.createEntry({
        entry_type: "EXPENSE",
        occurred_at_ms: Date.now(),
        merchant: "Swiggy",
        category: "Food",
        tags: ["delivery"],
        legs: [
          { account_id: expenseAcc.id, amount_paise: 25_000, counterparty_account_id: bank.id },
          { account_id: bank.id, amount_paise: -25_000, counterparty_account_id: expenseAcc.id },
        ],
      });

      const accounts = await ledger.listAccounts();
      expect(accounts).toHaveLength(1);
      expect(accounts[0]?.id).toBe(bank.id);
      expect(accounts[0]?.payload.name).toBe("HDFC Primary");
      expect(accounts[0]?.payload.balance_paise).toBe(75_000);

      // Voiding reverses the balance and updates the same entry rows
      const voided = await ledger.voidEntryGroup(entry.entry_group_id);
      expect(voided).toBe(true);

      const afterVoid = await ledger.getAccountBalance(bank.id);
      expect(afterVoid?.balance_paise).toBe(100_000);

      const entries = await ledger.listEntries();
      expect(entries).toHaveLength(2);
      expect(entries.every((e) => e.payload.status === "VOIDED")).toBe(true);
    } finally {
      await executor.close();
    }
  });

  it("computes budget status without double-counting legs and excludes voided entries", async () => {
    const { executor, ledger, budgets } = await setupFinanceDb();
    try {
      const bank = await ledger.createAccount(
        { name: "Cash", type: "ASSET", sub_type: "CASH_IN_HAND", balance_paise: 500_000 },
        "scope-1",
      );
      const expenseAcc = await ledger.ensureSystemAccount("EXPENSE");

      const now = new Date();
      const periodStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const budget = await budgets.createBudget({
        category: "Food",
        period: "MONTHLY",
        period_start_ms: periodStartMs,
        amount_paise: 100_000,
      });

      await budgets.updateBudget(budget.id, { amount_paise: 120_000 });
      expect(await budgets.listBudgets()).toHaveLength(1);

      await ledger.createEntry({
        entry_type: "EXPENSE",
        occurred_at_ms: Date.now(),
        category: "Food",
        legs: [
          { account_id: expenseAcc.id, amount_paise: 30_000, counterparty_account_id: bank.id },
          { account_id: bank.id, amount_paise: -30_000, counterparty_account_id: expenseAcc.id },
        ],
      });

      const voidedGroup = await ledger.createEntry({
        entry_type: "EXPENSE",
        occurred_at_ms: Date.now(),
        category: "Food",
        legs: [
          { account_id: expenseAcc.id, amount_paise: 40_000, counterparty_account_id: bank.id },
          { account_id: bank.id, amount_paise: -40_000, counterparty_account_id: expenseAcc.id },
        ],
      });
      await ledger.voidEntryGroup(voidedGroup.entry_group_id);

      const status = await budgets.getBudgetStatus(budget.id);
      expect(status?.spent_paise).toBe(30_000);
      expect(status?.remaining_paise).toBe(90_000);
    } finally {
      await executor.close();
    }
  });

  it("updates credit cards, loans, subscriptions, and rules without duplicating rows", async () => {
    const { executor, ledger, cards, loans, subs, rules } = await setupFinanceDb();
    try {
      const cardAcc = await ledger.createAccount(
        {
          name: "Millennia",
          type: "LIABILITY",
          sub_type: "CREDIT_CARD",
          credit_limit_paise: 200_000,
        },
        "scope-1",
      );
      const card = await cards.createCreditCard({
        account_id: cardAcc.id,
        statement_day: 15,
        payment_due_day: 5,
      });
      await cards.updateCreditCard(card.id, { reward_program: "Cashback" });
      await cards.recordPayment(card.id, 50_000);
      await cards.recalculateStatement(card.id);
      expect(await cards.listCreditCards()).toHaveLength(1);

      const loanAcc = await ledger.createAccount(
        { name: "Home Loan", type: "LIABILITY", sub_type: "LOAN" },
        "scope-1",
      );
      const dueMs = Date.now() + 5 * 86_400_000;
      const loan = await loans.createLoanEmi({
        account_id: loanAcc.id,
        original_principal_paise: 1_000_000,
        interest_rate_annual_bps: 850,
        tenure_months: 12,
        emi_amount_paise: 90_000,
        next_due_at_ms: dueMs,
      });
      await loans.updateLoanEmi(loan.id, { emi_amount_paise: 95_000 });
      await loans.recalculateLoan(loan.id);
      const allLoans = await loans.listLoanEmis();
      expect(allLoans).toHaveLength(1);
      expect(allLoans[0]?.payload.next_due_at_ms).toBe(dueMs);

      const sub = await subs.createSubscription({
        name: "iCloud+",
        amount_paise: 7500,
        frequency: "MONTHLY",
        billing_day: 10,
        start_at_ms: Date.now(),
      });
      await subs.updateSubscription(sub.id, { is_paused: true });
      expect(await subs.listSubscriptions()).toHaveLength(1);

      const rule = await rules.createRule({
        name: "Swiggy Food",
        match_merchant_contains: "swiggy",
        set_category: "Food",
      });
      await rules.updateRule(rule.id, { priority: 90 });
      expect(await rules.listRules()).toHaveLength(1);

      const noMerchantMatch = await rules.applyRules({
        entry_group_id: "g1",
        leg_number: 1,
        total_legs: 2,
        entry_type: "EXPENSE",
        status: "POSTED",
        account_id: "a1",
        amount_paise: -1000,
        counterparty_account_id: null,
        note: null,
        merchant: null,
        category: null,
        tags: [],
        occurred_at_ms: Date.now(),
        posted_at_ms: null,
        is_reconciled: false,
        reconciled_at_ms: null,
        source: "MANUAL",
        source_ref: null,
        deduplication_hash: null,
        credit_card_id: null,
        loan_emi_id: null,
        subscription_id: null,
      });
      expect(noMerchantMatch).toBeNull();
    } finally {
      await executor.close();
    }
  });

  it("manages IOUs and settlements without duplicating rows", async () => {
    const { executor, db } = await setupFinanceDb();
    try {
      const ious = new IouService(db);
      const iou = await ious.createIou({
        person_name: "Rahul",
        direction: "LENT",
        total_amount_paise: 100_000,
        note: "Dinner split",
      });

      await ious.recordSettlement(iou.id, 40_000);
      let fetched = await ious.getIou(iou.id);
      expect(fetched?.payload.settled_amount_paise).toBe(40_000);
      expect(fetched?.payload.status).toBe("PARTIAL");

      await ious.recordSettlement(iou.id, 80_000);
      fetched = await ious.getIou(iou.id);
      expect(fetched?.payload.settled_amount_paise).toBe(100_000);
      expect(fetched?.payload.status).toBe("SETTLED");
      expect(await ious.listIous()).toHaveLength(1);
    } finally {
      await executor.close();
    }
  });

  it("parses Indian bank SMS/Email alerts and CSV statements with deduplication", () => {
    expect(normalizeMerchant("UPI/123456789/SWIGGY@okicici")).toBe("Swiggy");

    const hdfcDebit = parseBankAlertText(
      "Rs. 450.00 debited from A/c XX1234 on 06-12-26 to SWIGGY@okaxis. Avl Bal Rs. 12,000.",
      { source: "SMS", occurredAtMs: 1700000000000 },
    );
    expect(hdfcDebit?.entry_type).toBe("EXPENSE");
    expect(hdfcDebit?.amount_paise).toBe(45_000);
    expect(hdfcDebit?.merchant).toBe("Swiggy");
    expect(hdfcDebit?.account_last4).toBe("1234");
    expect(hdfcDebit?.deduplication_hash).toHaveLength(64);

    const sbiCredit = parseBankAlertText(
      "Your A/c XX9876 is credited by INR 50,000.00 from ACME CORP on 01-12-26.",
      { source: "EMAIL", occurredAtMs: 1700000000000 },
    );
    expect(sbiCredit?.entry_type).toBe("INCOME");
    expect(sbiCredit?.amount_paise).toBe(5_000_000);

    const csv = [
      "Date,Narration,Debit,Credit",
      '01/12/2026,"UPI-ZOMATO-ORDER",350.50,',
      '02/12/2026,"NEFT SALARY ACME",0,75000.00',
    ].join("\n");
    const rows = parseBankCsvStatement(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.entry_type).toBe("EXPENSE");
    expect(rows[0]?.amount_paise).toBe(35_050);
    expect(rows[0]?.merchant).toBe("Zomato");
    expect(rows[1]?.entry_type).toBe("INCOME");
    expect(rows[1]?.amount_paise).toBe(7_500_000);
  });

  it("approves pending entries and deduplicates evaluated finance blocking alerts", async () => {
    const { executor, db, ledger, budgets } = await setupFinanceDb();
    try {
      const bank = await ledger.createAccount(
        { name: "Bank", type: "ASSET", sub_type: "BANK", balance_paise: 500_000 },
        "scope-1",
      );
      const expenseAcc = await ledger.ensureSystemAccount("EXPENSE");

      const pending = await ledger.createEntry({
        entry_type: "EXPENSE",
        status: "PENDING",
        occurred_at_ms: Date.now(),
        merchant: "Swiggy",
        legs: [
          { account_id: expenseAcc.id, amount_paise: 90_000, counterparty_account_id: bank.id },
          { account_id: bank.id, amount_paise: -90_000, counterparty_account_id: expenseAcc.id },
        ],
      });

      const approved = await ledger.approveEntryGroup(pending.entry_group_id, {
        category: "Food",
      });
      expect(approved).toBe(true);
      const group = await ledger.getEntryGroup(pending.entry_group_id);
      expect(group?.legs[0]?.status).toBe("POSTED");
      expect(group?.legs[0]?.category).toBe("Food");

      const now = new Date();
      const monthStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      await budgets.createBudget({
        category: "Food",
        period: "MONTHLY",
        period_start_ms: monthStartMs,
        amount_paise: 100_000,
        alert_threshold_pct: 80,
        trigger_blocking_alert: true,
      });

      const firstEval = await evaluateFinanceAlerts(db);
      expect(firstEval.createdAlertIds).toHaveLength(1);
      expect(firstEval.budgetThresholdsHit).toBe(1);

      // Second evaluation must not create duplicate active alerts
      const secondEval = await evaluateFinanceAlerts(db);
      expect(secondEval.createdAlertIds).toHaveLength(0);

      const alertService = new BlockingAlertService(db);
      expect(await alertService.listAlerts({ statuses: ["ACTIVE"] })).toHaveLength(1);
    } finally {
      await executor.close();
    }
  });

  it("computes equal/exact/percent splits in integer paise and simplifies group debts", () => {
    const equal = computeExpenseShares({
      id: "e1",
      title: "Cab",
      amount_paise: 10_000,
      paid_by: "You",
      mode: "EQUAL",
      participants: ["You", "Rahul", "Priya"],
    });
    expect(equal.You! + equal.Rahul! + equal.Priya!).toBe(10_000);
    expect(equal.You).toBe(3334);
    expect(equal.Rahul).toBe(3333);

    const exact = computeExpenseShares({
      id: "e2",
      title: "Dinner",
      amount_paise: 50_000,
      paid_by: "Rahul",
      mode: "EXACT",
      participants: ["You", "Rahul"],
      exact_shares_paise: { You: 30_000, Rahul: 20_000 },
    });
    expect(exact).toEqual({ You: 30_000, Rahul: 20_000 });

    const percent = computeExpenseShares({
      id: "e3",
      title: "Snacks",
      amount_paise: 10_000,
      paid_by: "Priya",
      mode: "PERCENT",
      participants: ["You", "Priya"],
      percent_shares: { You: 60, Priya: 40 },
    });
    expect(percent).toEqual({ You: 6000, Priya: 4000 });

    const summary = simplifySplitDebts(
      ["You", "Rahul", "Priya"],
      [
        {
          id: "g1",
          title: "Hotel",
          amount_paise: 90_000,
          paid_by: "You",
          mode: "EQUAL",
          participants: ["You", "Rahul", "Priya"],
        },
        {
          id: "g2",
          title: "Dinner",
          amount_paise: 30_000,
          paid_by: "Rahul",
          mode: "EQUAL",
          participants: ["You", "Rahul", "Priya"],
        },
      ],
    );
    expect(summary.total_spent_paise).toBe(120_000);
    expect(summary.balances_paise).toEqual({
      You: 50_000,
      Rahul: -10_000,
      Priya: -40_000,
    });
    expect(summary.transfers).toEqual([
      { from: "Priya", to: "You", amount_paise: 40_000 },
      { from: "Rahul", to: "You", amount_paise: 10_000 },
    ]);
  });

  it("deletes posted and voided entry groups cleanly without double-reversing balances", async () => {
    const { executor, ledger } = await setupFinanceDb();
    try {
      const bank = await ledger.createAccount(
        { name: "Bank", type: "ASSET", sub_type: "BANK", balance_paise: 100_000 },
        "scope-1",
      );
      const expenseAcc = await ledger.ensureSystemAccount("EXPENSE");

      const posted = await ledger.createEntry({
        entry_type: "EXPENSE",
        occurred_at_ms: Date.now(),
        merchant: "Uber",
        legs: [
          { account_id: expenseAcc.id, amount_paise: 20_000, counterparty_account_id: bank.id },
          { account_id: bank.id, amount_paise: -20_000, counterparty_account_id: expenseAcc.id },
        ],
      });
      expect((await ledger.getAccountBalance(bank.id))?.balance_paise).toBe(80_000);

      expect(await ledger.deleteEntryGroup(posted.entry_group_id)).toBe(true);
      expect((await ledger.getAccountBalance(bank.id))?.balance_paise).toBe(100_000);
      expect(await ledger.listEntries()).toHaveLength(0);

      // Voided entry group should not reverse balance a second time when deleted
      const toVoid = await ledger.createEntry({
        entry_type: "EXPENSE",
        occurred_at_ms: Date.now(),
        merchant: "Swiggy",
        legs: [
          { account_id: expenseAcc.id, amount_paise: 15_000, counterparty_account_id: bank.id },
          { account_id: bank.id, amount_paise: -15_000, counterparty_account_id: expenseAcc.id },
        ],
      });
      await ledger.voidEntryGroup(toVoid.entry_group_id);
      expect((await ledger.getAccountBalance(bank.id))?.balance_paise).toBe(100_000);

      expect(await ledger.deleteEntryGroup(toVoid.entry_group_id)).toBe(true);
      expect((await ledger.getAccountBalance(bank.id))?.balance_paise).toBe(100_000);
      expect(await ledger.listEntries()).toHaveLength(0);
    } finally {
      await executor.close();
    }
  });

  it("handles 0% No-Cost EMI loans and partial payments below interest due", async () => {
    const { executor, ledger, loans } = await setupFinanceDb();
    try {
      const bank = await ledger.createAccount(
        { name: "Checking", type: "ASSET", sub_type: "BANK", balance_paise: 1_000_000 },
        "scope-1",
      );
      const loanAcc = await ledger.createAccount(
        { name: "No-Cost EMI", type: "LIABILITY", sub_type: "LOAN" },
        "scope-1",
      );
      const dueMs = Date.now() + 10 * 86_400_000;
      const noCostLoan = await loans.createLoanEmi({
        account_id: loanAcc.id,
        original_principal_paise: 100_000,
        interest_rate_annual_bps: 0,
        tenure_months: 4,
        emi_amount_paise: 25_000,
        next_due_at_ms: dueMs,
      });

      const status = await loans.getLoanEmiStatus(noCostLoan.id);
      expect(status?.months_remaining).toBe(4);
      expect(status?.estimated_total_interest_paise).toBe(0);

      const schedule = await loans.getPaymentSchedule(noCostLoan.id);
      expect(schedule).toHaveLength(4);
      expect(schedule.reduce((acc, s) => acc + s.principal_paise, 0)).toBe(100_000);
      expect(schedule[3]?.remaining_principal_paise).toBe(0);

      // Partial payment smaller than monthly interest on an interest-bearing loan
      const interestLoanAcc = await ledger.createAccount(
        { name: "Personal Loan", type: "LIABILITY", sub_type: "LOAN" },
        "scope-1",
      );
      const interestLoan = await loans.createLoanEmi({
        account_id: interestLoanAcc.id,
        original_principal_paise: 1_200_000,
        interest_rate_annual_bps: 1200, // 1% monthly = 12,000 paise
        tenure_months: 12,
        emi_amount_paise: 106_619,
        next_due_at_ms: dueMs,
      });
      await ledger.createEntry({
        entry_type: "TRANSFER",
        occurred_at_ms: Date.now() - 86_400_000,
        legs: [
          {
            account_id: interestLoanAcc.id,
            amount_paise: 5_000,
            counterparty_account_id: bank.id,
          },
          {
            account_id: bank.id,
            amount_paise: -5_000,
            counterparty_account_id: interestLoanAcc.id,
          },
        ],
      });
      const recalculated = await loans.recalculateLoan(interestLoan.id);
      expect(recalculated?.payload.remaining_principal_paise).toBe(1_200_000);
    } finally {
      await executor.close();
    }
  });

  it("advances DAILY and WEEKLY subscriptions past today and respects start_at_ms in projections", async () => {
    const { executor, subs } = await setupFinanceDb();
    try {
      const now = new Date();
      const startOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const daily = await subs.createSubscription({
        name: "Daily Coffee",
        amount_paise: 10_000,
        frequency: "DAILY",
        billing_day: 1,
        start_at_ms: startOfTodayMs,
      });
      const weekly = await subs.createSubscription({
        name: "Weekly Milk",
        amount_paise: 20_000,
        frequency: "WEEKLY",
        billing_day: 1,
        start_at_ms: startOfTodayMs,
      });

      const dailyStatus = await subs.getSubscriptionStatus(daily.id);
      const weeklyStatus = await subs.getSubscriptionStatus(weekly.id);
      expect(dailyStatus?.days_until_next).toBeGreaterThanOrEqual(0);
      expect(dailyStatus?.is_overdue).toBe(false);
      expect(weeklyStatus?.days_until_next).toBeGreaterThanOrEqual(0);
      expect(weeklyStatus?.is_overdue).toBe(false);

      const projection = await subs.getMonthlyProjection(1);
      expect(projection).toHaveLength(1);
      // Should not project billing dates before start_at_ms (today)
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const maxRemainingDays = daysInMonth - now.getDate() + 1;
      const maxExpected = maxRemainingDays * 10_000 + Math.ceil(maxRemainingDays / 7) * 20_000;
      expect(projection[0]?.projected_paise).toBeLessThanOrEqual(maxExpected);
    } finally {
      await executor.close();
    }
  });

  it("parses decimal INR amounts in integer paise and hashes local calendar dates consistently", () => {
    const alert = parseBankAlertText("Debited ₹19.99 at Swiggy");
    expect(alert?.amount_paise).toBe(1999);

    const csv = [
      "Date,Description,Amount",
      "05 Dec 2026,Swiggy Order,+1234.5",
      "05 Dec 2026,Uber Ride,-19.99",
    ].join("\n");
    const rows = parseBankCsvStatement(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.amount_paise).toBe(123450);
    expect(rows[1]?.amount_paise).toBe(1999);

    const midnightHash = computeFinanceDeduplicationHash({
      amountPaise: 1999,
      occurredAtMs: new Date(2026, 11, 5, 0, 0, 0).getTime(),
      merchant: "Swiggy",
    });
    const afternoonHash = computeFinanceDeduplicationHash({
      amountPaise: 1999,
      occurredAtMs: new Date(2026, 11, 5, 14, 30, 0).getTime(),
      merchant: "Swiggy",
    });
    expect(midnightHash).toBe(afternoonHash);
  });
});

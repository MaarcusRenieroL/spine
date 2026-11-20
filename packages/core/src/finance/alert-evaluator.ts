import type {
  BudgetPayload,
  CreditCardPayload,
  FinanceIouPayload,
  LoanEmiPayload,
  SubscriptionPayload,
  SyncEntityType,
} from "@spine/types";
import { BlockingAlertService } from "../alerts/index.js";
import { AutomationEngine } from "../automations/index.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { BudgetService } from "./budget-service.js";
import { CreditCardService } from "./credit-card-service.js";
import { IouService } from "./iou-service.js";
import { LedgerService } from "./ledger-service.js";
import { LoanEmiService } from "./loan-emi-service.js";
import { SubscriptionService } from "./subscription-service.js";

export interface FinanceAlertEvalResult {
  createdAlertIds: string[];
  budgetThresholdsHit: number;
}

function alertKey(entityType: SyncEntityType | null, entityId: string | null): string {
  return `${entityType ?? "none"}:${entityId ?? "none"}`;
}

export async function evaluateFinanceAlerts(
  db: LocalDatabase,
  options: { nowMs?: number } = {},
): Promise<FinanceAlertEvalResult> {
  const nowMs = options.nowMs ?? Date.now();
  const alertService = new BlockingAlertService(db);
  const automationEngine = new AutomationEngine(db);
  const ledger = new LedgerService(db);
  const budgetService = new BudgetService(db, ledger);
  const cardService = new CreditCardService(db, ledger);
  const loanService = new LoanEmiService(db, ledger);
  const subService = new SubscriptionService(db, ledger);
  const iouService = new IouService(db);

  const existingAlerts = await alertService.listAlerts({ statuses: ["ACTIVE", "SNOOZED"] });
  const existingKeys = new Set(
    existingAlerts.map((a) => alertKey(a.required_entity_type, a.required_entity_id)),
  );

  const createdAlertIds: string[] = [];
  let budgetThresholdsHit = 0;

  async function maybeCreateAlert(input: {
    title: string;
    message: string;
    required_action_type: string;
    required_entity_type: SyncEntityType;
    required_entity_id: string;
  }) {
    const key = alertKey(input.required_entity_type, input.required_entity_id);
    if (existingKeys.has(key)) return;
    existingKeys.add(key);
    const created = await alertService.createAlert({
      ...input,
      severity: "HARD_BLOCK",
      nowMs,
    });
    createdAlertIds.push(created.id);
  }

  // 1. Budgets
  const now = new Date(nowMs);
  const monthStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const budgetStatuses = await budgetService.getAllBudgetStatuses(monthStartMs, "MONTHLY");
  for (const st of budgetStatuses) {
    const p = st.budget.payload as unknown as BudgetPayload;
    if (st.percentage_used >= p.alert_threshold_pct) {
      budgetThresholdsHit += 1;
      await automationEngine.dispatchEvent(
        "budget.threshold_reached",
        {
          budget_id: st.budget.id,
          category: p.category,
          percentage_used: Math.round(st.percentage_used),
          spent_paise: st.spent_paise,
          amount_paise: p.amount_paise,
        },
        { nowMs },
      );
      if (p.trigger_blocking_alert) {
        await maybeCreateAlert({
          title: `Budget Alert: ${p.category}`,
          message: `${p.category} spending reached ${st.percentage_used.toFixed(0)}% of your budget.`,
          required_action_type: "review_budget",
          required_entity_type: "budget",
          required_entity_id: st.budget.id,
        });
      }
    }
  }

  // 2. Credit Cards
  const cards = await cardService.listCreditCards();
  for (const card of cards) {
    const alerts = await cardService.checkAndCreateAlerts(card.id);
    if (alerts.due_alert || alerts.utilization_alert) {
      const p = card.payload as unknown as CreditCardPayload;
      await maybeCreateAlert({
        title: alerts.due_alert ? "Credit Card Payment Due" : "Credit Card High Utilization",
        message: alerts.due_alert
          ? `Credit card bill due on day ${p.payment_due_day}.`
          : `Credit card utilization exceeded ${p.utilization_alert_pct}%.`,
        required_action_type: "pay_credit_card",
        required_entity_type: "credit_card",
        required_entity_id: card.id,
      });
    }
  }

  // 3. Loans / EMIs
  const loans = await loanService.listLoanEmis();
  for (const loan of loans) {
    const dueAlert = await loanService.checkAndCreateAlert(loan.id);
    if (dueAlert) {
      const p = loan.payload as unknown as LoanEmiPayload;
      await maybeCreateAlert({
        title: "Loan EMI Due Soon",
        message: `EMI of ₹${(p.emi_amount_paise / 100).toFixed(2)} is due soon.`,
        required_action_type: "pay_loan_emi",
        required_entity_type: "loan_emi",
        required_entity_id: loan.id,
      });
    }
  }

  // 4. Subscriptions
  const subs = await subService.getActiveSubscriptions();
  for (const sub of subs) {
    const subAlert = await subService.checkAndCreateAlerts(sub.id);
    if (subAlert) {
      const p = sub.payload as unknown as SubscriptionPayload;
      await maybeCreateAlert({
        title: `Subscription Due: ${p.name}`,
        message: `${p.name} renewal of ₹${(p.amount_paise / 100).toFixed(2)} is due soon.`,
        required_action_type: "review_subscription",
        required_entity_type: "subscription",
        required_entity_id: sub.id,
      });
    }
  }

  // 5. Overdue IOUs
  const ious = await iouService.listIous({ limit: 500 });
  for (const iou of ious) {
    const p = iou.payload as unknown as FinanceIouPayload;
    if (
      p.trigger_blocking_alert &&
      p.status !== "SETTLED" &&
      p.due_at_ms !== null &&
      p.due_at_ms <= nowMs
    ) {
      await maybeCreateAlert({
        title: `IOU Overdue: ${p.person_name}`,
        message: `${p.direction === "LENT" ? "Collect from" : "Repay"} ${p.person_name}.`,
        required_action_type: "settle_iou",
        required_entity_type: "finance_iou",
        required_entity_id: iou.id,
      });
    }
  }

  return { createdAlertIds, budgetThresholdsHit };
}

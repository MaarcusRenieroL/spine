import type {
  BudgetPeriod,
  IouDirection,
  LedgerAccountSubType,
  LedgerAccountType,
  RecurringFrequency,
} from "@spine/types";
import { useEffect, useState } from "react";
import { Modal, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import {
  type FinanceAccount,
  type FinanceBudget,
  type FinanceCreditCard,
  type FinanceIou,
  type FinanceLoan,
  type FinanceRule,
  type FinanceSubscription,
  useFinanceStore,
} from "../../state/finance-store";
import { BW } from "../../theme/bw";
import { ModalSafeArea, NavHeader, SegmentedControl, SwitchRow } from "../primitives";
import { Button, Card, Input, Select, type SelectOption, Text } from "../ui";
import {
  ACCOUNT_SUBTYPE_OPTIONS,
  ACCOUNT_TYPE_OPTIONS,
  BUDGET_PERIOD_OPTIONS,
  EXPENSE_CATEGORIES,
  FREQUENCY_OPTIONS,
  type FinanceEntityKind,
  INCOME_CATEGORIES,
  IOU_DIRECTION_OPTIONS,
  formatMsToDateInput,
  paiseToRupeeInput,
  parseDateInputToMs,
  parseRupeesToPaise,
} from "./finance-metadata";

export type FinanceEditorInitial =
  | { kind: "account"; item?: FinanceAccount }
  | { kind: "transaction"; txKind?: "EXPENSE" | "INCOME" | "TRANSFER" }
  | { kind: "budget"; item?: FinanceBudget }
  | { kind: "credit_card"; item?: FinanceCreditCard }
  | { kind: "loan"; item?: FinanceLoan }
  | { kind: "subscription"; item?: FinanceSubscription }
  | { kind: "rule"; item?: FinanceRule }
  | { kind: "iou"; item?: FinanceIou };

const TX_KIND_OPTIONS: readonly { value: "EXPENSE" | "INCOME" | "TRANSFER"; label: string }[] = [
  { value: "EXPENSE", label: "Expense" },
  { value: "INCOME", label: "Income" },
  { value: "TRANSFER", label: "Transfer" },
];

export function FinanceEditorModal({
  visible,
  initial,
  onClose,
}: {
  visible: boolean;
  initial: FinanceEditorInitial | null;
  onClose: () => void;
}) {
  const accounts = useFinanceStore((s) => s.accounts);
  const saving = useFinanceStore((s) => s.saving);
  const createAccount = useFinanceStore((s) => s.createAccount);
  const updateAccount = useFinanceStore((s) => s.updateAccount);
  const recordSimpleTransaction = useFinanceStore((s) => s.recordSimpleTransaction);
  const recordSplitTransaction = useFinanceStore((s) => s.recordSplitTransaction);
  const createBudget = useFinanceStore((s) => s.createBudget);
  const updateBudget = useFinanceStore((s) => s.updateBudget);
  const createCreditCard = useFinanceStore((s) => s.createCreditCard);
  const updateCreditCard = useFinanceStore((s) => s.updateCreditCard);
  const createLoan = useFinanceStore((s) => s.createLoan);
  const updateLoan = useFinanceStore((s) => s.updateLoan);
  const createSubscription = useFinanceStore((s) => s.createSubscription);
  const updateSubscription = useFinanceStore((s) => s.updateSubscription);
  const createRule = useFinanceStore((s) => s.createRule);
  const updateRule = useFinanceStore((s) => s.updateRule);
  const createIou = useFinanceStore((s) => s.createIou);
  const updateIou = useFinanceStore((s) => s.updateIou);

  const [formError, setFormError] = useState<string | null>(null);

  // Account fields
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<LedgerAccountType>("ASSET");
  const [accSubType, setAccSubType] = useState<LedgerAccountSubType>("BANK");
  const [accBalance, setAccBalance] = useState("0");
  const [accCreditLimit, setAccCreditLimit] = useState("");
  const [accInstitution, setAccInstitution] = useState("");
  const [accLast4, setAccLast4] = useState("");
  const [accUpiId, setAccUpiId] = useState("");

  // Transaction fields
  const [txKind, setTxKind] = useState<"EXPENSE" | "INCOME" | "TRANSFER">("EXPENSE");
  const [txAccountId, setTxAccountId] = useState("");
  const [txCounterpartyId, setTxCounterpartyId] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txMerchant, setTxMerchant] = useState("");
  const [txCategory, setTxCategory] = useState("Food");
  const [txNote, setTxNote] = useState("");
  const [txDate, setTxDate] = useState("");
  const [txSplitMode, setTxSplitMode] = useState(false);
  const [txSplits, setTxSplits] = useState<Array<{ id: string; category: string; amount: string }>>(
    [
      { id: "split-1", category: "Food", amount: "" },
      { id: "split-2", category: "Groceries", amount: "" },
    ],
  );

  // Rule fields
  const [ruleName, setRuleName] = useState("");
  const [rulePriority, setRulePriority] = useState("50");
  const [ruleMatchMerchant, setRuleMatchMerchant] = useState("");
  const [ruleMatchNote, setRuleMatchNote] = useState("");
  const [ruleSetCategory, setRuleSetCategory] = useState("Food");
  const [ruleSetTags, setRuleSetTags] = useState("");

  // IOU fields
  const [iouPerson, setIouPerson] = useState("");
  const [iouDirection, setIouDirection] = useState<IouDirection>("LENT");
  const [iouAmount, setIouAmount] = useState("");
  const [iouDueDate, setIouDueDate] = useState("");
  const [iouNote, setIouNote] = useState("");
  const [iouBlockingAlert, setIouBlockingAlert] = useState(false);

  // Budget fields
  const [budgetCategory, setBudgetCategory] = useState("Food");
  const [budgetPeriod, setBudgetPeriod] = useState<BudgetPeriod>("MONTHLY");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetRollover, setBudgetRollover] = useState(true);
  const [budgetAlertPct, setBudgetAlertPct] = useState("80");

  // Credit Card fields
  const [cardAccountId, setCardAccountId] = useState("__new__");
  const [cardNewName, setCardNewName] = useState("");
  const [cardNewLimit, setCardNewLimit] = useState("");
  const [cardStatementDay, setCardStatementDay] = useState("15");
  const [cardDueDay, setCardDueDay] = useState("5");
  const [cardRewardProgram, setCardRewardProgram] = useState("");

  // Loan fields
  const [loanAccountId, setLoanAccountId] = useState("__new__");
  const [loanNewName, setLoanNewName] = useState("");
  const [loanPrincipal, setLoanPrincipal] = useState("");
  const [loanRatePct, setLoanRatePct] = useState("");
  const [loanTenure, setLoanTenure] = useState("");
  const [loanEmi, setLoanEmi] = useState("");
  const [loanNextDue, setLoanNextDue] = useState("");

  // Subscription fields
  const [subName, setSubName] = useState("");
  const [subMerchant, setSubMerchant] = useState("");
  const [subAmount, setSubAmount] = useState("");
  const [subFrequency, setSubFrequency] = useState<RecurringFrequency>("MONTHLY");
  const [subBillingDay, setSubBillingDay] = useState("1");
  const [subCategory, setSubCategory] = useState("Subscriptions");
  const [subAccountId, setSubAccountId] = useState("");

  useEffect(() => {
    if (!visible || !initial) return;
    setFormError(null);

    const defaultAccountId = accounts[0]?.id ?? "";

    if (initial.kind === "account") {
      const item = initial.item;
      if (item) {
        setAccName(item.payload.name);
        setAccType(item.payload.type);
        setAccSubType(item.payload.sub_type);
        setAccBalance(paiseToRupeeInput(item.payload.balance_paise));
        setAccCreditLimit(paiseToRupeeInput(item.payload.credit_limit_paise));
        setAccInstitution(item.payload.institution ?? "");
        setAccLast4(item.payload.account_number_last4 ?? "");
        setAccUpiId(item.payload.upi_id ?? "");
      } else {
        setAccName("");
        setAccType("ASSET");
        setAccSubType("BANK");
        setAccBalance("0");
        setAccCreditLimit("");
        setAccInstitution("");
        setAccLast4("");
        setAccUpiId("");
      }
    } else if (initial.kind === "transaction") {
      setTxKind(initial.txKind ?? "EXPENSE");
      setTxAccountId(defaultAccountId);
      setTxCounterpartyId(accounts[1]?.id ?? "");
      setTxAmount("");
      setTxMerchant("");
      setTxCategory(initial.txKind === "INCOME" ? "Salary" : "Food");
      setTxNote("");
      setTxDate(formatMsToDateInput(Date.now()));
      setTxSplitMode(false);
      setTxSplits([
        { id: "split-1", category: initial.txKind === "INCOME" ? "Salary" : "Food", amount: "" },
        {
          id: "split-2",
          category: initial.txKind === "INCOME" ? "Freelance" : "Groceries",
          amount: "",
        },
      ]);
    } else if (initial.kind === "budget") {
      const item = initial.item;
      if (item) {
        setBudgetCategory(item.payload.category);
        setBudgetPeriod(item.payload.period);
        setBudgetAmount(paiseToRupeeInput(item.payload.amount_paise));
        setBudgetRollover(item.payload.rollover_enabled);
        setBudgetAlertPct(String(item.payload.alert_threshold_pct));
      } else {
        setBudgetCategory("Food");
        setBudgetPeriod("MONTHLY");
        setBudgetAmount("");
        setBudgetRollover(true);
        setBudgetAlertPct("80");
      }
    } else if (initial.kind === "credit_card") {
      const item = initial.item;
      const ccAccounts = accounts.filter((a) => a.payload.sub_type === "CREDIT_CARD");
      if (item) {
        setCardAccountId(item.payload.account_id);
        setCardStatementDay(String(item.payload.statement_day));
        setCardDueDay(String(item.payload.payment_due_day));
        setCardRewardProgram(item.payload.reward_program ?? "");
      } else {
        setCardAccountId(ccAccounts[0]?.id ?? "__new__");
        setCardNewName("");
        setCardNewLimit("");
        setCardStatementDay("15");
        setCardDueDay("5");
        setCardRewardProgram("");
      }
    } else if (initial.kind === "loan") {
      const item = initial.item;
      const loanAccounts = accounts.filter((a) => a.payload.sub_type === "LOAN");
      if (item) {
        setLoanAccountId(item.payload.account_id);
        setLoanPrincipal(paiseToRupeeInput(item.payload.original_principal_paise));
        setLoanRatePct((item.payload.interest_rate_annual_bps / 100).toFixed(2));
        setLoanTenure(String(item.payload.tenure_months));
        setLoanEmi(paiseToRupeeInput(item.payload.emi_amount_paise));
        setLoanNextDue(formatMsToDateInput(item.payload.next_due_at_ms));
      } else {
        setLoanAccountId(loanAccounts[0]?.id ?? "__new__");
        setLoanNewName("");
        setLoanPrincipal("");
        setLoanRatePct("9.5");
        setLoanTenure("12");
        setLoanEmi("");
        setLoanNextDue(formatMsToDateInput(Date.now() + 30 * 86_400_000));
      }
    } else if (initial.kind === "subscription") {
      const item = initial.item;
      if (item) {
        setSubName(item.payload.name);
        setSubMerchant(item.payload.merchant ?? "");
        setSubAmount(paiseToRupeeInput(item.payload.amount_paise));
        setSubFrequency(item.payload.frequency);
        setSubBillingDay(String(item.payload.billing_day));
        setSubCategory(item.payload.category ?? "Subscriptions");
        setSubAccountId(item.payload.account_id ?? "");
      } else {
        setSubName("");
        setSubMerchant("");
        setSubAmount("");
        setSubFrequency("MONTHLY");
        setSubBillingDay("1");
        setSubCategory("Subscriptions");
        setSubAccountId(defaultAccountId);
      }
    } else if (initial.kind === "rule") {
      const item = initial.item;
      if (item) {
        setRuleName(item.payload.name);
        setRulePriority(String(item.payload.priority));
        setRuleMatchMerchant(item.payload.match_merchant_contains ?? "");
        setRuleMatchNote(item.payload.match_note_contains ?? "");
        setRuleSetCategory(item.payload.set_category ?? "Food");
        setRuleSetTags(item.payload.set_tags.join(", "));
      } else {
        setRuleName("");
        setRulePriority("50");
        setRuleMatchMerchant("");
        setRuleMatchNote("");
        setRuleSetCategory("Food");
        setRuleSetTags("");
      }
    } else if (initial.kind === "iou") {
      const item = initial.item;
      if (item) {
        setIouPerson(item.payload.person_name);
        setIouDirection(item.payload.direction);
        setIouAmount(paiseToRupeeInput(item.payload.total_amount_paise));
        setIouDueDate(formatMsToDateInput(item.payload.due_at_ms));
        setIouNote(item.payload.note ?? "");
        setIouBlockingAlert(item.payload.trigger_blocking_alert);
      } else {
        setIouPerson("");
        setIouDirection("LENT");
        setIouAmount("");
        setIouDueDate("");
        setIouNote("");
        setIouBlockingAlert(false);
      }
    }
  }, [visible, initial, accounts]);

  if (!initial) return null;

  const accountOptions: SelectOption<string>[] = accounts.map((a) => ({
    value: a.id,
    label: a.payload.name,
  }));

  const ccAccountOptions: SelectOption<string>[] = [
    ...accounts
      .filter((a) => a.payload.sub_type === "CREDIT_CARD")
      .map((a) => ({ value: a.id, label: a.payload.name })),
    { value: "__new__", label: "+ Create New Card Account" },
  ];

  const loanAccountOptions: SelectOption<string>[] = [
    ...accounts
      .filter((a) => a.payload.sub_type === "LOAN")
      .map((a) => ({ value: a.id, label: a.payload.name })),
    { value: "__new__", label: "+ Create New Loan Account" },
  ];

  const isEditing = "item" in initial && Boolean(initial.item);

  const titleByKind: Record<FinanceEntityKind, string> = {
    account: isEditing ? "Edit Account" : "New Account",
    transaction: "Record Transaction",
    budget: isEditing ? "Edit Budget" : "New Budget",
    credit_card: isEditing ? "Edit Credit Card" : "New Credit Card",
    loan: isEditing ? "Edit Loan / EMI" : "New Loan / EMI",
    subscription: isEditing ? "Edit Subscription" : "New Subscription",
    rule: isEditing ? "Edit Rule" : "New Rule",
    iou: isEditing ? "Edit IOU" : "New IOU",
  };

  const handleSave = async () => {
    setFormError(null);

    if (initial.kind === "account") {
      if (!accName.trim()) {
        setFormError("Account name is required.");
        return;
      }
      const balancePaise = parseRupeesToPaise(accBalance) ?? 0;
      const limitPaise = accCreditLimit.trim() ? parseRupeesToPaise(accCreditLimit) : null;

      if (initial.item) {
        const res = await updateAccount(initial.item.id, {
          name: accName.trim(),
          balance_paise: balancePaise,
          credit_limit_paise: limitPaise,
          institution: accInstitution.trim() || null,
          account_number_last4: accLast4.trim() || null,
          upi_id: accUpiId.trim() || null,
        });
        if (res) onClose();
      } else {
        const res = await createAccount({
          name: accName.trim(),
          type: accType,
          sub_type: accSubType,
          balance_paise: balancePaise,
          credit_limit_paise: limitPaise,
          institution: accInstitution.trim() || null,
          account_number_last4: accLast4.trim() || null,
          upi_id: accUpiId.trim() || null,
        });
        if (res) onClose();
      }
      return;
    }

    if (initial.kind === "transaction") {
      if (!txAccountId) {
        setFormError("Create an account first before recording a transaction.");
        return;
      }
      const occurredAtMs = parseDateInputToMs(txDate) ?? Date.now();
      if (txKind !== "TRANSFER" && txSplitMode) {
        const parsedSplits = txSplits
          .map((s) => ({
            category: s.category,
            amountPaise: parseRupeesToPaise(s.amount) ?? 0,
          }))
          .filter((s) => s.amountPaise > 0);
        if (parsedSplits.length < 2) {
          setFormError("Enter at least two split lines with positive amounts.");
          return;
        }
        const ok = await recordSplitTransaction({
          kind: txKind,
          accountId: txAccountId,
          merchant: txMerchant.trim() || null,
          note: txNote.trim() || null,
          occurredAtMs,
          splits: parsedSplits,
        });
        if (ok) onClose();
        return;
      }

      const amountPaise = parseRupeesToPaise(txAmount);
      if (!amountPaise || amountPaise <= 0) {
        setFormError("Enter a valid positive amount.");
        return;
      }
      if (txKind === "TRANSFER" && (!txCounterpartyId || txCounterpartyId === txAccountId)) {
        setFormError("Select a different destination account.");
        return;
      }
      const ok = await recordSimpleTransaction({
        kind: txKind,
        accountId: txAccountId,
        counterpartyAccountId: txKind === "TRANSFER" ? txCounterpartyId : null,
        amountPaise,
        merchant: txMerchant.trim() || null,
        category: txKind === "TRANSFER" ? "Transfer" : txCategory,
        note: txNote.trim() || null,
        occurredAtMs,
      });
      if (ok) onClose();
      return;
    }

    if (initial.kind === "budget") {
      const amountPaise = parseRupeesToPaise(budgetAmount);
      if (!amountPaise || amountPaise <= 0) {
        setFormError("Enter a valid positive budget amount.");
        return;
      }
      const alertPct = Math.min(100, Math.max(1, Number.parseInt(budgetAlertPct, 10) || 80));
      if (initial.item) {
        const res = await updateBudget(initial.item.id, {
          amount_paise: amountPaise,
          rollover_enabled: budgetRollover,
          alert_threshold_pct: alertPct,
        });
        if (res) onClose();
      } else {
        const now = new Date();
        const periodStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        const res = await createBudget({
          category: budgetCategory,
          period: budgetPeriod,
          period_start_ms: periodStartMs,
          amount_paise: amountPaise,
          rollover_enabled: budgetRollover,
          alert_threshold_pct: alertPct,
        });
        if (res) onClose();
      }
      return;
    }

    if (initial.kind === "credit_card") {
      const statementDay = Math.min(28, Math.max(1, Number.parseInt(cardStatementDay, 10) || 15));
      const dueDay = Math.min(28, Math.max(1, Number.parseInt(cardDueDay, 10) || 5));

      if (initial.item) {
        const res = await updateCreditCard(initial.item.id, {
          statement_day: statementDay,
          payment_due_day: dueDay,
          reward_program: cardRewardProgram.trim() || null,
        });
        if (res) onClose();
        return;
      }

      let targetAccountId = cardAccountId;
      if (targetAccountId === "__new__") {
        if (!cardNewName.trim()) {
          setFormError("Enter a name for the new credit card account.");
          return;
        }
        const limitPaise = parseRupeesToPaise(cardNewLimit) ?? 100_000_00;
        const acc = await createAccount({
          name: cardNewName.trim(),
          type: "LIABILITY",
          sub_type: "CREDIT_CARD",
          credit_limit_paise: limitPaise,
        });
        if (!acc) return;
        targetAccountId = acc.id;
      }

      const res = await createCreditCard({
        account_id: targetAccountId,
        statement_day: statementDay,
        payment_due_day: dueDay,
        reward_program: cardRewardProgram.trim() || null,
      });
      if (res) onClose();
      return;
    }

    if (initial.kind === "loan") {
      const emiPaise = parseRupeesToPaise(loanEmi);
      const nextDueMs = parseDateInputToMs(loanNextDue) ?? Date.now() + 30 * 86_400_000;
      const rateBps = Math.max(0, Math.round((Number.parseFloat(loanRatePct) || 0) * 100));
      const tenureMonths = Math.max(1, Number.parseInt(loanTenure, 10) || 12);

      if (!emiPaise || emiPaise <= 0) {
        setFormError("Enter a valid positive EMI amount.");
        return;
      }

      if (initial.item) {
        const res = await updateLoan(initial.item.id, {
          emi_amount_paise: emiPaise,
          interest_rate_annual_bps: rateBps,
          tenure_months: tenureMonths,
          next_due_at_ms: nextDueMs,
        });
        if (res) onClose();
        return;
      }

      const principalPaise = parseRupeesToPaise(loanPrincipal);
      if (!principalPaise || principalPaise <= 0) {
        setFormError("Enter a valid positive loan principal.");
        return;
      }

      let targetAccountId = loanAccountId;
      if (targetAccountId === "__new__") {
        if (!loanNewName.trim()) {
          setFormError("Enter a name for the new loan account.");
          return;
        }
        const acc = await createAccount({
          name: loanNewName.trim(),
          type: "LIABILITY",
          sub_type: "LOAN",
          balance_paise: -principalPaise,
          principal_paise: principalPaise,
          emi_amount_paise: emiPaise,
          remaining_tenure_months: tenureMonths,
        });
        if (!acc) return;
        targetAccountId = acc.id;
      }

      const res = await createLoan({
        account_id: targetAccountId,
        original_principal_paise: principalPaise,
        interest_rate_annual_bps: rateBps,
        tenure_months: tenureMonths,
        emi_amount_paise: emiPaise,
        next_due_at_ms: nextDueMs,
      });
      if (res) onClose();
      return;
    }

    if (initial.kind === "subscription") {
      if (!subName.trim()) {
        setFormError("Subscription name is required.");
        return;
      }
      const amountPaise = parseRupeesToPaise(subAmount);
      if (!amountPaise || amountPaise <= 0) {
        setFormError("Enter a valid positive amount.");
        return;
      }
      const billingDay = Math.min(28, Math.max(1, Number.parseInt(subBillingDay, 10) || 1));

      if (initial.item) {
        const res = await updateSubscription(initial.item.id, {
          name: subName.trim(),
          merchant: subMerchant.trim() || null,
          amount_paise: amountPaise,
          frequency: subFrequency,
          billing_day: billingDay,
          category: subCategory,
          account_id: subAccountId || null,
        });
        if (res) onClose();
      } else {
        const res = await createSubscription({
          name: subName.trim(),
          merchant: subMerchant.trim() || null,
          amount_paise: amountPaise,
          frequency: subFrequency,
          billing_day: billingDay,
          start_at_ms: Date.now(),
          category: subCategory,
          account_id: subAccountId || null,
        });
        if (res) onClose();
      }
      return;
    }

    if (initial.kind === "rule") {
      if (!ruleName.trim()) {
        setFormError("Rule name is required.");
        return;
      }
      if (!ruleMatchMerchant.trim() && !ruleMatchNote.trim()) {
        setFormError("Provide a merchant or note match pattern.");
        return;
      }
      const priority = Math.min(100, Math.max(0, Number.parseInt(rulePriority, 10) || 50));
      const tags = ruleSetTags
        .split(",")
        .map((t) => t.trim())
        .filter((t) => t.length > 0);
      if (initial.item) {
        const res = await updateRule(initial.item.id, {
          name: ruleName.trim(),
          priority,
          match_merchant_contains: ruleMatchMerchant.trim() || null,
          match_note_contains: ruleMatchNote.trim() || null,
          set_category: ruleSetCategory || null,
          set_tags: tags,
        });
        if (res) onClose();
      } else {
        const res = await createRule({
          name: ruleName.trim(),
          priority,
          match_merchant_contains: ruleMatchMerchant.trim() || null,
          match_note_contains: ruleMatchNote.trim() || null,
          set_category: ruleSetCategory || null,
          set_tags: tags,
        });
        if (res) onClose();
      }
      return;
    }

    if (initial.kind === "iou") {
      if (!iouPerson.trim()) {
        setFormError("Person name is required.");
        return;
      }
      const totalPaise = parseRupeesToPaise(iouAmount);
      if (!totalPaise || totalPaise <= 0) {
        setFormError("Enter a valid positive amount.");
        return;
      }
      const dueAtMs = iouDueDate.trim() ? parseDateInputToMs(iouDueDate) : null;
      if (initial.item) {
        const res = await updateIou(initial.item.id, {
          person_name: iouPerson.trim(),
          direction: iouDirection,
          total_amount_paise: totalPaise,
          due_at_ms: dueAtMs,
          note: iouNote.trim() || null,
          trigger_blocking_alert: iouBlockingAlert,
        });
        if (res) onClose();
      } else {
        const res = await createIou({
          person_name: iouPerson.trim(),
          direction: iouDirection,
          total_amount_paise: totalPaise,
          due_at_ms: dueAtMs,
          note: iouNote.trim() || null,
          trigger_blocking_alert: iouBlockingAlert,
        });
        if (res) onClose();
      }
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.safe}>
        <NavHeader
          title={titleByKind[initial.kind]}
          right={<Button label="Cancel" variant="ghost" size="sm" onPress={onClose} />}
        />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {initial.kind === "account" ? (
            <>
              <Input
                label="Account Name"
                value={accName}
                onChangeText={setAccName}
                placeholder="HDFC Savings"
              />
              {!isEditing ? (
                <>
                  <Select
                    label="Account Type"
                    value={accType}
                    options={ACCOUNT_TYPE_OPTIONS}
                    onChange={(v) => {
                      setAccType(v);
                      setAccSubType(v === "LIABILITY" ? "CREDIT_CARD" : "BANK");
                    }}
                  />
                  <Select
                    label="Sub-type"
                    value={accSubType}
                    options={ACCOUNT_SUBTYPE_OPTIONS}
                    onChange={setAccSubType}
                  />
                </>
              ) : null}
              <Input
                label="Current Balance (₹)"
                value={accBalance}
                onChangeText={setAccBalance}
                keyboardType="numeric"
                mono
                placeholder="0"
              />
              {accSubType === "CREDIT_CARD" ? (
                <Input
                  label="Credit Limit (₹)"
                  value={accCreditLimit}
                  onChangeText={setAccCreditLimit}
                  keyboardType="numeric"
                  mono
                  placeholder="200000"
                />
              ) : null}
              <Input
                label="Institution (optional)"
                value={accInstitution}
                onChangeText={setAccInstitution}
                placeholder="HDFC Bank"
              />
              <Input
                label="Last 4 Digits (optional)"
                value={accLast4}
                onChangeText={setAccLast4}
                keyboardType="numeric"
                mono
                placeholder="4321"
              />
              {accSubType === "UPI" || accSubType === "BANK" ? (
                <Input
                  label="UPI ID (optional)"
                  value={accUpiId}
                  onChangeText={setAccUpiId}
                  mono
                  placeholder="name@okhdfc"
                />
              ) : null}
            </>
          ) : null}

          {initial.kind === "transaction" ? (
            <>
              <SegmentedControl
                value={txKind}
                onChange={(v) => {
                  setTxKind(v);
                  if (v === "INCOME") setTxCategory("Salary");
                  else if (v === "EXPENSE") setTxCategory("Food");
                }}
                options={TX_KIND_OPTIONS}
              />
              {accounts.length === 0 ? (
                <Text variant="muted">
                  No accounts found. Create an account first before recording a transaction.
                </Text>
              ) : (
                <Select
                  label={txKind === "TRANSFER" ? "From Account" : "Account"}
                  value={txAccountId}
                  options={accountOptions}
                  onChange={setTxAccountId}
                />
              )}
              {txKind === "TRANSFER" && accounts.length > 0 ? (
                <Select
                  label="To Account"
                  value={txCounterpartyId}
                  options={accountOptions}
                  onChange={setTxCounterpartyId}
                />
              ) : null}
              {txKind !== "TRANSFER" ? (
                <SwitchRow
                  label="Split Across Categories"
                  description="Allocate this transaction across multiple categories"
                  value={txSplitMode}
                  onValueChange={setTxSplitMode}
                />
              ) : null}
              {txKind !== "TRANSFER" && txSplitMode ? (
                <Card>
                  {txSplits.map((split, idx) => (
                    <View key={split.id} style={styles.splitRow}>
                      <View style={styles.splitCat}>
                        <Select
                          label={`Category ${idx + 1}`}
                          value={split.category}
                          options={txKind === "INCOME" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES}
                          onChange={(val) => {
                            setTxSplits((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, category: val } : s)),
                            );
                          }}
                        />
                      </View>
                      <View style={styles.splitAmt}>
                        <Input
                          label="Amount (₹)"
                          value={split.amount}
                          onChangeText={(val) => {
                            setTxSplits((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, amount: val } : s)),
                            );
                          }}
                          keyboardType="numeric"
                          mono
                          placeholder="250"
                        />
                      </View>
                    </View>
                  ))}
                  <Button
                    label="+ Add Split Line"
                    variant="outline"
                    size="sm"
                    onPress={() =>
                      setTxSplits((prev) => [
                        ...prev,
                        {
                          id: `split-${prev.length + 1}`,
                          category: txKind === "INCOME" ? "Other" : "Other",
                          amount: "",
                        },
                      ])
                    }
                  />
                </Card>
              ) : (
                <Input
                  label="Amount (₹)"
                  value={txAmount}
                  onChangeText={setTxAmount}
                  keyboardType="numeric"
                  mono
                  placeholder="500"
                />
              )}
              {txKind !== "TRANSFER" ? (
                <>
                  <Input
                    label="Merchant / Payee"
                    value={txMerchant}
                    onChangeText={setTxMerchant}
                    placeholder="Swiggy"
                  />
                  {!txSplitMode ? (
                    <Select
                      label="Category"
                      value={txCategory}
                      options={txKind === "INCOME" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES}
                      onChange={setTxCategory}
                    />
                  ) : null}
                </>
              ) : null}
              <Input
                label="Date (YYYY-MM-DD)"
                value={txDate}
                onChangeText={setTxDate}
                mono
                placeholder="2026-12-06"
              />
              <Input
                label="Note (optional)"
                value={txNote}
                onChangeText={setTxNote}
                multiline
                placeholder="Details..."
              />
            </>
          ) : null}

          {initial.kind === "budget" ? (
            <>
              {!isEditing ? (
                <>
                  <Select
                    label="Category"
                    value={budgetCategory}
                    options={EXPENSE_CATEGORIES}
                    onChange={setBudgetCategory}
                  />
                  <Select
                    label="Period"
                    value={budgetPeriod}
                    options={BUDGET_PERIOD_OPTIONS}
                    onChange={setBudgetPeriod}
                  />
                </>
              ) : null}
              <Input
                label="Budget Limit (₹)"
                value={budgetAmount}
                onChangeText={setBudgetAmount}
                keyboardType="numeric"
                mono
                placeholder="10000"
              />
              <Input
                label="Alert Threshold (%)"
                value={budgetAlertPct}
                onChangeText={setBudgetAlertPct}
                keyboardType="numeric"
                mono
                placeholder="80"
              />
              <SwitchRow
                label="Rollover Unused Amount"
                description="Carry remaining budget into the next cycle"
                value={budgetRollover}
                onValueChange={setBudgetRollover}
              />
            </>
          ) : null}

          {initial.kind === "credit_card" ? (
            <>
              {!isEditing ? (
                <>
                  <Select
                    label="Card Account"
                    value={cardAccountId}
                    options={ccAccountOptions}
                    onChange={setCardAccountId}
                  />
                  {cardAccountId === "__new__" ? (
                    <>
                      <Input
                        label="New Card Name"
                        value={cardNewName}
                        onChangeText={setCardNewName}
                        placeholder="HDFC Millennia"
                      />
                      <Input
                        label="Credit Limit (₹)"
                        value={cardNewLimit}
                        onChangeText={setCardNewLimit}
                        keyboardType="numeric"
                        mono
                        placeholder="200000"
                      />
                    </>
                  ) : null}
                </>
              ) : null}
              <Input
                label="Statement Day (1–28)"
                value={cardStatementDay}
                onChangeText={setCardStatementDay}
                keyboardType="numeric"
                mono
                placeholder="15"
              />
              <Input
                label="Payment Due Day (1–28)"
                value={cardDueDay}
                onChangeText={setCardDueDay}
                keyboardType="numeric"
                mono
                placeholder="5"
              />
              <Input
                label="Reward Program (optional)"
                value={cardRewardProgram}
                onChangeText={setCardRewardProgram}
                placeholder="Cashback / Points"
              />
            </>
          ) : null}

          {initial.kind === "loan" ? (
            <>
              {!isEditing ? (
                <>
                  <Select
                    label="Loan Account"
                    value={loanAccountId}
                    options={loanAccountOptions}
                    onChange={setLoanAccountId}
                  />
                  {loanAccountId === "__new__" ? (
                    <Input
                      label="New Loan Name"
                      value={loanNewName}
                      onChangeText={setLoanNewName}
                      placeholder="Home Loan"
                    />
                  ) : null}
                  <Input
                    label="Original Principal (₹)"
                    value={loanPrincipal}
                    onChangeText={setLoanPrincipal}
                    keyboardType="numeric"
                    mono
                    placeholder="500000"
                  />
                </>
              ) : null}
              <Input
                label="Annual Interest Rate (%)"
                value={loanRatePct}
                onChangeText={setLoanRatePct}
                keyboardType="numeric"
                mono
                placeholder="9.5"
              />
              <Input
                label="Tenure (months)"
                value={loanTenure}
                onChangeText={setLoanTenure}
                keyboardType="numeric"
                mono
                placeholder="24"
              />
              <Input
                label="EMI Amount (₹)"
                value={loanEmi}
                onChangeText={setLoanEmi}
                keyboardType="numeric"
                mono
                placeholder="23000"
              />
              <Input
                label="Next Due Date (YYYY-MM-DD)"
                value={loanNextDue}
                onChangeText={setLoanNextDue}
                mono
                placeholder="2027-01-05"
              />
            </>
          ) : null}

          {initial.kind === "subscription" ? (
            <>
              <Input
                label="Subscription Name"
                value={subName}
                onChangeText={setSubName}
                placeholder="iCloud+"
              />
              <Input
                label="Merchant (optional)"
                value={subMerchant}
                onChangeText={setSubMerchant}
                placeholder="Apple"
              />
              <Input
                label="Amount (₹)"
                value={subAmount}
                onChangeText={setSubAmount}
                keyboardType="numeric"
                mono
                placeholder="75"
              />
              <Select
                label="Billing Frequency"
                value={subFrequency}
                options={FREQUENCY_OPTIONS}
                onChange={setSubFrequency}
              />
              <Input
                label="Billing Day (1–28)"
                value={subBillingDay}
                onChangeText={setSubBillingDay}
                keyboardType="numeric"
                mono
                placeholder="10"
              />
              <Select
                label="Category"
                value={subCategory}
                options={EXPENSE_CATEGORIES}
                onChange={setSubCategory}
              />
              {accounts.length > 0 ? (
                <Select
                  label="Payment Account"
                  value={subAccountId}
                  options={[{ value: "", label: "None" }, ...accountOptions]}
                  onChange={setSubAccountId}
                />
              ) : null}
            </>
          ) : null}

          {initial.kind === "rule" ? (
            <>
              <Input
                label="Rule Name"
                value={ruleName}
                onChangeText={setRuleName}
                placeholder="Swiggy → Food"
              />
              <Input
                label="Match Merchant Contains"
                value={ruleMatchMerchant}
                onChangeText={setRuleMatchMerchant}
                placeholder="swiggy"
              />
              <Input
                label="Match Note Contains (optional)"
                value={ruleMatchNote}
                onChangeText={setRuleMatchNote}
                placeholder="delivery"
              />
              <Select
                label="Set Category"
                value={ruleSetCategory}
                options={EXPENSE_CATEGORIES}
                onChange={setRuleSetCategory}
              />
              <Input
                label="Tags (comma-separated, optional)"
                value={ruleSetTags}
                onChangeText={setRuleSetTags}
                placeholder="food, delivery"
              />
              <Input
                label="Priority (0–100)"
                value={rulePriority}
                onChangeText={setRulePriority}
                keyboardType="numeric"
                mono
                placeholder="50"
              />
            </>
          ) : null}

          {initial.kind === "iou" ? (
            <>
              <Input
                label="Person Name"
                value={iouPerson}
                onChangeText={setIouPerson}
                placeholder="Rahul"
              />
              <Select
                label="Direction"
                value={iouDirection}
                options={IOU_DIRECTION_OPTIONS}
                onChange={setIouDirection}
              />
              <Input
                label="Total Amount (₹)"
                value={iouAmount}
                onChangeText={setIouAmount}
                keyboardType="numeric"
                mono
                placeholder="1500"
              />
              <Input
                label="Due Date (YYYY-MM-DD, optional)"
                value={iouDueDate}
                onChangeText={setIouDueDate}
                mono
                placeholder="2026-12-20"
              />
              <Input
                label="Note (optional)"
                value={iouNote}
                onChangeText={setIouNote}
                multiline
                placeholder="Dinner split..."
              />
              <SwitchRow
                label="Blocking Alert When Overdue"
                description="Trigger a hard blocking alert if unsettled past due date"
                value={iouBlockingAlert}
                onValueChange={setIouBlockingAlert}
              />
            </>
          ) : null}

          {formError ? (
            <View style={styles.errorBanner}>
              <RNText style={styles.errorText}>{formError}</RNText>
            </View>
          ) : null}

          <Button
            label={saving ? "Saving..." : "Save"}
            loading={saving}
            disabled={saving}
            onPress={() => void handleSave()}
          />
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BW.bg },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 10,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
  splitRow: { flexDirection: "row", gap: 8, alignItems: "flex-end" },
  splitCat: { flex: 1.4 },
  splitAmt: { flex: 1 },
});

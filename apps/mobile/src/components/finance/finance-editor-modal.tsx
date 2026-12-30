import { zodResolver } from "@hookform/resolvers/zod";
import type {
  BudgetPeriod,
  IouDirection,
  LedgerAccountSubType,
  LedgerAccountType,
  RecurringFrequency,
} from "@spine/types";
import { Controller, useForm } from "react-hook-form";
import { Text as RNText, StyleSheet, View } from "react-native";
import {
  type FinanceAccountFormValues,
  type FinanceBudgetFormValues,
  type FinanceCreditCardFormValues,
  type FinanceIouFormValues,
  type FinanceLoanFormValues,
  type FinanceRuleFormValues,
  type FinanceSubscriptionFormValues,
  type FinanceTransactionFormValues,
  financeAccountFormSchema,
  financeBudgetFormSchema,
  financeCreditCardFormSchema,
  financeIouFormSchema,
  financeLoanFormSchema,
  financeRuleFormSchema,
  financeSubscriptionFormSchema,
  financeTransactionFormSchema,
} from "../../schemas/finance-schemas";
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
import { useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { BottomSheet } from "../hud";
import { SegmentedControl, SwitchRow } from "../primitives";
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
  formatPaise,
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

function AccountSubForm({
  visible,
  title,
  item,
  saving,
  onClose,
}: {
  visible: boolean;
  title: string;
  item?: FinanceAccount;
  saving: boolean;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const createAccount = useFinanceStore((s) => s.createAccount);
  const updateAccount = useFinanceStore((s) => s.updateAccount);

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FinanceAccountFormValues>({
    resolver: zodResolver(financeAccountFormSchema),
    defaultValues: {
      accName: item?.payload.name ?? "",
      accType: item?.payload.type ?? "ASSET",
      accSubType: item?.payload.sub_type ?? "BANK",
      accBalance: item ? paiseToRupeeInput(item.payload.balance_paise) : "0",
      accCreditLimit:
        item?.payload.credit_limit_paise != null
          ? paiseToRupeeInput(item.payload.credit_limit_paise)
          : "",
      accInstitution: item?.payload.institution ?? "",
      accLast4: item?.payload.account_number_last4 ?? "",
      accUpiId: item?.payload.upi_id ?? "",
    },
    mode: "onTouched",
  });

  const accSubType = watch("accSubType");

  async function onSubmit(v: FinanceAccountFormValues) {
    const balancePaise = parseRupeesToPaise(v.accBalance) ?? 0;
    const limitPaise = v.accCreditLimit.trim() ? parseRupeesToPaise(v.accCreditLimit) : null;
    if (item) {
      const res = await updateAccount(item.id, {
        name: v.accName.trim(),
        balance_paise: balancePaise,
        credit_limit_paise: limitPaise,
        institution: v.accInstitution.trim() || null,
        account_number_last4: v.accLast4.trim() || null,
        upi_id: v.accUpiId.trim() || null,
      });
      if (res) onClose();
    } else {
      const res = await createAccount({
        name: v.accName.trim(),
        type: v.accType as LedgerAccountType,
        sub_type: v.accSubType as LedgerAccountSubType,
        balance_paise: balancePaise,
        credit_limit_paise: limitPaise,
        institution: v.accInstitution.trim() || null,
        account_number_last4: v.accLast4.trim() || null,
        upi_id: v.accUpiId.trim() || null,
      });
      if (res) onClose();
    }
  }

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall
      footer={
        <Button
          label={saving ? "Saving..." : item ? "Save Changes" : "Create Account"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      }
    >
      <Controller
        control={control}
        name="accName"
        render={({ field }) => (
          <Input
            label="Account Name"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="HDFC Savings / Cash Wallet"
            error={errors.accName?.message}
          />
        )}
      />
      {!item ? (
        <>
          <Controller
            control={control}
            name="accType"
            render={({ field }) => (
              <Select
                label="Account Type"
                value={field.value}
                options={ACCOUNT_TYPE_OPTIONS}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="accSubType"
            render={({ field }) => (
              <Select
                label="Category"
                value={field.value as LedgerAccountSubType}
                options={ACCOUNT_SUBTYPE_OPTIONS}
                onChange={field.onChange}
              />
            )}
          />
        </>
      ) : null}
      <Controller
        control={control}
        name="accBalance"
        render={({ field }) => (
          <Input
            label="Current Balance (₹)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            keyboardType="numeric"
            mono
            error={errors.accBalance?.message}
          />
        )}
      />
      {accSubType === "CREDIT_CARD" ? (
        <Controller
          control={control}
          name="accCreditLimit"
          render={({ field }) => (
            <Input
              label="Credit Limit (₹)"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              keyboardType="numeric"
              mono
              error={errors.accCreditLimit?.message}
            />
          )}
        />
      ) : null}
      <Controller
        control={control}
        name="accInstitution"
        render={({ field }) => (
          <Input
            label="Bank / Institution"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="HDFC / SBI / ICICI"
          />
        )}
      />
      <View style={styles.row}>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="accLast4"
            render={({ field }) => (
              <Input
                label="Last 4 Digits"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                keyboardType="number-pad"
                mono
                maxLength={4}
                error={errors.accLast4?.message}
              />
            )}
          />
        </View>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="accUpiId"
            render={({ field }) => (
              <Input
                label="UPI ID"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                placeholder="name@okhdfc"
              />
            )}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

function TransactionSubForm({
  visible,
  title,
  txKindInit,
  accounts,
  saving,
  onClose,
}: {
  visible: boolean;
  title: string;
  txKindInit?: "EXPENSE" | "INCOME" | "TRANSFER";
  accounts: FinanceAccount[];
  saving: boolean;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const recordSimpleTransaction = useFinanceStore((s) => s.recordSimpleTransaction);
  const recordSplitTransaction = useFinanceStore((s) => s.recordSplitTransaction);

  const primaryAccountId =
    accounts.find((a) => a.payload.type === "ASSET")?.id ?? accounts[0]?.id ?? "";
  const secondaryAccountId =
    accounts.find((a) => a.id !== primaryAccountId)?.id ?? primaryAccountId;

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FinanceTransactionFormValues>({
    resolver: zodResolver(financeTransactionFormSchema),
    defaultValues: {
      txKind: txKindInit ?? "EXPENSE",
      txAccountId: primaryAccountId,
      txCounterpartyId: secondaryAccountId,
      txAmount: "",
      txMerchant: "",
      txCategory: txKindInit === "INCOME" ? "Salary" : "Food",
      txNote: "",
      txDate: formatMsToDateInput(Date.now()),
      txSplitMode: false,
      txSplits: [
        { category: "Food", amount: "" },
        { category: "Groceries", amount: "" },
      ],
    },
    mode: "onTouched",
  });

  const txKind = watch("txKind");
  const txSplitMode = watch("txSplitMode");
  const txSplits = watch("txSplits");

  const accountOptions: SelectOption<string>[] = accounts.map((a) => ({
    value: a.id,
    label: `${a.payload.name} (${a.payload.sub_type})`,
  }));
  const categoryOptions: SelectOption<string>[] =
    txKind === "INCOME" ? [...INCOME_CATEGORIES] : [...EXPENSE_CATEGORIES];

  async function onSubmit(v: FinanceTransactionFormValues) {
    const occurredAtMs = parseDateInputToMs(v.txDate) ?? Date.now();
    if (v.txKind !== "TRANSFER" && v.txSplitMode) {
      const parsedSplits = v.txSplits
        .map((s) => ({
          category: s.category,
          amountPaise: parseRupeesToPaise(s.amount) ?? 0,
        }))
        .filter((s) => s.amountPaise > 0);
      const ok = await recordSplitTransaction({
        kind: v.txKind,
        accountId: v.txAccountId,
        merchant: v.txMerchant.trim() || null,
        note: v.txNote.trim() || null,
        occurredAtMs,
        splits: parsedSplits,
      });
      if (ok) onClose();
      return;
    }

    const amountPaise = parseRupeesToPaise(v.txAmount);
    if (!amountPaise || amountPaise <= 0) return;
    const ok = await recordSimpleTransaction({
      kind: v.txKind,
      accountId: v.txAccountId,
      counterpartyAccountId: v.txKind === "TRANSFER" ? v.txCounterpartyId : null,
      amountPaise,
      merchant: v.txMerchant.trim() || null,
      category: v.txKind === "TRANSFER" ? "Transfer" : v.txCategory,
      note: v.txNote.trim() || null,
      occurredAtMs,
    });
    if (ok) onClose();
  }

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall
      footer={
        <Button
          label={saving ? "Saving..." : "Record Transaction"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      }
    >
      <Controller
        control={control}
        name="txKind"
        render={({ field }) => (
          <SegmentedControl
            value={field.value}
            onChange={(next) => {
              field.onChange(next);
              if (next === "INCOME") setValue("txCategory", "Salary");
              else if (next === "EXPENSE") setValue("txCategory", "Food");
            }}
            options={TX_KIND_OPTIONS}
          />
        )}
      />
      <Controller
        control={control}
        name="txAccountId"
        render={({ field }) => (
          <Select
            label={txKind === "TRANSFER" ? "From Account" : "Account"}
            value={field.value}
            options={accountOptions}
            onChange={field.onChange}
            error={errors.txAccountId?.message}
          />
        )}
      />
      {txKind === "TRANSFER" ? (
        <Controller
          control={control}
          name="txCounterpartyId"
          render={({ field }) => (
            <Select
              label="To Account"
              value={field.value}
              options={accountOptions}
              onChange={field.onChange}
              error={errors.txCounterpartyId?.message}
            />
          )}
        />
      ) : null}
      {!txSplitMode || txKind === "TRANSFER" ? (
        <Controller
          control={control}
          name="txAmount"
          render={({ field }) => (
            <Input
              label="Amount (₹)"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              keyboardType="numeric"
              mono
              placeholder="450"
              error={errors.txAmount?.message}
            />
          )}
        />
      ) : null}
      {txKind !== "TRANSFER" ? (
        <>
          <Controller
            control={control}
            name="txMerchant"
            render={({ field }) => (
              <Input
                label="Merchant / Payee"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                placeholder="Swiggy, Amazon, Employer..."
              />
            )}
          />
          <Controller
            control={control}
            name="txSplitMode"
            render={({ field }) => (
              <SwitchRow
                bordered
                label="Multi-Category Split"
                description="Divide one transaction across multiple categories"
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          />
          {!txSplitMode ? (
            <Controller
              control={control}
              name="txCategory"
              render={({ field }) => (
                <Select
                  label="Category"
                  value={field.value}
                  options={categoryOptions}
                  onChange={field.onChange}
                />
              )}
            />
          ) : (
            <Card>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <Text variant="subtitle">Split Lines</Text>
                <Text variant="mono">
                  Total:{" "}
                  {formatPaise(
                    txSplits.reduce((sum, s) => sum + (parseRupeesToPaise(s.amount) ?? 0), 0),
                  )}
                </Text>
              </View>
              {txSplits.map((sp, idx) => {
                const splitKey = `${sp.category}-${txSplits.slice(0, idx).filter((x) => x.category === sp.category).length}`;
                return (
                  <View key={splitKey} style={[styles.row, { alignItems: "flex-end" }]}>
                    <View style={styles.flex}>
                      <Select
                        label={`Category ${idx + 1}`}
                        value={sp.category}
                        options={categoryOptions}
                        onChange={(cat) => {
                          const next = [...txSplits];
                          next[idx] = { ...sp, category: cat };
                          setValue("txSplits", next, { shouldValidate: true });
                        }}
                      />
                    </View>
                    <View style={styles.flex}>
                      <Input
                        label="Amount (₹)"
                        value={sp.amount}
                        onChangeText={(amt) => {
                          const next = [...txSplits];
                          next[idx] = { ...sp, amount: amt };
                          setValue("txSplits", next, { shouldValidate: true });
                        }}
                        keyboardType="numeric"
                        mono
                        placeholder="200"
                      />
                    </View>
                    {txSplits.length > 2 ? (
                      <View style={{ paddingBottom: 4 }}>
                        <Button
                          label="×"
                          size="sm"
                          variant="ghost"
                          onPress={() => {
                            const next = txSplits.filter((_, i) => i !== idx);
                            setValue("txSplits", next, { shouldValidate: true });
                          }}
                        />
                      </View>
                    ) : null}
                  </View>
                );
              })}
              {errors.txSplits?.message ? (
                <RNText style={styles.errorText}>{String(errors.txSplits.message)}</RNText>
              ) : null}
              <Button
                label="+ Add Split Line"
                variant="outline"
                size="sm"
                onPress={() =>
                  setValue(
                    "txSplits",
                    [
                      ...txSplits,
                      { category: categoryOptions[0]?.value ?? "Shopping", amount: "" },
                    ],
                    {
                      shouldValidate: true,
                    },
                  )
                }
              />
            </Card>
          )}
        </>
      ) : null}
      <Controller
        control={control}
        name="txDate"
        render={({ field }) => (
          <Input
            label="Date (YYYY-MM-DD)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            mono
            error={errors.txDate?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="txNote"
        render={({ field }) => (
          <Input
            label="Note"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="Optional description"
          />
        )}
      />
    </BottomSheet>
  );
}

function BudgetSubForm({
  visible,
  title,
  item,
  saving,
  onClose,
}: {
  visible: boolean;
  title: string;
  item?: FinanceBudget;
  saving: boolean;
  onClose: () => void;
}) {
  const createBudget = useFinanceStore((s) => s.createBudget);
  const updateBudget = useFinanceStore((s) => s.updateBudget);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FinanceBudgetFormValues>({
    resolver: zodResolver(financeBudgetFormSchema),
    defaultValues: {
      budgetCategory: item?.payload.category ?? "Food",
      budgetPeriod: item?.payload.period ?? "MONTHLY",
      budgetAmount: item ? paiseToRupeeInput(item.payload.amount_paise) : "",
      budgetAlertPct: item ? String(item.payload.alert_threshold_pct) : "80",
      budgetRollover: item?.payload.rollover_enabled ?? false,
    },
    mode: "onTouched",
  });

  const expenseCategoryOptions: SelectOption<string>[] = [...EXPENSE_CATEGORIES];

  async function onSubmit(v: FinanceBudgetFormValues) {
    const amountPaise = parseRupeesToPaise(v.budgetAmount);
    if (!amountPaise || amountPaise <= 0) return;
    const alertPct = Math.min(100, Math.max(1, Number.parseInt(v.budgetAlertPct, 10) || 80));
    if (item) {
      const res = await updateBudget(item.id, {
        amount_paise: amountPaise,
        rollover_enabled: v.budgetRollover,
        alert_threshold_pct: alertPct,
      });
      if (res) onClose();
    } else {
      const now = new Date();
      const periodStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const res = await createBudget({
        category: v.budgetCategory,
        period: v.budgetPeriod as BudgetPeriod,
        period_start_ms: periodStartMs,
        amount_paise: amountPaise,
        rollover_enabled: v.budgetRollover,
        alert_threshold_pct: alertPct,
      });
      if (res) onClose();
    }
  }

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall
      footer={
        <Button
          label={saving ? "Saving..." : item ? "Save Changes" : "Create Budget"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      }
    >
      {!item ? (
        <>
          <Controller
            control={control}
            name="budgetCategory"
            render={({ field }) => (
              <Select
                label="Category"
                value={field.value}
                options={expenseCategoryOptions}
                onChange={field.onChange}
                error={errors.budgetCategory?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="budgetPeriod"
            render={({ field }) => (
              <Select
                label="Period"
                value={field.value as BudgetPeriod}
                options={BUDGET_PERIOD_OPTIONS}
                onChange={field.onChange}
              />
            )}
          />
        </>
      ) : null}
      <Controller
        control={control}
        name="budgetAmount"
        render={({ field }) => (
          <Input
            label="Budget Limit (₹)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            keyboardType="numeric"
            mono
            placeholder="8000"
            error={errors.budgetAmount?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="budgetAlertPct"
        render={({ field }) => (
          <Input
            label="Alert Threshold (%)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            keyboardType="number-pad"
            mono
            error={errors.budgetAlertPct?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="budgetRollover"
        render={({ field }) => (
          <SwitchRow
            bordered
            label="Rollover Unspent Balance"
            description="Carry remaining budget forward to next month"
            value={field.value}
            onValueChange={field.onChange}
          />
        )}
      />
    </BottomSheet>
  );
}

function CreditCardSubForm({
  visible,
  title,
  item,
  accounts,
  saving,
  onClose,
}: {
  visible: boolean;
  title: string;
  item?: FinanceCreditCard;
  accounts: FinanceAccount[];
  saving: boolean;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const createAccount = useFinanceStore((s) => s.createAccount);
  const createCreditCard = useFinanceStore((s) => s.createCreditCard);
  const updateCreditCard = useFinanceStore((s) => s.updateCreditCard);

  const cardAccountOptions: SelectOption<string>[] = [
    { value: "__new__", label: "+ Create New Credit Card Account" },
    ...accounts
      .filter((a) => a.payload.sub_type === "CREDIT_CARD")
      .map((a) => ({ value: a.id, label: a.payload.name })),
  ];

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FinanceCreditCardFormValues>({
    resolver: zodResolver(financeCreditCardFormSchema),
    defaultValues: {
      cardAccountId: item?.payload.account_id ?? "__new__",
      cardNewName: "",
      cardNewLimit: "100000",
      cardStatementDay: item ? String(item.payload.statement_day) : "15",
      cardDueDay: item ? String(item.payload.payment_due_day) : "5",
      cardRewardProgram: item?.payload.reward_program ?? "",
    },
    mode: "onTouched",
  });

  const cardAccountId = watch("cardAccountId");

  async function onSubmit(v: FinanceCreditCardFormValues) {
    const statementDay = Math.min(28, Math.max(1, Number.parseInt(v.cardStatementDay, 10) || 15));
    const dueDay = Math.min(28, Math.max(1, Number.parseInt(v.cardDueDay, 10) || 5));

    if (item) {
      const res = await updateCreditCard(item.id, {
        statement_day: statementDay,
        payment_due_day: dueDay,
        reward_program: v.cardRewardProgram.trim() || null,
      });
      if (res) onClose();
      return;
    }

    let targetAccountId = v.cardAccountId;
    if (targetAccountId === "__new__") {
      const limitPaise = parseRupeesToPaise(v.cardNewLimit) ?? 100_000_00;
      const acc = await createAccount({
        name: v.cardNewName.trim(),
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
      reward_program: v.cardRewardProgram.trim() || null,
    });
    if (res) onClose();
  }

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall
      footer={
        <Button
          label={saving ? "Saving..." : item ? "Save Changes" : "Add Credit Card"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      }
    >
      {!item ? (
        <>
          <Controller
            control={control}
            name="cardAccountId"
            render={({ field }) => (
              <Select
                label="Card Account"
                value={field.value}
                options={cardAccountOptions}
                onChange={field.onChange}
              />
            )}
          />
          {cardAccountId === "__new__" ? (
            <>
              <Controller
                control={control}
                name="cardNewName"
                render={({ field }) => (
                  <Input
                    label="Card Name"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="HDFC Millennia"
                    error={errors.cardNewName?.message}
                  />
                )}
              />
              <Controller
                control={control}
                name="cardNewLimit"
                render={({ field }) => (
                  <Input
                    label="Credit Limit (₹)"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    keyboardType="numeric"
                    mono
                    error={errors.cardNewLimit?.message}
                  />
                )}
              />
            </>
          ) : null}
        </>
      ) : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="cardStatementDay"
            render={({ field }) => (
              <Input
                label="Statement Day (1-28)"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                keyboardType="number-pad"
                mono
                error={errors.cardStatementDay?.message}
              />
            )}
          />
        </View>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="cardDueDay"
            render={({ field }) => (
              <Input
                label="Due Day (1-28)"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                keyboardType="number-pad"
                mono
                error={errors.cardDueDay?.message}
              />
            )}
          />
        </View>
      </View>
      <Controller
        control={control}
        name="cardRewardProgram"
        render={({ field }) => (
          <Input
            label="Rewards Program"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="5% Cashback"
          />
        )}
      />
    </BottomSheet>
  );
}

function LoanSubForm({
  visible,
  title,
  item,
  accounts,
  saving,
  onClose,
}: {
  visible: boolean;
  title: string;
  item?: FinanceLoan;
  accounts: FinanceAccount[];
  saving: boolean;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const createAccount = useFinanceStore((s) => s.createAccount);
  const createLoan = useFinanceStore((s) => s.createLoan);
  const updateLoan = useFinanceStore((s) => s.updateLoan);

  const loanAccountOptions: SelectOption<string>[] = [
    { value: "__new__", label: "+ Create New Loan Account" },
    ...accounts
      .filter((a) => a.payload.sub_type === "LOAN")
      .map((a) => ({ value: a.id, label: a.payload.name })),
  ];

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FinanceLoanFormValues>({
    resolver: zodResolver(financeLoanFormSchema),
    defaultValues: {
      loanAccountId: item?.payload.account_id ?? "__new__",
      loanNewName: "",
      loanPrincipal: item ? paiseToRupeeInput(item.payload.original_principal_paise) : "",
      loanRatePct: item ? (item.payload.interest_rate_annual_bps / 100).toFixed(2) : "9.5",
      loanTenure: item ? String(item.payload.tenure_months) : "24",
      loanEmi: item ? paiseToRupeeInput(item.payload.emi_amount_paise) : "",
      loanNextDue: item
        ? formatMsToDateInput(item.payload.next_due_at_ms)
        : formatMsToDateInput(Date.now() + 30 * 86_400_000),
    },
    mode: "onTouched",
  });

  const loanAccountId = watch("loanAccountId");

  async function onSubmit(v: FinanceLoanFormValues) {
    const emiPaise = parseRupeesToPaise(v.loanEmi);
    if (!emiPaise || emiPaise <= 0) return;
    const nextDueMs = parseDateInputToMs(v.loanNextDue) ?? Date.now() + 30 * 86_400_000;
    const rateBps = Math.max(0, Math.round((Number.parseFloat(v.loanRatePct) || 0) * 100));
    const tenureMonths = Math.max(1, Number.parseInt(v.loanTenure, 10) || 12);

    if (item) {
      const res = await updateLoan(item.id, {
        emi_amount_paise: emiPaise,
        interest_rate_annual_bps: rateBps,
        tenure_months: tenureMonths,
        next_due_at_ms: nextDueMs,
      });
      if (res) onClose();
      return;
    }

    const principalPaise = parseRupeesToPaise(v.loanPrincipal);
    if (!principalPaise || principalPaise <= 0) return;

    let targetAccountId = v.loanAccountId;
    if (targetAccountId === "__new__") {
      const acc = await createAccount({
        name: v.loanNewName.trim(),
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
  }

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall
      footer={
        <Button
          label={saving ? "Saving..." : item ? "Save Changes" : "Add Loan / EMI"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      }
    >
      {!item ? (
        <>
          <Controller
            control={control}
            name="loanAccountId"
            render={({ field }) => (
              <Select
                label="Loan Account"
                value={field.value}
                options={loanAccountOptions}
                onChange={field.onChange}
              />
            )}
          />
          {loanAccountId === "__new__" ? (
            <Controller
              control={control}
              name="loanNewName"
              render={({ field }) => (
                <Input
                  label="Loan Name"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  placeholder="Home Loan / Car EMI"
                  error={errors.loanNewName?.message}
                />
              )}
            />
          ) : null}
          <Controller
            control={control}
            name="loanPrincipal"
            render={({ field }) => (
              <Input
                label="Original Principal (₹)"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                keyboardType="numeric"
                mono
                placeholder="500000"
                error={errors.loanPrincipal?.message}
              />
            )}
          />
        </>
      ) : null}
      <Controller
        control={control}
        name="loanEmi"
        render={({ field }) => (
          <Input
            label="Monthly EMI (₹)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            keyboardType="numeric"
            mono
            placeholder="23000"
            error={errors.loanEmi?.message}
          />
        )}
      />
      <View style={styles.row}>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="loanRatePct"
            render={({ field }) => (
              <Input
                label="Interest (% p.a.)"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                keyboardType="numeric"
                mono
                error={errors.loanRatePct?.message}
              />
            )}
          />
        </View>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="loanTenure"
            render={({ field }) => (
              <Input
                label="Tenure (months)"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                keyboardType="number-pad"
                mono
                error={errors.loanTenure?.message}
              />
            )}
          />
        </View>
      </View>
      <Controller
        control={control}
        name="loanNextDue"
        render={({ field }) => (
          <Input
            label="Next EMI Date (YYYY-MM-DD)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            mono
            error={errors.loanNextDue?.message}
          />
        )}
      />
    </BottomSheet>
  );
}

function SubscriptionSubForm({
  visible,
  title,
  item,
  accounts,
  saving,
  onClose,
}: {
  visible: boolean;
  title: string;
  item?: FinanceSubscription;
  accounts: FinanceAccount[];
  saving: boolean;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const createSubscription = useFinanceStore((s) => s.createSubscription);
  const updateSubscription = useFinanceStore((s) => s.updateSubscription);

  const primaryAccountId =
    accounts.find((a) => a.payload.type === "ASSET")?.id ?? accounts[0]?.id ?? "";

  const accountOptions: SelectOption<string>[] = accounts.map((a) => ({
    value: a.id,
    label: `${a.payload.name} (${a.payload.sub_type})`,
  }));
  const expenseCategoryOptions: SelectOption<string>[] = [...EXPENSE_CATEGORIES];

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FinanceSubscriptionFormValues>({
    resolver: zodResolver(financeSubscriptionFormSchema),
    defaultValues: {
      subName: item?.payload.name ?? "",
      subMerchant: item?.payload.merchant ?? "",
      subAmount: item ? paiseToRupeeInput(item.payload.amount_paise) : "",
      subFrequency: item?.payload.frequency ?? "MONTHLY",
      subBillingDay: item ? String(item.payload.billing_day) : "1",
      subCategory: item?.payload.category ?? "Subscriptions",
      subAccountId: item?.payload.account_id ?? primaryAccountId,
    },
    mode: "onTouched",
  });

  async function onSubmit(v: FinanceSubscriptionFormValues) {
    const amountPaise = parseRupeesToPaise(v.subAmount);
    if (!amountPaise || amountPaise <= 0) return;
    const billingDay = Math.min(28, Math.max(1, Number.parseInt(v.subBillingDay, 10) || 1));

    if (item) {
      const res = await updateSubscription(item.id, {
        name: v.subName.trim(),
        merchant: v.subMerchant.trim() || null,
        amount_paise: amountPaise,
        frequency: v.subFrequency as RecurringFrequency,
        billing_day: billingDay,
        category: v.subCategory,
        account_id: v.subAccountId || null,
      });
      if (res) onClose();
    } else {
      const res = await createSubscription({
        name: v.subName.trim(),
        merchant: v.subMerchant.trim() || null,
        amount_paise: amountPaise,
        frequency: v.subFrequency as RecurringFrequency,
        billing_day: billingDay,
        start_at_ms: Date.now(),
        category: v.subCategory,
        account_id: v.subAccountId || null,
      });
      if (res) onClose();
    }
  }

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall
      footer={
        <Button
          label={saving ? "Saving..." : item ? "Save Changes" : "Add Subscription"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      }
    >
      <Controller
        control={control}
        name="subName"
        render={({ field }) => (
          <Input
            label="Subscription Name"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="Netflix / Internet / Gym"
            error={errors.subName?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="subMerchant"
        render={({ field }) => (
          <Input
            label="Merchant"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="Airtel / Spotify"
          />
        )}
      />
      <Controller
        control={control}
        name="subAmount"
        render={({ field }) => (
          <Input
            label="Amount (₹)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            keyboardType="numeric"
            mono
            placeholder="499"
            error={errors.subAmount?.message}
          />
        )}
      />
      <View style={styles.row}>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="subFrequency"
            render={({ field }) => (
              <Select
                label="Frequency"
                value={field.value as RecurringFrequency}
                options={FREQUENCY_OPTIONS}
                onChange={field.onChange}
              />
            )}
          />
        </View>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="subBillingDay"
            render={({ field }) => (
              <Input
                label="Billing Day (1-28)"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                keyboardType="number-pad"
                mono
                error={errors.subBillingDay?.message}
              />
            )}
          />
        </View>
      </View>
      <Controller
        control={control}
        name="subCategory"
        render={({ field }) => (
          <Select
            label="Category"
            value={field.value}
            options={expenseCategoryOptions}
            onChange={field.onChange}
            error={errors.subCategory?.message}
          />
        )}
      />
      {accountOptions.length > 0 ? (
        <Controller
          control={control}
          name="subAccountId"
          render={({ field }) => (
            <Select
              label="Account"
              value={field.value}
              options={accountOptions}
              onChange={field.onChange}
            />
          )}
        />
      ) : null}
    </BottomSheet>
  );
}

function RuleSubForm({
  visible,
  title,
  item,
  saving,
  onClose,
}: {
  visible: boolean;
  title: string;
  item?: FinanceRule;
  saving: boolean;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const createRule = useFinanceStore((s) => s.createRule);
  const updateRule = useFinanceStore((s) => s.updateRule);

  const expenseCategoryOptions: SelectOption<string>[] = [...EXPENSE_CATEGORIES];

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FinanceRuleFormValues>({
    resolver: zodResolver(financeRuleFormSchema),
    defaultValues: {
      ruleName: item?.payload.name ?? "",
      rulePriority: item ? String(item.payload.priority) : "50",
      ruleMatchMerchant: item?.payload.match_merchant_contains ?? "",
      ruleMatchNote: item?.payload.match_note_contains ?? "",
      ruleSetCategory: item?.payload.set_category ?? "Food",
      ruleSetTags: item ? item.payload.set_tags.join(", ") : "",
    },
    mode: "onTouched",
  });

  async function onSubmit(v: FinanceRuleFormValues) {
    const priority = Math.min(9999, Math.max(0, Number.parseInt(v.rulePriority, 10) || 50));
    const tags = v.ruleSetTags
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    if (item) {
      const res = await updateRule(item.id, {
        name: v.ruleName.trim(),
        priority,
        match_merchant_contains: v.ruleMatchMerchant.trim() || null,
        match_note_contains: v.ruleMatchNote.trim() || null,
        set_category: v.ruleSetCategory || null,
        set_tags: tags,
      });
      if (res) onClose();
    } else {
      const res = await createRule({
        name: v.ruleName.trim(),
        priority,
        match_merchant_contains: v.ruleMatchMerchant.trim() || null,
        match_note_contains: v.ruleMatchNote.trim() || null,
        set_category: v.ruleSetCategory || null,
        set_tags: tags,
      });
      if (res) onClose();
    }
  }

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall
      footer={
        <Button
          label={saving ? "Saving..." : item ? "Save Changes" : "Create Rule"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      }
    >
      <Controller
        control={control}
        name="ruleName"
        render={({ field }) => (
          <Input
            label="Rule Name"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="Swiggy -> Food"
            error={errors.ruleName?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="ruleMatchMerchant"
        render={({ field }) => (
          <Input
            label="Merchant Contains"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="swiggy"
            error={errors.ruleMatchMerchant?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="ruleMatchNote"
        render={({ field }) => (
          <Input
            label="Note Contains (optional)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="lunch"
          />
        )}
      />
      <Controller
        control={control}
        name="ruleSetCategory"
        render={({ field }) => (
          <Select
            label="Assign Category"
            value={field.value}
            options={expenseCategoryOptions}
            onChange={field.onChange}
            error={errors.ruleSetCategory?.message}
          />
        )}
      />
      <View style={styles.row}>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="rulePriority"
            render={({ field }) => (
              <Input
                label="Priority"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                keyboardType="number-pad"
                mono
                error={errors.rulePriority?.message}
              />
            )}
          />
        </View>
        <View style={styles.flex}>
          <Controller
            control={control}
            name="ruleSetTags"
            render={({ field }) => (
              <Input
                label="Tags (comma-separated)"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                placeholder="delivery, dining"
              />
            )}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

function IouSubForm({
  visible,
  title,
  item,
  saving,
  onClose,
}: {
  visible: boolean;
  title: string;
  item?: FinanceIou;
  saving: boolean;
  onClose: () => void;
}) {
  const createIou = useFinanceStore((s) => s.createIou);
  const updateIou = useFinanceStore((s) => s.updateIou);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FinanceIouFormValues>({
    resolver: zodResolver(financeIouFormSchema),
    defaultValues: {
      iouPerson: item?.payload.person_name ?? "",
      iouDirection: item?.payload.direction ?? "LENT",
      iouAmount: item ? paiseToRupeeInput(item.payload.total_amount_paise) : "",
      iouDueDate: item?.payload.due_at_ms ? formatMsToDateInput(item.payload.due_at_ms) : "",
      iouNote: item?.payload.note ?? "",
      iouBlockingAlert: item?.payload.trigger_blocking_alert ?? false,
    },
    mode: "onTouched",
  });

  async function onSubmit(v: FinanceIouFormValues) {
    const totalPaise = parseRupeesToPaise(v.iouAmount);
    if (!totalPaise || totalPaise <= 0) return;
    const dueAtMs = v.iouDueDate.trim() ? parseDateInputToMs(v.iouDueDate) : null;
    if (item) {
      const res = await updateIou(item.id, {
        person_name: v.iouPerson.trim(),
        direction: v.iouDirection as IouDirection,
        total_amount_paise: totalPaise,
        due_at_ms: dueAtMs,
        note: v.iouNote.trim() || null,
        trigger_blocking_alert: v.iouBlockingAlert,
      });
      if (res) onClose();
    } else {
      const res = await createIou({
        person_name: v.iouPerson.trim(),
        direction: v.iouDirection as IouDirection,
        total_amount_paise: totalPaise,
        due_at_ms: dueAtMs,
        note: v.iouNote.trim() || null,
        trigger_blocking_alert: v.iouBlockingAlert,
      });
      if (res) onClose();
    }
  }

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall
      footer={
        <Button
          label={saving ? "Saving..." : item ? "Save Changes" : "Add IOU"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      }
    >
      <Controller
        control={control}
        name="iouPerson"
        render={({ field }) => (
          <Input
            label="Person Name"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="Rahul / Ananya"
            error={errors.iouPerson?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="iouDirection"
        render={({ field }) => (
          <Select
            label="Direction"
            value={field.value as IouDirection}
            options={IOU_DIRECTION_OPTIONS}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        control={control}
        name="iouAmount"
        render={({ field }) => (
          <Input
            label="Amount (₹)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            keyboardType="numeric"
            mono
            placeholder="1500"
            error={errors.iouAmount?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="iouDueDate"
        render={({ field }) => (
          <Input
            label="Due Date (YYYY-MM-DD, optional)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            mono
            placeholder="2026-12-20"
            error={errors.iouDueDate?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="iouNote"
        render={({ field }) => (
          <Input
            label="Note"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            placeholder="Concert tickets"
          />
        )}
      />
      <Controller
        control={control}
        name="iouBlockingAlert"
        render={({ field }) => (
          <SwitchRow
            bordered
            label="Blocking Alert on Due Date"
            description="Escalate to an Action Gate if overdue"
            value={field.value}
            onValueChange={field.onChange}
          />
        )}
      />
    </BottomSheet>
  );
}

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

  if (!initial || !visible) return null;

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
  const title = titleByKind[initial.kind];

  if (initial.kind === "account") {
    return (
      <AccountSubForm
        visible={visible}
        title={title}
        item={initial.item}
        saving={saving}
        onClose={onClose}
      />
    );
  }
  if (initial.kind === "transaction") {
    return (
      <TransactionSubForm
        visible={visible}
        title={title}
        txKindInit={initial.txKind}
        accounts={accounts}
        saving={saving}
        onClose={onClose}
      />
    );
  }
  if (initial.kind === "budget") {
    return (
      <BudgetSubForm
        visible={visible}
        title={title}
        item={initial.item}
        saving={saving}
        onClose={onClose}
      />
    );
  }
  if (initial.kind === "credit_card") {
    return (
      <CreditCardSubForm
        visible={visible}
        title={title}
        item={initial.item}
        accounts={accounts}
        saving={saving}
        onClose={onClose}
      />
    );
  }
  if (initial.kind === "loan") {
    return (
      <LoanSubForm
        visible={visible}
        title={title}
        item={initial.item}
        accounts={accounts}
        saving={saving}
        onClose={onClose}
      />
    );
  }
  if (initial.kind === "subscription") {
    return (
      <SubscriptionSubForm
        visible={visible}
        title={title}
        item={initial.item}
        accounts={accounts}
        saving={saving}
        onClose={onClose}
      />
    );
  }
  if (initial.kind === "rule") {
    return (
      <RuleSubForm
        visible={visible}
        title={title}
        item={initial.item}
        saving={saving}
        onClose={onClose}
      />
    );
  }
  return (
    <IouSubForm
      visible={visible}
      title={title}
      item={initial.item}
      saving={saving}
      onClose={onClose}
    />
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    row: { flexDirection: "row", gap: 10 },
    flex: { flex: 1 },
    errorText: { fontSize: 12.5, color: palette.danger, fontWeight: "500" },
  });

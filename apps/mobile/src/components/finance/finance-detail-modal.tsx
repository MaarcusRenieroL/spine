import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text as RNText, StyleSheet, View } from "react-native";
import {
  type FinancePaymentFormValues,
  type FinanceSettleIouValues,
  financePaymentFormSchema,
  financeSettleIouSchema,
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
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import { BottomSheet, HudCard, ProgressBar, StatTile } from "../hud";
import { Row, SectionLabel } from "../primitives";
import { Badge, Button, Input, Select, type SelectOption, Text } from "../ui";
import {
  EXPENSE_CATEGORIES,
  type GroupedTransaction,
  INCOME_CATEGORIES,
  formatPaise,
  formatShortDate,
  paiseToRupeeInput,
  parseRupeesToPaise,
} from "./finance-metadata";

export type FinanceDetailTarget =
  | { kind: "account"; item: FinanceAccount }
  | { kind: "transaction"; item: GroupedTransaction }
  | { kind: "budget"; item: FinanceBudget }
  | { kind: "credit_card"; item: FinanceCreditCard }
  | { kind: "loan"; item: FinanceLoan }
  | { kind: "subscription"; item: FinanceSubscription }
  | { kind: "rule"; item: FinanceRule }
  | { kind: "iou"; item: FinanceIou };

export function FinanceDetailModal({
  target,
  onClose,
  onEdit,
}: {
  target: FinanceDetailTarget | null;
  onClose: () => void;
  onEdit: (target: FinanceDetailTarget) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const financeAccent = getModuleAccent("finance", palette.isDark);
  const accounts = useFinanceStore((s) => s.accounts);
  const budgetStatuses = useFinanceStore((s) => s.budgetStatuses);
  const cardStatuses = useFinanceStore((s) => s.cardStatuses);
  const loanStatuses = useFinanceStore((s) => s.loanStatuses);
  const subscriptionStatuses = useFinanceStore((s) => s.subscriptionStatuses);
  const saving = useFinanceStore((s) => s.saving);

  const deleteAccount = useFinanceStore((s) => s.deleteAccount);
  const approveTransaction = useFinanceStore((s) => s.approveTransaction);
  const voidTransaction = useFinanceStore((s) => s.voidTransaction);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);
  const deleteBudget = useFinanceStore((s) => s.deleteBudget);
  const deleteCreditCard = useFinanceStore((s) => s.deleteCreditCard);
  const recordCardPayment = useFinanceStore((s) => s.recordCardPayment);
  const deleteLoan = useFinanceStore((s) => s.deleteLoan);
  const recordLoanPayment = useFinanceStore((s) => s.recordLoanPayment);
  const deleteSubscription = useFinanceStore((s) => s.deleteSubscription);
  const toggleSubscriptionPause = useFinanceStore((s) => s.toggleSubscriptionPause);
  const deleteRule = useFinanceStore((s) => s.deleteRule);
  const toggleRule = useFinanceStore((s) => s.toggleRule);
  const deleteIou = useFinanceStore((s) => s.deleteIou);
  const settleIou = useFinanceStore((s) => s.settleIou);

  const [confirmAction, setConfirmAction] = useState<"delete" | "void" | null>(null);
  const [approveCategory, setApproveCategory] = useState("Food");
  const [actionError, setActionError] = useState<string | null>(null);

  const assetAccounts = accounts.filter((a) => a.payload.type === "ASSET");
  const defaultPayAccountId = assetAccounts[0]?.id ?? accounts[0]?.id ?? "";

  const paymentForm = useForm<FinancePaymentFormValues>({
    resolver: zodResolver(financePaymentFormSchema),
    defaultValues: { fromAccountId: defaultPayAccountId, amount: "" },
    mode: "onTouched",
  });

  const settleForm = useForm<FinanceSettleIouValues>({
    resolver: zodResolver(financeSettleIouSchema),
    defaultValues: { settleAmount: "" },
    mode: "onTouched",
  });

  useEffect(() => {
    setConfirmAction(null);
    setActionError(null);

    if (target?.kind === "credit_card") {
      const due =
        target.item.payload.current_billed_paise + target.item.payload.current_unbilled_paise;
      paymentForm.reset({
        fromAccountId: defaultPayAccountId,
        amount: due > 0 ? paiseToRupeeInput(due) : "",
      });
    } else if (target?.kind === "loan") {
      paymentForm.reset({
        fromAccountId: defaultPayAccountId,
        amount: paiseToRupeeInput(target.item.payload.emi_amount_paise),
      });
    } else {
      paymentForm.reset({ fromAccountId: defaultPayAccountId, amount: "" });
    }

    if (target?.kind === "transaction") {
      setApproveCategory(
        target.item.category !== "Uncategorized"
          ? target.item.category
          : target.item.entryType === "INCOME"
            ? "Salary"
            : "Food",
      );
    }

    if (target?.kind === "iou") {
      const remaining = Math.max(
        0,
        target.item.payload.total_amount_paise - target.item.payload.settled_amount_paise,
      );
      settleForm.reset({ settleAmount: remaining > 0 ? paiseToRupeeInput(remaining) : "" });
    } else {
      settleForm.reset({ settleAmount: "" });
    }
  }, [target, defaultPayAccountId, paymentForm, settleForm]);

  if (!target) return null;

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const payAccountOptions: SelectOption<string>[] = (
    assetAccounts.length > 0 ? assetAccounts : accounts
  ).map((a) => ({ value: a.id, label: a.payload.name }));

  let headerTitle = "Details";
  let headerSubtitle: string | undefined;
  if (target.kind === "account") {
    headerTitle = target.item.payload.name;
    headerSubtitle = `${target.item.payload.type} · ${target.item.payload.sub_type}`;
  } else if (target.kind === "transaction") {
    headerTitle = target.item.merchantOrNote;
    headerSubtitle = `${target.item.entryType} · ${target.item.status}`;
  } else if (target.kind === "budget") {
    headerTitle = target.item.payload.category;
    headerSubtitle = `${target.item.payload.period} Budget`;
  } else if (target.kind === "credit_card") {
    headerTitle = accountMap.get(target.item.payload.account_id)?.payload.name ?? "Credit Card";
    headerSubtitle = "Credit Card";
  } else if (target.kind === "loan") {
    headerTitle = accountMap.get(target.item.payload.account_id)?.payload.name ?? "Loan / EMI";
    headerSubtitle = "Loan & EMI Schedule";
  } else if (target.kind === "subscription") {
    headerTitle = target.item.payload.name;
    headerSubtitle = `${target.item.payload.frequency} Subscription`;
  } else if (target.kind === "rule") {
    headerTitle = target.item.payload.name;
    headerSubtitle = "Auto-Categorization Rule";
  } else if (target.kind === "iou") {
    headerTitle = target.item.payload.person_name;
    headerSubtitle = `${target.item.payload.direction} · ${target.item.payload.status}`;
  }

  const handleDeleteOrVoid = async (action: "delete" | "void") => {
    setActionError(null);
    let ok = false;
    if (target.kind === "account") ok = await deleteAccount(target.item.id);
    else if (target.kind === "transaction") {
      ok =
        action === "void"
          ? await voidTransaction(target.item.entryGroupId)
          : await deleteTransaction(target.item.entryGroupId);
    } else if (target.kind === "budget") ok = await deleteBudget(target.item.id);
    else if (target.kind === "credit_card") ok = await deleteCreditCard(target.item.id);
    else if (target.kind === "loan") ok = await deleteLoan(target.item.id);
    else if (target.kind === "subscription") ok = await deleteSubscription(target.item.id);
    else if (target.kind === "rule") ok = await deleteRule(target.item.id);
    else if (target.kind === "iou") ok = await deleteIou(target.item.id);

    if (ok) onClose();
    else setActionError("Action could not be completed. Check for linked entries.");
  };

  const onPaymentSubmit = async (values: FinancePaymentFormValues) => {
    setActionError(null);
    const amountPaise = parseRupeesToPaise(values.amount);
    if (!amountPaise || amountPaise <= 0) return;

    let ok = false;
    if (target.kind === "credit_card") {
      ok = await recordCardPayment(target.item.id, values.fromAccountId, amountPaise);
    } else if (target.kind === "loan") {
      ok = await recordLoanPayment(target.item.id, values.fromAccountId, amountPaise);
    }
    if (ok) onClose();
    else setActionError("Failed to record payment.");
  };

  const renderFooter = () => {
    if (target.kind === "transaction" && target.item.status === "PENDING") {
      return (
        <Button
          label={saving ? "Posting..." : "Approve & Post"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => {
            void approveTransaction(target.item.entryGroupId, {
              category: approveCategory,
            }).then((ok) => {
              if (ok) onClose();
            });
          }}
        />
      );
    }
    if (target.kind === "credit_card") {
      return (
        <View style={styles.footerRow}>
          <View style={styles.flex}>
            <Button label="Edit" variant="outline" onPress={() => onEdit(target)} />
          </View>
          <View style={styles.flex}>
            <Button
              label={saving ? "Recording..." : "Record Payment"}
              variant="accent"
              loading={saving}
              disabled={saving || payAccountOptions.length === 0}
              onPress={() => void paymentForm.handleSubmit(onPaymentSubmit)()}
            />
          </View>
        </View>
      );
    }
    if (target.kind === "loan") {
      return (
        <View style={styles.footerRow}>
          <View style={styles.flex}>
            <Button label="Edit" variant="outline" onPress={() => onEdit(target)} />
          </View>
          <View style={styles.flex}>
            <Button
              label={saving ? "Recording..." : "Record EMI"}
              variant="accent"
              loading={saving}
              disabled={saving || payAccountOptions.length === 0}
              onPress={() => void paymentForm.handleSubmit(onPaymentSubmit)()}
            />
          </View>
        </View>
      );
    }
    if (target.kind === "iou" && target.item.payload.status !== "SETTLED") {
      return (
        <View style={styles.footerRow}>
          <View style={styles.flex}>
            <Button label="Edit" variant="outline" onPress={() => onEdit(target)} />
          </View>
          <View style={styles.flex}>
            <Button
              label={saving ? "Recording..." : "Record Settlement"}
              variant="accent"
              loading={saving}
              disabled={saving}
              onPress={() =>
                void settleForm.handleSubmit(async (values) => {
                  setActionError(null);
                  const amt = parseRupeesToPaise(values.settleAmount);
                  if (!amt || amt <= 0) return;
                  const ok = await settleIou(target.item.id, amt);
                  if (ok) onClose();
                  else setActionError("Failed to record settlement.");
                })()
              }
            />
          </View>
        </View>
      );
    }
    if (target.kind !== "transaction") {
      return <Button label="Edit" variant="accent" onPress={() => onEdit(target)} />;
    }
    return <Button label="Done" variant="accent" onPress={onClose} />;
  };

  return (
    <BottomSheet
      visible={Boolean(target)}
      title={headerTitle}
      subtitle={headerSubtitle}
      onClose={onClose}
      tall
      footer={renderFooter()}
    >
      {target.kind === "account" ? (
        <>
          <View style={styles.badges}>
            <Badge label={target.item.payload.type} inverted />
            <Badge label={target.item.payload.sub_type} />
            <Badge label={target.item.payload.currency} />
          </View>
          <View style={styles.statsRow}>
            <StatTile
              label="Balance"
              value={formatPaise(target.item.payload.balance_paise)}
              color={target.item.payload.type === "ASSET" ? financeAccent.fg : palette.warning}
            />
            {target.item.payload.credit_limit_paise !== null ? (
              <StatTile
                label="Credit Limit"
                value={formatPaise(target.item.payload.credit_limit_paise)}
              />
            ) : null}
          </View>
          <HudCard
            accent={target.item.payload.type === "ASSET" ? financeAccent.fg : palette.warning}
          >
            {target.item.payload.institution ? (
              <Row label="Institution" value={target.item.payload.institution} />
            ) : null}
            {target.item.payload.account_number_last4 ? (
              <Row
                label="Account Last 4"
                value={`•••• ${target.item.payload.account_number_last4}`}
                mono
              />
            ) : null}
            {target.item.payload.upi_id ? (
              <Row label="UPI ID" value={target.item.payload.upi_id} mono />
            ) : null}
            {!target.item.payload.institution &&
            !target.item.payload.account_number_last4 &&
            !target.item.payload.upi_id ? (
              <Text variant="muted">No additional institution details recorded.</Text>
            ) : null}
          </HudCard>
        </>
      ) : null}

      {target.kind === "transaction" ? (
        <>
          <View style={styles.badges}>
            <Badge label={target.item.entryType} inverted />
            <Badge label={target.item.status} />
            <Badge label={target.item.category} />
          </View>
          <HudCard
            accent={
              target.item.status === "VOIDED"
                ? palette.borderStrong
                : target.item.displayAmountPaise >= 0
                  ? financeAccent.fg
                  : palette.fg
            }
          >
            <Row
              label="Amount"
              value={formatPaise(target.item.displayAmountPaise, { showPlus: true })}
              mono
            />
            <Row label="Account" value={target.item.accountName} />
            <Row label="Date" value={formatShortDate(target.item.occurredAtMs)} />
            {target.item.primaryLeg.payload.note ? (
              <Row label="Note" value={target.item.primaryLeg.payload.note} />
            ) : null}
            <Row label="Source" value={target.item.primaryLeg.payload.source} />
          </HudCard>

          <SectionLabel label="Double-Entry Legs" />
          <HudCard>
            {target.item.legs.map((leg) => {
              const accName = accountMap.get(leg.payload.account_id)?.payload.name ?? "System";
              return (
                <Row
                  key={leg.id}
                  label={`Leg ${leg.payload.leg_number} · ${accName}${leg.payload.category ? ` (${leg.payload.category})` : ""}`}
                  value={formatPaise(leg.payload.amount_paise, { showPlus: true })}
                  mono
                />
              );
            })}
          </HudCard>

          {target.item.status === "PENDING" ? (
            <>
              <SectionLabel label="Triage & Approve" />
              <HudCard accent={palette.warning}>
                <Select
                  label="Category"
                  value={approveCategory}
                  options={
                    target.item.entryType === "INCOME" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
                  }
                  onChange={setApproveCategory}
                />
              </HudCard>
            </>
          ) : null}
        </>
      ) : null}

      {target.kind === "budget" ? (
        <>
          <View style={styles.badges}>
            <Badge label={target.item.payload.period} inverted />
            {target.item.payload.rollover_enabled ? <Badge label="Rollover On" /> : null}
          </View>
          {(() => {
            const st = budgetStatuses[target.item.id];
            const spent = st?.spent_paise ?? 0;
            const remaining = st?.remaining_paise ?? target.item.payload.amount_paise;
            const pct = st?.percentage_used ?? 0;
            const barColor =
              pct >= 100
                ? palette.danger
                : pct >= target.item.payload.alert_threshold_pct
                  ? palette.warning
                  : financeAccent.fg;
            return (
              <>
                <View style={styles.statsRow}>
                  <StatTile label="Spent" value={formatPaise(spent)} color={barColor} />
                  <StatTile label="Limit" value={formatPaise(target.item.payload.amount_paise)} />
                  <StatTile
                    label="Daily Safe"
                    value={formatPaise(st?.safe_to_spend_daily_paise ?? 0)}
                  />
                </View>
                <HudCard accent={barColor}>
                  <View style={styles.progressHeader}>
                    <Text variant="subtitle">{pct.toFixed(0)}% Used</Text>
                    <Text variant="muted">{formatPaise(remaining)} left</Text>
                  </View>
                  <ProgressBar pct={pct} color={barColor} height={10} />
                </HudCard>
              </>
            );
          })()}
        </>
      ) : null}

      {target.kind === "credit_card" ? (
        <>
          {(() => {
            const utilPct = cardStatuses[target.item.id]?.utilization_pct ?? 0;
            const barColor =
              utilPct >= 75 ? palette.danger : utilPct >= 30 ? palette.warning : financeAccent.fg;
            return (
              <>
                <View style={styles.badges}>
                  <Badge label="Credit Card" inverted />
                  <Badge label={`${utilPct.toFixed(0)}% Used`} />
                </View>
                <View style={styles.statsRow}>
                  <StatTile
                    label="Billed"
                    value={formatPaise(target.item.payload.current_billed_paise)}
                  />
                  <StatTile
                    label="Unbilled"
                    value={formatPaise(target.item.payload.current_unbilled_paise)}
                  />
                  {cardStatuses[target.item.id] ? (
                    <StatTile
                      label="Due In"
                      value={`${cardStatuses[target.item.id]!.days_until_due}d`}
                      color={barColor}
                    />
                  ) : null}
                </View>
                <HudCard accent={barColor}>
                  <ProgressBar pct={utilPct} color={barColor} />
                  <Row
                    label="Statement Day"
                    value={`Day ${target.item.payload.statement_day}`}
                    mono
                  />
                  <Row
                    label="Payment Due Day"
                    value={`Day ${target.item.payload.payment_due_day}`}
                    mono
                  />
                  {target.item.payload.reward_program ? (
                    <Row label="Rewards" value={target.item.payload.reward_program} />
                  ) : null}
                </HudCard>
              </>
            );
          })()}

          <SectionLabel label="Record Card Payment" />
          <HudCard>
            {payAccountOptions.length > 0 ? (
              <Controller
                control={paymentForm.control}
                name="fromAccountId"
                render={({ field }) => (
                  <Select
                    label="Pay From Account"
                    value={field.value}
                    options={payAccountOptions}
                    onChange={field.onChange}
                    error={paymentForm.formState.errors.fromAccountId?.message}
                  />
                )}
              />
            ) : null}
            <Controller
              control={paymentForm.control}
              name="amount"
              render={({ field }) => (
                <Input
                  label="Payment Amount (₹)"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  keyboardType="numeric"
                  mono
                  placeholder="5000"
                  error={paymentForm.formState.errors.amount?.message}
                />
              )}
            />
          </HudCard>
        </>
      ) : null}

      {target.kind === "loan" ? (
        <>
          {(() => {
            const pct = loanStatuses[target.item.id]?.progress_pct ?? 0;
            return (
              <>
                <View style={styles.badges}>
                  <Badge label="Loan / EMI" inverted />
                  <Badge label={`${pct.toFixed(0)}% Paid`} />
                </View>
                <View style={styles.statsRow}>
                  <StatTile
                    label="Remaining"
                    value={formatPaise(target.item.payload.remaining_principal_paise)}
                  />
                  <StatTile
                    label="EMI"
                    value={formatPaise(target.item.payload.emi_amount_paise)}
                    color={financeAccent.fg}
                  />
                  <StatTile
                    label="Tenure Left"
                    value={`${target.item.payload.remaining_tenure_months}m`}
                  />
                </View>
                <HudCard accent={financeAccent.fg}>
                  <ProgressBar pct={pct} color={financeAccent.fg} />
                  <Row
                    label="Original Principal"
                    value={formatPaise(target.item.payload.original_principal_paise)}
                    mono
                  />
                  <Row
                    label="Interest Rate"
                    value={`${(target.item.payload.interest_rate_annual_bps / 100).toFixed(2)}% p.a.`}
                    mono
                  />
                  <Row
                    label="Next Due Date"
                    value={formatShortDate(target.item.payload.next_due_at_ms)}
                  />
                </HudCard>
              </>
            );
          })()}

          <SectionLabel label="Record EMI Payment" />
          <HudCard>
            {payAccountOptions.length > 0 ? (
              <Controller
                control={paymentForm.control}
                name="fromAccountId"
                render={({ field }) => (
                  <Select
                    label="Pay From Account"
                    value={field.value}
                    options={payAccountOptions}
                    onChange={field.onChange}
                    error={paymentForm.formState.errors.fromAccountId?.message}
                  />
                )}
              />
            ) : null}
            <Controller
              control={paymentForm.control}
              name="amount"
              render={({ field }) => (
                <Input
                  label="Payment Amount (₹)"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  keyboardType="numeric"
                  mono
                  placeholder="23000"
                  error={paymentForm.formState.errors.amount?.message}
                />
              )}
            />
          </HudCard>
        </>
      ) : null}

      {target.kind === "subscription" ? (
        <>
          <View style={styles.badges}>
            <Badge label={target.item.payload.frequency} inverted />
            <Badge label={target.item.payload.is_paused ? "Paused" : "Active"} />
          </View>
          <HudCard accent={target.item.payload.is_paused ? palette.borderStrong : financeAccent.fg}>
            <Row label="Amount" value={formatPaise(target.item.payload.amount_paise)} mono />
            {target.item.payload.merchant ? (
              <Row label="Merchant" value={target.item.payload.merchant} />
            ) : null}
            <Row label="Category" value={target.item.payload.category ?? "Uncategorized"} />
            <Row label="Billing Day" value={`Day ${target.item.payload.billing_day}`} mono />
            {subscriptionStatuses[target.item.id] ? (
              <Row
                label="Next Billing"
                value={formatShortDate(subscriptionStatuses[target.item.id]!.next_billing_ms)}
              />
            ) : null}
          </HudCard>
          <Button
            label={target.item.payload.is_paused ? "Resume Subscription" : "Pause Subscription"}
            variant="outline"
            disabled={saving}
            onPress={() => {
              void toggleSubscriptionPause(target.item.id).then((ok) => {
                if (ok) onClose();
              });
            }}
          />
        </>
      ) : null}

      {target.kind === "rule" ? (
        <>
          <View style={styles.badges}>
            <Badge
              label={target.item.payload.is_enabled ? "Enabled" : "Disabled"}
              inverted={target.item.payload.is_enabled}
            />
            <Badge label={`Priority ${target.item.payload.priority}`} />
          </View>
          <HudCard
            accent={target.item.payload.is_enabled ? financeAccent.fg : palette.borderStrong}
          >
            {target.item.payload.match_merchant_contains ? (
              <Row label="Merchant Contains" value={target.item.payload.match_merchant_contains} />
            ) : null}
            {target.item.payload.match_note_contains ? (
              <Row label="Note Contains" value={target.item.payload.match_note_contains} />
            ) : null}
            <Row label="Set Category" value={target.item.payload.set_category ?? "None"} />
            {target.item.payload.set_tags.length > 0 ? (
              <Row label="Set Tags" value={target.item.payload.set_tags.join(", ")} />
            ) : null}
          </HudCard>
          <Button
            label={target.item.payload.is_enabled ? "Disable Rule" : "Enable Rule"}
            variant="outline"
            disabled={saving}
            onPress={() => {
              void toggleRule(target.item.id).then((ok) => {
                if (ok) onClose();
              });
            }}
          />
        </>
      ) : null}

      {target.kind === "iou" ? (
        <>
          <View style={styles.badges}>
            <Badge label={target.item.payload.direction} inverted />
            <Badge label={target.item.payload.status} />
          </View>
          {(() => {
            const total = target.item.payload.total_amount_paise;
            const settled = target.item.payload.settled_amount_paise;
            const remaining = Math.max(0, total - settled);
            const pct = total > 0 ? Math.round((settled * 100) / total) : 0;
            const accent =
              target.item.payload.direction === "LENT" ? financeAccent.fg : palette.warning;
            return (
              <>
                <View style={styles.statsRow}>
                  <StatTile label="Total" value={formatPaise(total)} />
                  <StatTile label="Settled" value={formatPaise(settled)} color={financeAccent.fg} />
                  <StatTile label="Remaining" value={formatPaise(remaining)} color={accent} />
                </View>
                <HudCard accent={accent}>
                  <ProgressBar pct={pct} color={accent} />
                  {target.item.payload.due_at_ms ? (
                    <Row label="Due Date" value={formatShortDate(target.item.payload.due_at_ms)} />
                  ) : null}
                  {target.item.payload.note ? (
                    <Row label="Note" value={target.item.payload.note} />
                  ) : null}
                </HudCard>
              </>
            );
          })()}
          {target.item.payload.status !== "SETTLED" ? (
            <>
              <SectionLabel label="Record Settlement" />
              <HudCard>
                <Controller
                  control={settleForm.control}
                  name="settleAmount"
                  render={({ field }) => (
                    <Input
                      label="Settlement Amount (₹)"
                      value={field.value}
                      onChangeText={field.onChange}
                      onBlur={field.onBlur}
                      keyboardType="numeric"
                      mono
                      placeholder="500"
                      error={settleForm.formState.errors.settleAmount?.message}
                    />
                  )}
                />
              </HudCard>
            </>
          ) : null}
        </>
      ) : null}

      {actionError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorText}>{actionError}</RNText>
        </View>
      ) : null}

      <View style={styles.actions}>
        {confirmAction ? (
          <HudCard accent={palette.danger}>
            <Text variant="subtitle">
              {confirmAction === "void"
                ? "Void this transaction?"
                : target.kind === "transaction"
                  ? "Delete this transaction?"
                  : "Delete this item?"}
            </Text>
            <Text variant="muted">
              {confirmAction === "void"
                ? "Balances will be reversed and the entry marked VOIDED."
                : target.kind === "transaction"
                  ? "Reverses account balances (if not voided) and permanently deletes the transaction."
                  : "This removes the item locally and syncs the deletion."}
            </Text>
            <View style={styles.confirmRow}>
              <View style={styles.flex}>
                <Button label="Cancel" variant="outline" onPress={() => setConfirmAction(null)} />
              </View>
              <View style={styles.flex}>
                <Button
                  label={saving ? "Working..." : "Confirm"}
                  variant="danger"
                  loading={saving}
                  onPress={() => void handleDeleteOrVoid(confirmAction)}
                />
              </View>
            </View>
          </HudCard>
        ) : target.kind === "transaction" ? (
          <>
            {target.item.status !== "VOIDED" ? (
              <Button
                label="Void Transaction"
                variant="outline"
                onPress={() => setConfirmAction("void")}
              />
            ) : null}
            <Button
              label="Delete Transaction"
              variant="danger"
              onPress={() => setConfirmAction("delete")}
            />
          </>
        ) : (
          <Button label="Delete" variant="danger" onPress={() => setConfirmAction("delete")} />
        )}
      </View>
    </BottomSheet>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    statsRow: { flexDirection: "row", gap: 8 },
    footerRow: { flexDirection: "row", gap: 10 },
    progressHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    actions: { gap: 10, marginTop: 4 },
    confirmRow: { flexDirection: "row", gap: 10 },
    errorBanner: {
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      borderRadius: 10,
      padding: 10,
    },
    errorText: { fontSize: 13, color: palette.danger, fontWeight: "500" },
  });

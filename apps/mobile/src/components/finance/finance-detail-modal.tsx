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
import { ModalSafeArea, NavHeader, Row, SectionLabel } from "../primitives";
import { Badge, Button, Card, Input, Select, type SelectOption, Text } from "../ui";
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
  const [payAmount, setPayAmount] = useState("");
  const [payFromAccountId, setPayFromAccountId] = useState("");
  const [approveCategory, setApproveCategory] = useState("Food");
  const [settleAmount, setSettleAmount] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const assetAccounts = accounts.filter((a) => a.payload.type === "ASSET");
  const defaultPayAccountId = assetAccounts[0]?.id ?? accounts[0]?.id ?? "";

  useEffect(() => {
    setConfirmAction(null);
    setActionError(null);
    setPayFromAccountId(defaultPayAccountId);

    if (target?.kind === "credit_card") {
      const due =
        target.item.payload.current_billed_paise + target.item.payload.current_unbilled_paise;
      setPayAmount(due > 0 ? paiseToRupeeInput(due) : "");
    } else if (target?.kind === "loan") {
      setPayAmount(paiseToRupeeInput(target.item.payload.emi_amount_paise));
    } else {
      setPayAmount("");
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
      setSettleAmount(remaining > 0 ? paiseToRupeeInput(remaining) : "");
    } else {
      setSettleAmount("");
    }
  }, [target, defaultPayAccountId]);

  if (!target) return null;

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const payAccountOptions: SelectOption<string>[] = (
    assetAccounts.length > 0 ? assetAccounts : accounts
  ).map((a) => ({ value: a.id, label: a.payload.name }));

  let headerTitle = "Details";
  if (target.kind === "account") headerTitle = target.item.payload.name;
  else if (target.kind === "transaction") headerTitle = target.item.merchantOrNote;
  else if (target.kind === "budget") headerTitle = target.item.payload.category;
  else if (target.kind === "credit_card") {
    headerTitle = accountMap.get(target.item.payload.account_id)?.payload.name ?? "Credit Card";
  } else if (target.kind === "loan") {
    headerTitle = accountMap.get(target.item.payload.account_id)?.payload.name ?? "Loan / EMI";
  } else if (target.kind === "subscription") {
    headerTitle = target.item.payload.name;
  } else if (target.kind === "rule") {
    headerTitle = target.item.payload.name;
  } else if (target.kind === "iou") {
    headerTitle = target.item.payload.person_name;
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

  const handlePayment = async () => {
    setActionError(null);
    const amountPaise = parseRupeesToPaise(payAmount);
    if (!amountPaise || amountPaise <= 0) {
      setActionError("Enter a valid positive payment amount.");
      return;
    }
    if (!payFromAccountId) {
      setActionError("Select a source account.");
      return;
    }

    let ok = false;
    if (target.kind === "credit_card") {
      ok = await recordCardPayment(target.item.id, payFromAccountId, amountPaise);
    } else if (target.kind === "loan") {
      ok = await recordLoanPayment(target.item.id, payFromAccountId, amountPaise);
    }
    if (ok) onClose();
  };

  return (
    <Modal
      visible={Boolean(target)}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.safe}>
        <NavHeader
          title={headerTitle}
          right={<Button label="Done" variant="ghost" size="sm" onPress={onClose} />}
        />
        <ScrollView contentContainerStyle={styles.body}>
          {target.kind === "account" ? (
            <>
              <View style={styles.badges}>
                <Badge label={target.item.payload.type} inverted />
                <Badge label={target.item.payload.sub_type} />
                <Badge label={target.item.payload.currency} />
              </View>
              <Card>
                <Row
                  label="Current Balance"
                  value={formatPaise(target.item.payload.balance_paise)}
                  mono
                />
                {target.item.payload.credit_limit_paise !== null ? (
                  <Row
                    label="Credit Limit"
                    value={formatPaise(target.item.payload.credit_limit_paise)}
                    mono
                  />
                ) : null}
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
              </Card>
            </>
          ) : null}

          {target.kind === "transaction" ? (
            <>
              <View style={styles.badges}>
                <Badge label={target.item.entryType} inverted />
                <Badge label={target.item.status} />
                <Badge label={target.item.category} />
              </View>
              <Card>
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
              </Card>

              <SectionLabel label="Double-Entry Legs" />
              <Card>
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
              </Card>

              {target.item.status === "PENDING" ? (
                <>
                  <SectionLabel label="Triage & Approve" />
                  <Card>
                    <Select
                      label="Category"
                      value={approveCategory}
                      options={
                        target.item.entryType === "INCOME" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
                      }
                      onChange={setApproveCategory}
                    />
                    <Button
                      label={saving ? "Posting..." : "Approve & Post"}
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
                  </Card>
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
              <Card>
                <Row
                  label="Budget Limit"
                  value={formatPaise(target.item.payload.amount_paise)}
                  mono
                />
                <Row
                  label="Spent"
                  value={formatPaise(budgetStatuses[target.item.id]?.spent_paise ?? 0)}
                  mono
                />
                <Row
                  label="Remaining"
                  value={formatPaise(
                    budgetStatuses[target.item.id]?.remaining_paise ??
                      target.item.payload.amount_paise,
                  )}
                  mono
                />
                <Row
                  label="Used"
                  value={`${(budgetStatuses[target.item.id]?.percentage_used ?? 0).toFixed(0)}%`}
                  mono
                />
                <Row
                  label="Daily Safe-to-Spend"
                  value={formatPaise(
                    budgetStatuses[target.item.id]?.safe_to_spend_daily_paise ?? 0,
                  )}
                  mono
                />
              </Card>
            </>
          ) : null}

          {target.kind === "credit_card" ? (
            <>
              <View style={styles.badges}>
                <Badge label="Credit Card" inverted />
                <Badge
                  label={`${(cardStatuses[target.item.id]?.utilization_pct ?? 0).toFixed(0)}% Used`}
                />
              </View>
              <Card>
                <Row
                  label="Billed Amount"
                  value={formatPaise(target.item.payload.current_billed_paise)}
                  mono
                />
                <Row
                  label="Unbilled Amount"
                  value={formatPaise(target.item.payload.current_unbilled_paise)}
                  mono
                />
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
                {cardStatuses[target.item.id] ? (
                  <Row
                    label="Days Until Due"
                    value={`${cardStatuses[target.item.id]!.days_until_due} days`}
                    mono
                  />
                ) : null}
                {target.item.payload.reward_program ? (
                  <Row label="Rewards" value={target.item.payload.reward_program} />
                ) : null}
              </Card>

              <SectionLabel label="Record Card Payment" />
              <Card>
                {payAccountOptions.length > 0 ? (
                  <Select
                    label="Pay From Account"
                    value={payFromAccountId}
                    options={payAccountOptions}
                    onChange={setPayFromAccountId}
                  />
                ) : null}
                <Input
                  label="Payment Amount (₹)"
                  value={payAmount}
                  onChangeText={setPayAmount}
                  keyboardType="numeric"
                  mono
                  placeholder="5000"
                />
                <Button
                  label={saving ? "Recording..." : "Record Payment"}
                  loading={saving}
                  disabled={saving || payAccountOptions.length === 0}
                  onPress={() => void handlePayment()}
                />
              </Card>
            </>
          ) : null}

          {target.kind === "loan" ? (
            <>
              <View style={styles.badges}>
                <Badge label="Loan / EMI" inverted />
                <Badge
                  label={`${(loanStatuses[target.item.id]?.progress_pct ?? 0).toFixed(0)}% Paid`}
                />
              </View>
              <Card>
                <Row
                  label="Remaining Principal"
                  value={formatPaise(target.item.payload.remaining_principal_paise)}
                  mono
                />
                <Row
                  label="Original Principal"
                  value={formatPaise(target.item.payload.original_principal_paise)}
                  mono
                />
                <Row
                  label="EMI Amount"
                  value={formatPaise(target.item.payload.emi_amount_paise)}
                  mono
                />
                <Row
                  label="Interest Rate"
                  value={`${(target.item.payload.interest_rate_annual_bps / 100).toFixed(2)}% p.a.`}
                  mono
                />
                <Row
                  label="Remaining Tenure"
                  value={`${target.item.payload.remaining_tenure_months} months`}
                  mono
                />
                <Row
                  label="Next Due Date"
                  value={formatShortDate(target.item.payload.next_due_at_ms)}
                />
              </Card>

              <SectionLabel label="Record EMI Payment" />
              <Card>
                {payAccountOptions.length > 0 ? (
                  <Select
                    label="Pay From Account"
                    value={payFromAccountId}
                    options={payAccountOptions}
                    onChange={setPayFromAccountId}
                  />
                ) : null}
                <Input
                  label="Payment Amount (₹)"
                  value={payAmount}
                  onChangeText={setPayAmount}
                  keyboardType="numeric"
                  mono
                  placeholder="23000"
                />
                <Button
                  label={saving ? "Recording..." : "Record EMI Payment"}
                  loading={saving}
                  disabled={saving || payAccountOptions.length === 0}
                  onPress={() => void handlePayment()}
                />
              </Card>
            </>
          ) : null}

          {target.kind === "subscription" ? (
            <>
              <View style={styles.badges}>
                <Badge label={target.item.payload.frequency} inverted />
                <Badge label={target.item.payload.is_paused ? "Paused" : "Active"} />
              </View>
              <Card>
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
              </Card>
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
              <Card>
                {target.item.payload.match_merchant_contains ? (
                  <Row
                    label="Merchant Contains"
                    value={target.item.payload.match_merchant_contains}
                  />
                ) : null}
                {target.item.payload.match_note_contains ? (
                  <Row label="Note Contains" value={target.item.payload.match_note_contains} />
                ) : null}
                <Row label="Set Category" value={target.item.payload.set_category ?? "None"} />
                {target.item.payload.set_tags.length > 0 ? (
                  <Row label="Set Tags" value={target.item.payload.set_tags.join(", ")} />
                ) : null}
              </Card>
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
              <Card>
                <Row
                  label="Total Amount"
                  value={formatPaise(target.item.payload.total_amount_paise)}
                  mono
                />
                <Row
                  label="Settled"
                  value={formatPaise(target.item.payload.settled_amount_paise)}
                  mono
                />
                <Row
                  label="Remaining"
                  value={formatPaise(
                    Math.max(
                      0,
                      target.item.payload.total_amount_paise -
                        target.item.payload.settled_amount_paise,
                    ),
                  )}
                  mono
                />
                {target.item.payload.due_at_ms ? (
                  <Row label="Due Date" value={formatShortDate(target.item.payload.due_at_ms)} />
                ) : null}
                {target.item.payload.note ? (
                  <Row label="Note" value={target.item.payload.note} />
                ) : null}
              </Card>
              {target.item.payload.status !== "SETTLED" ? (
                <>
                  <SectionLabel label="Record Settlement" />
                  <Card>
                    <Input
                      label="Settlement Amount (₹)"
                      value={settleAmount}
                      onChangeText={setSettleAmount}
                      keyboardType="numeric"
                      mono
                      placeholder="500"
                    />
                    <Button
                      label={saving ? "Recording..." : "Record Settlement"}
                      loading={saving}
                      disabled={saving}
                      onPress={() => {
                        setActionError(null);
                        const amt = parseRupeesToPaise(settleAmount);
                        if (!amt || amt <= 0) {
                          setActionError("Enter a valid positive settlement amount.");
                          return;
                        }
                        void settleIou(target.item.id, amt).then((ok) => {
                          if (ok) onClose();
                        });
                      }}
                    />
                  </Card>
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
            {target.kind !== "transaction" ? (
              <Button label="Edit" variant="outline" onPress={() => onEdit(target)} />
            ) : null}
            {confirmAction ? (
              <Card>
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
                  <Button label="Cancel" variant="outline" onPress={() => setConfirmAction(null)} />
                  <Button
                    label={saving ? "Working..." : "Confirm"}
                    loading={saving}
                    onPress={() => void handleDeleteOrVoid(confirmAction)}
                  />
                </View>
              </Card>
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
                  variant="ghost"
                  onPress={() => setConfirmAction("delete")}
                />
              </>
            ) : (
              <Button label="Delete" variant="ghost" onPress={() => setConfirmAction("delete")} />
            )}
          </View>
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BW.bg },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  actions: { gap: 10, marginTop: 4 },
  confirmRow: { flexDirection: "row", gap: 10 },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 10,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
});

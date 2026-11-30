import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { type SplitExpenseInput, type SplitMode, simplifySplitDebts } from "@spine/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import {
  type SplitwiseAddPersonValues,
  type SplitwiseExpenseValues,
  splitwiseAddPersonSchema,
  splitwiseExpenseSchema,
} from "../../schemas/finance-schemas";
import { useFinanceStore } from "../../state/finance-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import {
  ListGroup,
  ListRow,
  ModalSafeArea,
  NavHeader,
  Row,
  SectionLabel,
  SegmentedControl,
} from "../primitives";
import { Badge, Button, Card, Input, Select, type SelectOption, Text } from "../ui";
import { formatPaise, parseRupeesToPaise } from "./finance-metadata";

const SPLIT_MODE_OPTIONS: readonly { value: SplitMode; label: string }[] = [
  { value: "EQUAL", label: "Equal" },
  { value: "EXACT", label: "Exact ₹" },
  { value: "PERCENT", label: "%" },
];

export function FinanceSplitwiseModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const createIou = useFinanceStore((s) => s.createIou);
  const saving = useFinanceStore((s) => s.saving);

  const [participants, setParticipants] = useState<string[]>(["You"]);
  const [expenses, setExpenses] = useState<SplitExpenseInput[]>([]);

  const personForm = useForm<SplitwiseAddPersonValues>({
    resolver: zodResolver(splitwiseAddPersonSchema),
    defaultValues: { newPersonName: "" },
    mode: "onSubmit",
  });

  const expenseForm = useForm<SplitwiseExpenseValues>({
    resolver: zodResolver(splitwiseExpenseSchema),
    defaultValues: {
      expTitle: "",
      expAmount: "",
      expPaidBy: "You",
      expMode: "EQUAL",
      selectedParticipants: ["You"],
      customValues: {},
    },
    mode: "onTouched",
  });

  const expMode = expenseForm.watch("expMode");
  const selectedParticipants = expenseForm.watch("selectedParticipants");
  const customValues = expenseForm.watch("customValues");

  const resetToDefault = useCallback(() => {
    setParticipants(["You"]);
    setExpenses([]);
    personForm.reset({ newPersonName: "" });
    expenseForm.reset({
      expTitle: "",
      expAmount: "",
      expPaidBy: "You",
      expMode: "EQUAL",
      selectedParticipants: ["You"],
      customValues: {},
    });
  }, [personForm, expenseForm]);

  useEffect(() => {
    if (visible) {
      resetToDefault();
    }
  }, [visible, resetToDefault]);

  const handleClose = () => {
    resetToDefault();
    onClose();
  };

  const handleAddPerson = (values: SplitwiseAddPersonValues) => {
    const trimmed = values.newPersonName.trim();
    if (participants.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      personForm.setError("newPersonName", { message: `${trimmed} is already added.` });
      return;
    }
    setParticipants((prev) => [...prev, trimmed]);
    expenseForm.setValue("selectedParticipants", [...selectedParticipants, trimmed], {
      shouldValidate: true,
    });
    personForm.reset({ newPersonName: "" });
  };

  const handleRemovePerson = (person: string) => {
    if (person === "You") return;
    const used = expenses.some((e) => e.paid_by === person || e.participants.includes(person));
    if (used) {
      personForm.setError("newPersonName", {
        message: `Remove "${person}" from expenses before removing them.`,
      });
      return;
    }
    const next = participants.filter((p) => p !== person);
    setParticipants(next);
    expenseForm.setValue(
      "selectedParticipants",
      selectedParticipants.filter((p) => p !== person),
      { shouldValidate: true },
    );
    if (expenseForm.getValues("expPaidBy") === person) {
      expenseForm.setValue("expPaidBy", "You");
    }
  };

  const summary = useMemo(
    () => simplifySplitDebts(participants, expenses),
    [participants, expenses],
  );

  const myTransfers = useMemo(
    () => summary.transfers.filter((t) => t.from === "You" || t.to === "You"),
    [summary.transfers],
  );

  const handleSaveMyIous = async () => {
    for (const t of myTransfers) {
      if (t.to === "You") {
        await createIou({
          person_name: t.from,
          direction: "LENT",
          total_amount_paise: t.amount_paise,
          note: "From Split Bill",
        });
      } else if (t.from === "You") {
        await createIou({
          person_name: t.to,
          direction: "BORROWED",
          total_amount_paise: t.amount_paise,
          note: "From Split Bill",
        });
      }
    }
    handleClose();
  };

  const payerOptions: SelectOption<string>[] = participants.map((p) => ({
    value: p,
    label: p,
  }));

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <ModalSafeArea style={styles.safe}>
        <NavHeader
          title="Split Bill"
          right={<Button label="Close" variant="ghost" size="sm" onPress={handleClose} />}
        />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text variant="muted">
            Add temporary people and split expenses like Splitwise. Closing resets everything back
            to default.
          </Text>

          <SectionLabel label="Temporary People" />
          <Card>
            <View style={styles.chipsWrap}>
              {participants.map((p) => (
                <View key={p} style={styles.chip}>
                  <RNText style={styles.chipText}>{p}</RNText>
                  {p !== "You" ? (
                    <Pressable onPress={() => handleRemovePerson(p)} hitSlop={8}>
                      <Ionicons name="close" size={14} color={palette.fgMuted} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
            <View style={styles.addPersonRow}>
              <View style={styles.flex}>
                <Controller
                  control={personForm.control}
                  name="newPersonName"
                  render={({ field }) => (
                    <Input
                      value={field.value}
                      onChangeText={field.onChange}
                      onBlur={field.onBlur}
                      placeholder="Add person (e.g. Rahul)"
                      error={personForm.formState.errors.newPersonName?.message}
                    />
                  )}
                />
              </View>
              <Button
                label="+ Add"
                size="sm"
                variant="outline"
                onPress={() => void personForm.handleSubmit(handleAddPerson)()}
              />
            </View>
          </Card>

          <SectionLabel label="Add Expense" />
          <Card>
            <Controller
              control={expenseForm.control}
              name="expTitle"
              render={({ field }) => (
                <Input
                  label="Description"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  placeholder="Dinner / Cab / Airbnb"
                  error={expenseForm.formState.errors.expTitle?.message}
                />
              )}
            />
            <Controller
              control={expenseForm.control}
              name="expAmount"
              render={({ field }) => (
                <Input
                  label="Amount (₹)"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  keyboardType="numeric"
                  mono
                  placeholder="1200"
                  error={expenseForm.formState.errors.expAmount?.message}
                />
              )}
            />
            <Controller
              control={expenseForm.control}
              name="expPaidBy"
              render={({ field }) => (
                <Select
                  label="Paid By"
                  value={field.value}
                  options={payerOptions}
                  onChange={field.onChange}
                  error={expenseForm.formState.errors.expPaidBy?.message}
                />
              )}
            />
            <Controller
              control={expenseForm.control}
              name="expMode"
              render={({ field }) => (
                <SegmentedControl
                  value={field.value}
                  onChange={field.onChange}
                  options={SPLIT_MODE_OPTIONS}
                />
              )}
            />

            <Text variant="caption">Split Between</Text>
            <View style={styles.chipsWrap}>
              {participants.map((p) => {
                const active = selectedParticipants.includes(p);
                return (
                  <Pressable
                    key={`sel-${p}`}
                    onPress={() => {
                      const next = active
                        ? selectedParticipants.filter((x) => x !== p)
                        : [...selectedParticipants, p];
                      expenseForm.setValue("selectedParticipants", next, { shouldValidate: true });
                    }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <RNText style={[styles.chipText, active && styles.chipTextActive]}>{p}</RNText>
                  </Pressable>
                );
              })}
            </View>
            {expenseForm.formState.errors.selectedParticipants?.message ? (
              <RNText style={styles.errorText}>
                {expenseForm.formState.errors.selectedParticipants.message}
              </RNText>
            ) : null}

            {expMode !== "EQUAL" && selectedParticipants.length > 0 ? (
              <View style={styles.customInputs}>
                {selectedParticipants.map((p) => (
                  <Input
                    key={`custom-${p}`}
                    label={`${p} (${expMode === "EXACT" ? "₹" : "%"})`}
                    value={customValues[p] ?? ""}
                    onChangeText={(val) =>
                      expenseForm.setValue(
                        "customValues",
                        { ...customValues, [p]: val },
                        { shouldValidate: true },
                      )
                    }
                    keyboardType="numeric"
                    mono
                    placeholder={expMode === "EXACT" ? "400" : "50"}
                  />
                ))}
              </View>
            ) : null}

            {expenseForm.formState.errors.customValues?.message ? (
              <View style={styles.errorBanner}>
                <RNText style={styles.errorText}>
                  {String(expenseForm.formState.errors.customValues.message)}
                </RNText>
              </View>
            ) : null}

            <Button
              label="+ Add Expense"
              onPress={() =>
                void expenseForm.handleSubmit((values) => {
                  const amountPaise = parseRupeesToPaise(values.expAmount);
                  if (!amountPaise || amountPaise <= 0) return;
                  let exactShares: Record<string, number> | undefined;
                  let percentShares: Record<string, number> | undefined;
                  if (values.expMode === "EXACT") {
                    exactShares = {};
                    for (const p of values.selectedParticipants) {
                      exactShares[p] = parseRupeesToPaise(values.customValues[p] ?? "0") ?? 0;
                    }
                  } else if (values.expMode === "PERCENT") {
                    percentShares = {};
                    for (const p of values.selectedParticipants) {
                      percentShares[p] = Number(values.customValues[p] ?? "0") || 0;
                    }
                  }
                  setExpenses((prev) => [
                    ...prev,
                    {
                      id: `exp-${Date.now()}-${prev.length}`,
                      title: values.expTitle.trim(),
                      amount_paise: amountPaise,
                      paid_by: values.expPaidBy,
                      participants: values.selectedParticipants,
                      mode: values.expMode,
                      exact_shares_paise: exactShares,
                      percent_shares: percentShares,
                    },
                  ]);
                  expenseForm.reset({
                    expTitle: "",
                    expAmount: "",
                    expPaidBy: values.expPaidBy,
                    expMode: "EQUAL",
                    selectedParticipants: participants,
                    customValues: {},
                  });
                })()
              }
            />
          </Card>

          {expenses.length > 0 ? (
            <>
              <SectionLabel label="Expenses" />
              <ListGroup>
                {expenses.map((e, idx) => (
                  <ListRow
                    key={e.id}
                    label={e.title}
                    subtitle={`Paid by ${e.paid_by} · ${e.mode} (${e.participants.length})`}
                    value={formatPaise(e.amount_paise)}
                    mono
                    isLast={idx === expenses.length - 1}
                    right={
                      <Pressable
                        onPress={() => setExpenses((prev) => prev.filter((x) => x.id !== e.id))}
                        hitSlop={8}
                      >
                        <Ionicons name="trash-outline" size={16} color={palette.fgMuted} />
                      </Pressable>
                    }
                  />
                ))}
              </ListGroup>
            </>
          ) : null}

          <SectionLabel label="Simplified Settlements" />
          <Card>
            <View style={styles.rowBetween}>
              <Text variant="subtitle">Total Spent</Text>
              <Badge label={formatPaise(summary.total_spent_paise)} inverted />
            </View>
            {summary.transfers.length === 0 ? (
              <Text variant="muted">All settled — no transfers needed.</Text>
            ) : (
              summary.transfers.map((t) => (
                <Row
                  key={`${t.from}-${t.to}`}
                  label={`${t.from} → ${t.to}`}
                  value={formatPaise(t.amount_paise)}
                  mono
                />
              ))
            )}
            {myTransfers.length > 0 ? (
              <Button
                label={saving ? "Saving..." : "Save My IOUs & Close"}
                variant="outline"
                loading={saving}
                disabled={saving}
                onPress={() => void handleSaveMyIous()}
              />
            ) : null}
          </Card>
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    safe: { flex: 1, backgroundColor: palette.bg },
    body: { padding: 20, gap: 14, paddingBottom: 40 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.surfaceAlt,
    },
    chipActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    chipText: { fontSize: 13, fontWeight: "600", color: palette.fg },
    chipTextActive: { color: palette.invertedFg },
    addPersonRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    customInputs: { gap: 10 },
    errorBanner: {
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      borderRadius: 10,
      padding: 10,
    },
    errorText: { fontSize: 13, color: palette.danger, fontWeight: "500" },
  });

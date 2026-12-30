import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { type SplitExpenseInput, type SplitMode, simplifySplitDebts } from "@spine/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import {
  type SplitwiseAddPersonValues,
  type SplitwiseExpenseValues,
  splitwiseAddPersonSchema,
  splitwiseExpenseSchema,
} from "../../schemas/finance-schemas";
import { useFinanceStore } from "../../state/finance-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import {
  BottomSheet,
  CellText,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  StatTile,
  type TableDensity,
} from "../hud";
import { SectionLabel, SegmentedControl } from "../primitives";
import { Badge, Button, Input, Select, type SelectOption, Text } from "../ui";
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
  const financeAccent = getModuleAccent("finance", palette.isDark);
  const createIou = useFinanceStore((s) => s.createIou);
  const saving = useFinanceStore((s) => s.saving);

  const [participants, setParticipants] = useState<string[]>(["You"]);
  const [expenses, setExpenses] = useState<SplitExpenseInput[]>([]);
  const [density, setDensity] = useState<TableDensity>("compact");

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

  const expenseColumns: DataColumn<SplitExpenseInput>[] = [
    {
      key: "title",
      label: "Expense",
      render: (e) => (
        <View style={{ gap: 2 }}>
          <CellText>{e.title}</CellText>
          <CellText muted>
            {e.paid_by} · {e.mode} ({e.participants.length})
          </CellText>
        </View>
      ),
    },
    {
      key: "amount",
      label: "Amount",
      width: 100,
      align: "right",
      render: (e) => <CellText mono>{formatPaise(e.amount_paise)}</CellText>,
    },
    {
      key: "remove",
      label: "",
      width: 34,
      align: "center",
      render: (e) => (
        <Pressable
          onPress={() => setExpenses((prev) => prev.filter((x) => x.id !== e.id))}
          hitSlop={8}
        >
          <Ionicons name="trash-outline" size={16} color={palette.danger} />
        </Pressable>
      ),
    },
  ];

  const transferColumns: DataColumn<(typeof summary.transfers)[number]>[] = [
    {
      key: "route",
      label: "Settlement",
      render: (t) => <CellText>{`${t.from} → ${t.to}`}</CellText>,
    },
    {
      key: "amount",
      label: "Amount",
      width: 110,
      align: "right",
      render: (t) => (
        <CellText mono color={t.to === "You" ? financeAccent.fg : palette.fg}>
          {formatPaise(t.amount_paise)}
        </CellText>
      ),
    },
  ];

  return (
    <BottomSheet
      visible={visible}
      title="Split Bill"
      subtitle="Add temporary people and split expenses. Closing resets everything."
      onClose={handleClose}
      tall
      footer={
        myTransfers.length > 0 ? (
          <Button
            label={saving ? "Saving..." : "Save My IOUs & Close"}
            variant="accent"
            loading={saving}
            disabled={saving}
            onPress={() => void handleSaveMyIous()}
          />
        ) : (
          <Button label="Done" variant="accent" onPress={handleClose} />
        )
      }
    >
      <View style={styles.statsRow}>
        <StatTile label="People" value={String(participants.length)} icon="people-outline" />
        <StatTile
          label="Total Spent"
          value={formatPaise(summary.total_spent_paise)}
          color={financeAccent.fg}
        />
        <StatTile label="Transfers" value={String(summary.transfers.length)} />
      </View>

      <SectionLabel label="Temporary People" />
      <HudCard accent={financeAccent.fg}>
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
      </HudCard>

      <SectionLabel label="Add Expense" />
      <HudCard>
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
                style={[
                  styles.chip,
                  active && {
                    backgroundColor: financeAccent.fg,
                    borderColor: financeAccent.fg,
                  },
                ]}
              >
                <RNText style={[styles.chipText, active && { color: palette.accentFg }]}>
                  {p}
                </RNText>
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
          variant="outline"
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
      </HudCard>

      {expenses.length > 0 ? (
        <DataTable
          title="Expenses"
          rows={expenses}
          columns={expenseColumns}
          rowKey={(e) => e.id}
          density={density}
          onDensityChange={setDensity}
        />
      ) : (
        <HudEmpty
          icon="receipt-outline"
          title="No split expenses yet"
          hint="Add an expense above to calculate simplified settlements."
        />
      )}

      <SectionLabel label="Simplified Settlements" />
      <DataTable
        title="Transfers"
        rows={summary.transfers}
        columns={transferColumns}
        rowKey={(t) => `${t.from}-${t.to}`}
        density={density}
        emptyLabel="All settled — no transfers needed."
      />
      <View style={styles.totalRow}>
        <Text variant="muted">Total Spent</Text>
        <Badge label={formatPaise(summary.total_spent_paise)} inverted />
      </View>
    </BottomSheet>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    statsRow: { flexDirection: "row", gap: 8 },
    totalRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 4,
      ...TABULAR_NUMS,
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
    chipText: { fontSize: 13, fontWeight: "600", color: palette.fg },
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

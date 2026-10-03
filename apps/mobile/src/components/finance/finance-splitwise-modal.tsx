import { Ionicons } from "@expo/vector-icons";
import { type SplitExpenseInput, type SplitMode, simplifySplitDebts } from "@spine/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { useFinanceStore } from "../../state/finance-store";
import { BW } from "../../theme/bw";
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
  const createIou = useFinanceStore((s) => s.createIou);
  const saving = useFinanceStore((s) => s.saving);

  const [participants, setParticipants] = useState<string[]>(["You"]);
  const [newPersonName, setNewPersonName] = useState("");
  const [expenses, setExpenses] = useState<SplitExpenseInput[]>([]);

  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expPaidBy, setExpPaidBy] = useState("You");
  const [expMode, setExpMode] = useState<SplitMode>("EQUAL");
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>(["You"]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const resetToDefault = useCallback(() => {
    setParticipants(["You"]);
    setNewPersonName("");
    setExpenses([]);
    setExpTitle("");
    setExpAmount("");
    setExpPaidBy("You");
    setExpMode("EQUAL");
    setSelectedParticipants(["You"]);
    setCustomValues({});
    setFormError(null);
  }, []);

  useEffect(() => {
    if (visible) {
      resetToDefault();
    }
  }, [visible, resetToDefault]);

  const handleClose = () => {
    resetToDefault();
    onClose();
  };

  const handleAddPerson = () => {
    setFormError(null);
    const trimmed = newPersonName.trim();
    if (!trimmed) return;
    if (participants.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setFormError(`"${trimmed}" is already in the split.`);
      return;
    }
    setParticipants((prev) => [...prev, trimmed]);
    setSelectedParticipants((prev) => [...prev, trimmed]);
    setNewPersonName("");
  };

  const handleRemovePerson = (person: string) => {
    if (person === "You") return;
    const used = expenses.some((e) => e.paid_by === person || e.participants.includes(person));
    if (used) {
      setFormError(`Remove "${person}" from expenses before removing them.`);
      return;
    }
    const next = participants.filter((p) => p !== person);
    setParticipants(next);
    setSelectedParticipants((prev) => prev.filter((p) => p !== person));
    if (expPaidBy === person) setExpPaidBy("You");
  };

  const toggleExpenseParticipant = (person: string) => {
    setSelectedParticipants((prev) =>
      prev.includes(person) ? prev.filter((p) => p !== person) : [...prev, person],
    );
  };

  const handleAddExpense = () => {
    setFormError(null);
    const amountPaise = parseRupeesToPaise(expAmount);
    if (!amountPaise || amountPaise <= 0) {
      setFormError("Enter a valid positive amount.");
      return;
    }
    if (selectedParticipants.length === 0) {
      setFormError("Select at least one person to split this expense.");
      return;
    }

    const title = expTitle.trim() || "Shared Expense";
    let exactShares: Record<string, number> | undefined;
    let percentShares: Record<string, number> | undefined;

    if (expMode === "EXACT") {
      exactShares = {};
      let sum = 0;
      for (const p of selectedParticipants) {
        const val = parseRupeesToPaise(customValues[p] ?? "0") ?? 0;
        exactShares[p] = val;
        sum += val;
      }
      if (sum !== amountPaise) {
        setFormError(`Exact shares (${formatPaise(sum)}) must equal ${formatPaise(amountPaise)}.`);
        return;
      }
    } else if (expMode === "PERCENT") {
      percentShares = {};
      let sum = 0;
      for (const p of selectedParticipants) {
        const pct = Number.parseFloat(customValues[p] ?? "0") || 0;
        percentShares[p] = pct;
        sum += pct;
      }
      if (Math.abs(sum - 100) > 0.01) {
        setFormError(`Percentages must add up to 100% (currently ${sum.toFixed(1)}%).`);
        return;
      }
    }

    const nextExp: SplitExpenseInput = {
      id: `split-${Date.now()}-${expenses.length}`,
      title,
      amount_paise: amountPaise,
      paid_by: expPaidBy,
      mode: expMode,
      participants: [...selectedParticipants],
      exact_shares_paise: exactShares,
      percent_shares: percentShares,
    };

    setExpenses((prev) => [...prev, nextExp]);
    setExpTitle("");
    setExpAmount("");
    setCustomValues({});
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
                      <Ionicons name="close" size={14} color={BW.fgMuted} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
            <View style={styles.addPersonRow}>
              <View style={styles.flex}>
                <Input
                  value={newPersonName}
                  onChangeText={setNewPersonName}
                  placeholder="Add person (e.g. Rahul)"
                />
              </View>
              <Button label="+ Add" size="sm" variant="outline" onPress={handleAddPerson} />
            </View>
          </Card>

          <SectionLabel label="Add Expense" />
          <Card>
            <Input
              label="Description"
              value={expTitle}
              onChangeText={setExpTitle}
              placeholder="Dinner / Cab / Airbnb"
            />
            <Input
              label="Amount (₹)"
              value={expAmount}
              onChangeText={setExpAmount}
              keyboardType="numeric"
              mono
              placeholder="1200"
            />
            <Select
              label="Paid By"
              value={expPaidBy}
              options={payerOptions}
              onChange={setExpPaidBy}
            />
            <SegmentedControl value={expMode} onChange={setExpMode} options={SPLIT_MODE_OPTIONS} />

            <Text variant="caption">Split Between</Text>
            <View style={styles.chipsWrap}>
              {participants.map((p) => {
                const active = selectedParticipants.includes(p);
                return (
                  <Pressable
                    key={`sel-${p}`}
                    onPress={() => toggleExpenseParticipant(p)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <RNText style={[styles.chipText, active && styles.chipTextActive]}>{p}</RNText>
                  </Pressable>
                );
              })}
            </View>

            {expMode !== "EQUAL" && selectedParticipants.length > 0 ? (
              <View style={styles.customInputs}>
                {selectedParticipants.map((p) => (
                  <Input
                    key={`custom-${p}`}
                    label={`${p} (${expMode === "EXACT" ? "₹" : "%"})`}
                    value={customValues[p] ?? ""}
                    onChangeText={(val) => setCustomValues((prev) => ({ ...prev, [p]: val }))}
                    keyboardType="numeric"
                    mono
                    placeholder={expMode === "EXACT" ? "400" : "50"}
                  />
                ))}
              </View>
            ) : null}

            {formError ? (
              <View style={styles.errorBanner}>
                <RNText style={styles.errorText}>{formError}</RNText>
              </View>
            ) : null}

            <Button label="+ Add Expense" onPress={handleAddExpense} />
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
                        <Ionicons name="trash-outline" size={16} color={BW.fgMuted} />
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: BW.bg },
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
    borderColor: BW.borderStrong,
    backgroundColor: BW.surfaceAlt,
  },
  chipActive: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  chipText: { fontSize: 13, fontWeight: "600", color: BW.fg },
  chipTextActive: { color: BW.invertedFg },
  addPersonRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  customInputs: { gap: 10 },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 10,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
});

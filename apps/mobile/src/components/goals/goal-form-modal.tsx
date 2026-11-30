import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  type CreateGoalInput,
  type LocalEntityRecord,
  addDays,
  getGoalPayload,
  getProjectPayload,
  toDateString,
} from "@spine/core";
import type { GoalAutoSource, GoalMode } from "@spine/types";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { z } from "zod";
import { useFinanceStore } from "../../state/finance-store";
import { useHabitsStore } from "../../state/habits-store";
import { useTasksStore } from "../../state/tasks-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea, NavHeader, SwitchRow } from "../primitives";
import { Button, DatePicker, Input, MarkdownEditor, Select, type SelectOption } from "../ui";

const GoalFormSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  why_md: z.string().max(4000),
  mode: z.enum(["MILESTONE", "NUMERIC", "HABIT_LINKED"]),
  category: z.string().trim().min(1).max(40),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  current_value_str: z.string(),
  target_value_str: z.string(),
  unit: z.string().max(24),
  is_currency_paise: z.boolean(),
  auto_source: z.enum(["NONE", "TASKS_PROJECT", "HABIT", "FINANCE_NET_WORTH", "FINANCE_ACCOUNT"]),
  linked_entity_id: z.string(),
});

type GoalFormValues = z.infer<typeof GoalFormSchema>;

const MODE_OPTIONS: readonly SelectOption<GoalMode>[] = [
  { value: "MILESTONE", label: "Milestone Checklist" },
  { value: "NUMERIC", label: "Numeric / Metric" },
  { value: "HABIT_LINKED", label: "Habit-Linked" },
];

const CATEGORY_OPTIONS: readonly SelectOption<string>[] = [
  { value: "Personal", label: "Personal" },
  { value: "Career", label: "Career" },
  { value: "Engineering", label: "Engineering" },
  { value: "Finance", label: "Finance" },
  { value: "Health", label: "Health" },
  { value: "Discipline", label: "Discipline" },
];

const AUTO_SOURCE_OPTIONS: readonly SelectOption<GoalAutoSource>[] = [
  { value: "NONE", label: "Manual Tracking" },
  { value: "TASKS_PROJECT", label: "Tasks Project (% Done)" },
  { value: "HABIT", label: "Habit Check-ins" },
  { value: "FINANCE_NET_WORTH", label: "Finance Net Worth (INR)" },
  { value: "FINANCE_ACCOUNT", label: "Finance Account Balance (INR)" },
];

export function GoalFormModal({
  visible,
  editingGoal,
  saving,
  onClose,
  onSave,
}: {
  visible: boolean;
  editingGoal?: LocalEntityRecord | null;
  saving?: boolean;
  onClose: () => void;
  onSave: (input: CreateGoalInput) => Promise<void>;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const projects = useTasksStore((s) => s.projects);
  const habits = useHabitsStore((s) => s.allHabits);
  const accounts = useFinanceStore((s) => s.accounts);

  const [antiGoals, setAntiGoals] = useState<string[]>([]);
  const [antiInput, setAntiInput] = useState("");
  const [milestones, setMilestones] = useState<
    Array<{ id?: string; title: string; completed?: boolean }>
  >([]);
  const [milestoneInput, setMilestoneInput] = useState("");

  const today = toDateString();
  const defaultTarget = addDays(today, 90);

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<GoalFormValues>({
    resolver: zodResolver(GoalFormSchema),
    defaultValues: {
      title: "",
      why_md: "",
      mode: "MILESTONE",
      category: "Personal",
      start_date: today,
      target_date: defaultTarget,
      current_value_str: "0",
      target_value_str: "100",
      unit: "%",
      is_currency_paise: false,
      auto_source: "NONE",
      linked_entity_id: "",
    },
  });

  useEffect(() => {
    if (!visible) return;
    if (editingGoal) {
      const p = getGoalPayload(editingGoal);
      const divisor = p.is_currency_paise ? 100 : 1;
      reset({
        title: p.title,
        why_md: p.why_md ?? "",
        mode: p.mode,
        category: p.category,
        start_date: p.start_date,
        target_date: p.target_date,
        current_value_str: String(Math.round(p.current_value / divisor)),
        target_value_str: String(Math.round(p.target_value / divisor)),
        unit: p.unit,
        is_currency_paise: p.is_currency_paise,
        auto_source: p.auto_source,
        linked_entity_id: p.linked_entity_id ?? "",
      });
      setAntiGoals(p.anti_goals);
      setMilestones(p.milestones);
    } else {
      reset({
        title: "",
        why_md: "",
        mode: "MILESTONE",
        category: "Personal",
        start_date: today,
        target_date: defaultTarget,
        current_value_str: "0",
        target_value_str: "100",
        unit: "%",
        is_currency_paise: false,
        auto_source: "NONE",
        linked_entity_id: "",
      });
      setAntiGoals([]);
      setMilestones([]);
    }
    setAntiInput("");
    setMilestoneInput("");
  }, [visible, editingGoal, today, defaultTarget, reset]);

  const mode = watch("mode");
  const autoSource = watch("auto_source");
  const isCurrency = watch("is_currency_paise");

  const linkedEntityOptions: SelectOption<string>[] =
    autoSource === "TASKS_PROJECT"
      ? projects.map((pr) => ({
          value: pr.record.id,
          label: getProjectPayload(pr.record).title,
        }))
      : autoSource === "HABIT"
        ? habits.map((h) => ({ value: h.record.id, label: h.payload.title }))
        : autoSource === "FINANCE_ACCOUNT"
          ? accounts.map((a) => ({ value: a.id, label: a.payload.name }))
          : [];

  const onSubmit = handleSubmit(async (values) => {
    const multiplier = values.is_currency_paise ? 100 : 1;
    const rawCurrent = Number(values.current_value_str) || 0;
    const rawTarget = Math.max(1, Number(values.target_value_str) || 100);
    await onSave({
      title: values.title.trim(),
      why_md: values.why_md.trim() || null,
      anti_goals: antiGoals,
      mode: values.mode,
      category: values.category,
      start_date: values.start_date,
      target_date: values.target_date,
      milestones: values.mode === "MILESTONE" ? milestones : [],
      current_value: Math.round(rawCurrent * multiplier),
      target_value: Math.round(rawTarget * multiplier),
      unit: values.is_currency_paise ? "INR" : values.unit.trim() || "%",
      is_currency_paise: values.is_currency_paise,
      auto_source: values.auto_source,
      linked_entity_id: values.linked_entity_id || null,
    });
    onClose();
  });

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.root}>
        <NavHeader title={editingGoal ? "Edit Goal" : "New Goal"} onBack={onClose} />
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Controller
              control={control}
              name="title"
              render={({ field: { value, onChange } }) => (
                <Input
                  label="Goal Title"
                  value={value}
                  onChangeText={onChange}
                  placeholder="Ship v1, Build emergency runway..."
                  error={errors.title?.message}
                />
              )}
            />

            <View style={styles.row}>
              <View style={styles.half}>
                <Controller
                  control={control}
                  name="mode"
                  render={({ field: { value, onChange } }) => (
                    <Select label="Mode" value={value} onChange={onChange} options={MODE_OPTIONS} />
                  )}
                />
              </View>
              <View style={styles.half}>
                <Controller
                  control={control}
                  name="category"
                  render={({ field: { value, onChange } }) => (
                    <Select
                      label="Category"
                      value={value}
                      onChange={onChange}
                      options={CATEGORY_OPTIONS}
                    />
                  )}
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={styles.half}>
                <Controller
                  control={control}
                  name="start_date"
                  render={({ field: { value, onChange } }) => (
                    <DatePicker
                      label="Start Date"
                      value={value}
                      onChange={(d) => onChange(d ?? today)}
                    />
                  )}
                />
              </View>
              <View style={styles.half}>
                <Controller
                  control={control}
                  name="target_date"
                  render={({ field: { value, onChange } }) => (
                    <DatePicker
                      label="Target Date"
                      value={value}
                      onChange={(d) => onChange(d ?? defaultTarget)}
                    />
                  )}
                />
              </View>
            </View>

            <Controller
              control={control}
              name="auto_source"
              render={({ field: { value, onChange } }) => (
                <Select
                  label="Progress Source"
                  value={value}
                  onChange={(next) => {
                    onChange(next);
                    setValue("linked_entity_id", "");
                    if (next === "FINANCE_NET_WORTH" || next === "FINANCE_ACCOUNT") {
                      setValue("is_currency_paise", true);
                    }
                  }}
                  options={AUTO_SOURCE_OPTIONS}
                />
              )}
            />

            {linkedEntityOptions.length > 0 ? (
              <Controller
                control={control}
                name="linked_entity_id"
                render={({ field: { value, onChange } }) => (
                  <Select
                    label="Linked Item"
                    value={value}
                    onChange={onChange}
                    options={linkedEntityOptions}
                    placeholder="Select item to sync..."
                  />
                )}
              />
            ) : null}

            {mode === "MILESTONE" ? (
              <View style={styles.sectionBox}>
                <RNText style={styles.sectionLabel}>Milestones</RNText>
                <View style={styles.inlineAddRow}>
                  <View style={styles.flex}>
                    <Input
                      value={milestoneInput}
                      onChangeText={setMilestoneInput}
                      placeholder="Add milestone..."
                    />
                  </View>
                  <Button
                    label="Add"
                    size="sm"
                    onPress={() => {
                      const trimmed = milestoneInput.trim();
                      if (!trimmed) return;
                      setMilestones((prev) => [...prev, { title: trimmed, completed: false }]);
                      setMilestoneInput("");
                    }}
                  />
                </View>
                {milestones.map((m, idx) => (
                  <View key={m.id ?? `m-${idx}`} style={styles.chipRow}>
                    <RNText style={styles.chipText}>• {m.title}</RNText>
                    <Pressable
                      onPress={() => setMilestones((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Ionicons name="close-circle-outline" size={18} color={palette.fgMuted} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : (
              <>
                <Controller
                  control={control}
                  name="is_currency_paise"
                  render={({ field: { value, onChange } }) => (
                    <SwitchRow
                      bordered
                      label="INR Currency Target (₹)"
                      description="Stored as exact integer paise"
                      value={value}
                      onValueChange={onChange}
                    />
                  )}
                />
                <View style={styles.row}>
                  <View style={styles.half}>
                    <Controller
                      control={control}
                      name="current_value_str"
                      render={({ field: { value, onChange } }) => (
                        <Input
                          label={isCurrency ? "Current (₹)" : "Current"}
                          value={value}
                          onChangeText={onChange}
                          keyboardType="numeric"
                        />
                      )}
                    />
                  </View>
                  <View style={styles.half}>
                    <Controller
                      control={control}
                      name="target_value_str"
                      render={({ field: { value, onChange } }) => (
                        <Input
                          label={isCurrency ? "Target (₹)" : "Target"}
                          value={value}
                          onChangeText={onChange}
                          keyboardType="numeric"
                        />
                      )}
                    />
                  </View>
                </View>
                {!isCurrency ? (
                  <Controller
                    control={control}
                    name="unit"
                    render={({ field: { value, onChange } }) => (
                      <Input
                        label="Unit"
                        value={value}
                        onChangeText={onChange}
                        placeholder="sessions, kg, km..."
                      />
                    )}
                  />
                ) : null}
              </>
            )}

            <Controller
              control={control}
              name="why_md"
              render={({ field: { value, onChange } }) => (
                <MarkdownEditor
                  label="Why This Matters"
                  value={value}
                  onChangeText={onChange}
                  placeholder="Why are you pursuing this goal?"
                />
              )}
            />

            <View style={styles.sectionBox}>
              <RNText style={styles.sectionLabel}>Anti-Goals (What you won't sacrifice)</RNText>
              <View style={styles.inlineAddRow}>
                <View style={styles.flex}>
                  <Input
                    value={antiInput}
                    onChangeText={setAntiInput}
                    placeholder="e.g. Never sacrifice sleep..."
                  />
                </View>
                <Button
                  label="Add"
                  size="sm"
                  onPress={() => {
                    const trimmed = antiInput.trim();
                    if (!trimmed) return;
                    setAntiGoals((prev) => [...prev, trimmed]);
                    setAntiInput("");
                  }}
                />
              </View>
              {antiGoals.map((ag, idx) => (
                <View key={`ag-${ag}`} style={styles.chipRow}>
                  <RNText style={styles.chipText}>✕ {ag}</RNText>
                  <Pressable
                    onPress={() => setAntiGoals((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Ionicons name="close-circle-outline" size={18} color={palette.fgMuted} />
                  </Pressable>
                </View>
              ))}
            </View>

            <Button
              label={saving ? "Saving..." : editingGoal ? "Save Changes" : "Create Goal"}
              loading={saving}
              onPress={() => void onSubmit()}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    root: { flex: 1, backgroundColor: palette.bg },
    content: { padding: 16, gap: 14, paddingBottom: 40 },
    row: { flexDirection: "row", gap: 10 },
    half: { flex: 1 },
    switchCard: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      backgroundColor: palette.surface,
      paddingHorizontal: 14,
    },
    sectionBox: {
      gap: 8,
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    sectionLabel: { fontSize: 12.5, fontWeight: "600", color: palette.fgMuted },
    inlineAddRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    chipRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 4,
    },
    chipText: { flex: 1, fontSize: 13.5, color: palette.fg },
  });

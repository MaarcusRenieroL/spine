import { Ionicons } from "@expo/vector-icons";
import type { CreateHabitInput, HabitWithStats } from "@spine/core";
import type {
  HabitFrequencyType,
  HabitMeasurementType,
  HabitRoutineSlot,
  HabitType,
} from "@spine/types";
import { type ComponentProps, useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { BW } from "../../theme/bw";
import { ModalSafeArea, NavHeader, SectionLabel, SegmentedControl } from "../primitives";
import { Button, Card, Input, Text } from "../ui";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

const WEEKDAY_OPTIONS = [
  { day: 0, label: "S" },
  { day: 1, label: "M" },
  { day: 2, label: "T" },
  { day: 3, label: "W" },
  { day: 4, label: "T" },
  { day: 5, label: "F" },
  { day: 6, label: "S" },
];

const ICON_CHOICES: readonly IoniconName[] = [
  "flame-outline",
  "sunny-outline",
  "water-outline",
  "flash-outline",
  "barbell-outline",
  "book-outline",
  "moon-outline",
  "walk-outline",
  "leaf-outline",
  "heart-outline",
  "ban-outline",
  "shield-checkmark-outline",
];

interface HabitTemplate {
  label: string;
  title: string;
  habitType: HabitType;
  frequencyType: HabitFrequencyType;
  targetPerWeek?: number;
  measurementType: HabitMeasurementType;
  targetValue?: number;
  unit?: string;
  routineSlot: HabitRoutineSlot;
  icon: IoniconName;
}

const TEMPLATES: readonly HabitTemplate[] = [
  {
    label: "Hydrate 3L",
    title: "Hydrate 3L Water",
    habitType: "BUILD",
    frequencyType: "DAILY",
    measurementType: "NUMERIC",
    targetValue: 3000,
    unit: "ml",
    routineSlot: "ANYTIME",
    icon: "water-outline",
  },
  {
    label: "Meditate 10m",
    title: "Morning Meditation",
    habitType: "BUILD",
    frequencyType: "DAILY",
    measurementType: "NUMERIC",
    targetValue: 10,
    unit: "mins",
    routineSlot: "MORNING",
    icon: "leaf-outline",
  },
  {
    label: "Read 20p",
    title: "Read Non-Fiction",
    habitType: "BUILD",
    frequencyType: "DAILY",
    measurementType: "NUMERIC",
    targetValue: 20,
    unit: "pages",
    routineSlot: "EVENING",
    icon: "book-outline",
  },
  {
    label: "Workout 4x",
    title: "Strength Training",
    habitType: "BUILD",
    frequencyType: "X_PER_WEEK",
    targetPerWeek: 4,
    measurementType: "BINARY",
    routineSlot: "AFTERNOON",
    icon: "barbell-outline",
  },
  {
    label: "No Reels",
    title: "Zero Doomscrolling / Reels",
    habitType: "QUIT",
    frequencyType: "DAILY",
    measurementType: "BINARY",
    routineSlot: "ANYTIME",
    icon: "ban-outline",
  },
];

export function HabitFormModal({
  visible,
  editingHabit,
  onClose,
  onSave,
}: {
  visible: boolean;
  editingHabit: HabitWithStats | null;
  onClose: () => void;
  onSave: (input: CreateHabitInput, habitId?: string) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [habitType, setHabitType] = useState<HabitType>("BUILD");
  const [frequencyType, setFrequencyType] = useState<HabitFrequencyType>("DAILY");
  const [targetPerWeek, setTargetPerWeek] = useState("4");
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [measurementType, setMeasurementType] = useState<HabitMeasurementType>("BINARY");
  const [targetValue, setTargetValue] = useState("20");
  const [unit, setUnit] = useState("mins");
  const [routineSlot, setRoutineSlot] = useState<HabitRoutineSlot>("MORNING");
  const [graceDays, setGraceDays] = useState("0");
  const [blockingAlert, setBlockingAlert] = useState(false);
  const [cutoffTime, setCutoffTime] = useState("21:30");
  const [icon, setIcon] = useState<IoniconName>("flame-outline");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    if (editingHabit) {
      const p = editingHabit.payload;
      setTitle(p.title);
      setDescription(p.description ?? "");
      setHabitType(p.habit_type);
      setFrequencyType(p.frequency_type);
      setTargetPerWeek(String(p.target_per_week ?? 4));
      setWeekdays(p.weekdays.length > 0 ? p.weekdays : [1, 2, 3, 4, 5]);
      setMeasurementType(p.measurement_type);
      setTargetValue(String(p.target_value ?? 20));
      setUnit(p.unit ?? "mins");
      setRoutineSlot(p.routine_slot);
      setGraceDays(String(p.grace_days_per_week));
      setBlockingAlert(p.blocking_alert_enabled);
      setCutoffTime(p.cutoff_time_hhmm ?? "21:30");
      setIcon((p.icon as IoniconName | null) ?? "flame-outline");
    } else {
      setTitle("");
      setDescription("");
      setHabitType("BUILD");
      setFrequencyType("DAILY");
      setTargetPerWeek("4");
      setWeekdays([1, 2, 3, 4, 5]);
      setMeasurementType("BINARY");
      setTargetValue("20");
      setUnit("mins");
      setRoutineSlot("MORNING");
      setGraceDays("0");
      setBlockingAlert(false);
      setCutoffTime("21:30");
      setIcon("flame-outline");
    }
  }, [visible, editingHabit]);

  function applyTemplate(tpl: HabitTemplate) {
    setTitle(tpl.title);
    setHabitType(tpl.habitType);
    setFrequencyType(tpl.frequencyType);
    if (tpl.targetPerWeek) setTargetPerWeek(String(tpl.targetPerWeek));
    setMeasurementType(tpl.measurementType);
    if (tpl.targetValue) setTargetValue(String(tpl.targetValue));
    if (tpl.unit) setUnit(tpl.unit);
    setRoutineSlot(tpl.routineSlot);
    setIcon(tpl.icon);
    setError(null);
  }

  function toggleWeekday(dayIdx: number) {
    setWeekdays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort(),
    );
  }

  async function handleSubmit() {
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Title is required");
      return;
    }

    if (blockingAlert && !/^\d{2}:\d{2}$/.test(cutoffTime.trim())) {
      setError("Cutoff time must be HH:MM (e.g. 21:30)");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          title: trimmed,
          description: description.trim() || null,
          habit_type: habitType,
          frequency_type: habitType === "QUIT" ? "DAILY" : frequencyType,
          target_per_week:
            frequencyType === "X_PER_WEEK"
              ? Math.max(1, Math.min(7, Number.parseInt(targetPerWeek, 10) || 3))
              : null,
          weekdays: frequencyType === "WEEKDAYS" ? weekdays : [],
          measurement_type: habitType === "QUIT" ? "BINARY" : measurementType,
          target_value:
            habitType === "BUILD" && measurementType === "NUMERIC"
              ? Math.max(1, Number.parseInt(targetValue, 10) || 1)
              : null,
          unit: habitType === "BUILD" && measurementType === "NUMERIC" ? unit.trim() || null : null,
          routine_slot: routineSlot,
          grace_days_per_week: Math.max(0, Math.min(3, Number.parseInt(graceDays, 10) || 0)),
          cutoff_time_hhmm: blockingAlert ? cutoffTime.trim() : null,
          blocking_alert_enabled: blockingAlert,
          icon,
        },
        editingHabit?.record.id,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save habit");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ModalSafeArea style={styles.safeArea}>
        <NavHeader title={editingHabit ? "Edit Habit" : "New Habit"} onBack={onClose} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {!editingHabit ? (
            <>
              <SectionLabel label="Quick Templates" />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.templateRow}
              >
                {TEMPLATES.map((tpl) => (
                  <Pressable
                    key={tpl.label}
                    onPress={() => applyTemplate(tpl)}
                    style={styles.templateChip}
                  >
                    <Ionicons name={tpl.icon} size={13} color={BW.fg} />
                    <RNText style={styles.templateText}>{tpl.label}</RNText>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}

          <Input
            label="Title"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Morning Sunlight & Walk"
            error={error ?? undefined}
          />
          <Input
            label="Description (optional)"
            value={description}
            onChangeText={setDescription}
            placeholder="Why or how you do it"
          />

          <SectionLabel label="Icon" />
          <View style={styles.iconGrid}>
            {ICON_CHOICES.map((ic) => {
              const active = icon === ic;
              return (
                <Pressable
                  key={ic}
                  onPress={() => setIcon(ic)}
                  style={[styles.iconCell, active && styles.iconCellActive]}
                >
                  <Ionicons name={ic} size={18} color={active ? BW.invertedFg : BW.fg} />
                </Pressable>
              );
            })}
          </View>

          <SectionLabel label="Type" />
          <SegmentedControl
            value={habitType}
            onChange={(v) => setHabitType(v as HabitType)}
            options={[
              { value: "BUILD", label: "Build" },
              { value: "QUIT", label: "Quit / Avoid" },
            ]}
          />

          <SectionLabel label="Routine Slot" />
          <SegmentedControl
            value={routineSlot}
            onChange={(v) => setRoutineSlot(v as HabitRoutineSlot)}
            options={[
              { value: "MORNING", label: "Morning" },
              { value: "AFTERNOON", label: "Afternoon" },
              { value: "EVENING", label: "Evening" },
              { value: "ANYTIME", label: "Anytime" },
            ]}
          />

          {habitType === "BUILD" ? (
            <>
              <SectionLabel label="Schedule" />
              <SegmentedControl
                value={frequencyType}
                onChange={(v) => setFrequencyType(v as HabitFrequencyType)}
                options={[
                  { value: "DAILY", label: "Daily" },
                  { value: "WEEKDAYS", label: "Weekdays" },
                  { value: "X_PER_WEEK", label: "X / Week" },
                ]}
              />

              {frequencyType === "WEEKDAYS" ? (
                <View style={styles.weekdayRow}>
                  {WEEKDAY_OPTIONS.map(({ day, label }) => {
                    const active = weekdays.includes(day);
                    return (
                      <Pressable
                        key={`wd-${day}`}
                        onPress={() => toggleWeekday(day)}
                        style={[styles.dayPill, active && styles.dayPillActive]}
                      >
                        <RNText style={[styles.dayPillText, active && styles.dayPillTextActive]}>
                          {label}
                        </RNText>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              {frequencyType === "X_PER_WEEK" ? (
                <Input
                  label="Times per week (1-7)"
                  value={targetPerWeek}
                  onChangeText={setTargetPerWeek}
                  keyboardType="number-pad"
                />
              ) : null}

              <SectionLabel label="Measurement" />
              <SegmentedControl
                value={measurementType}
                onChange={(v) => setMeasurementType(v as HabitMeasurementType)}
                options={[
                  { value: "BINARY", label: "Check-off" },
                  { value: "NUMERIC", label: "Measurable" },
                ]}
              />

              {measurementType === "NUMERIC" ? (
                <View style={styles.twoCol}>
                  <View style={styles.col}>
                    <Input
                      label="Daily Target"
                      value={targetValue}
                      onChangeText={setTargetValue}
                      keyboardType="number-pad"
                    />
                  </View>
                  <View style={styles.col}>
                    <Input label="Unit" value={unit} onChangeText={setUnit} placeholder="mins" />
                  </View>
                </View>
              ) : null}

              <Input
                label="Grace Days / Week (0-3)"
                value={graceDays}
                onChangeText={setGraceDays}
                keyboardType="number-pad"
              />
            </>
          ) : null}

          <Card style={styles.switchCard}>
            <View style={styles.switchRow}>
              <View style={styles.switchCopy}>
                <RNText style={{ fontWeight: "600", fontSize: 15, color: BW.fg }}>
                  Cutoff Blocking Alert
                </RNText>
                <Text variant="muted">Enforce Action Gate if missed by cutoff time</Text>
              </View>
              <Switch value={blockingAlert} onValueChange={setBlockingAlert} />
            </View>
            {blockingAlert ? (
              <Input
                label="Cutoff Time (24h HH:MM)"
                value={cutoffTime}
                onChangeText={setCutoffTime}
                placeholder="21:30"
              />
            ) : null}
          </Card>

          <Button
            label={saving ? "Saving..." : editingHabit ? "Save Changes" : "Create Habit"}
            loading={saving}
            onPress={() => void handleSubmit()}
          />
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: BW.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  templateRow: { gap: 8, paddingVertical: 2 },
  templateChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  templateText: { fontSize: 12, fontWeight: "600", color: BW.fg },
  iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  iconCell: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  iconCellActive: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  weekdayRow: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  dayPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
    alignItems: "center",
  },
  dayPillActive: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  dayPillText: { fontSize: 13, fontWeight: "600", color: BW.fg },
  dayPillTextActive: { color: BW.invertedFg },
  twoCol: { flexDirection: "row", gap: 10 },
  col: { flex: 1 },
  switchCard: { gap: 10 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  switchCopy: { flex: 1, gap: 2 },
});

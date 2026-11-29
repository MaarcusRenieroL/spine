import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import type { CreateHabitInput, HabitWithStats } from "@spine/core";
import {
  type HabitFrequencyType,
  HabitFrequencyTypeSchema,
  type HabitMeasurementType,
  HabitMeasurementTypeSchema,
  type HabitRoutineSlot,
  HabitRoutineSlotSchema,
  type HabitType,
  HabitTypeSchema,
} from "@spine/types";
import { type ComponentProps, useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { z } from "zod";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea, NavHeader, SectionLabel, SwitchRow } from "../primitives";
import {
  Button,
  Card,
  Input,
  MarkdownEditor,
  Select,
  type SelectOption,
  Text,
  TimePicker,
} from "../ui";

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
  "alarm-outline",
  "bed-outline",
  "bicycle-outline",
  "briefcase-outline",
  "brush-outline",
  "bulb-outline",
  "cafe-outline",
  "calendar-outline",
  "camera-outline",
  "cash-outline",
  "checkmark-circle-outline",
  "code-slash-outline",
  "compass-outline",
  "create-outline",
  "eye-outline",
  "fitness-outline",
  "flower-outline",
  "football-outline",
  "globe-outline",
  "headset-outline",
  "home-outline",
  "journal-outline",
  "laptop-outline",
  "medkit-outline",
  "musical-notes-outline",
  "nutrition-outline",
  "paw-outline",
  "pencil-outline",
  "people-outline",
  "phone-portrait-outline",
  "pulse-outline",
  "restaurant-outline",
  "ribbon-outline",
  "rocket-outline",
  "school-outline",
  "sparkles-outline",
  "stopwatch-outline",
  "trophy-outline",
];

const HABIT_TYPE_OPTIONS: readonly SelectOption<HabitType>[] = [
  { value: "BUILD", label: "Build Habit" },
  { value: "QUIT", label: "Quit / Avoid" },
];

const ROUTINE_SLOT_OPTIONS: readonly SelectOption<HabitRoutineSlot>[] = [
  { value: "MORNING", label: "Morning" },
  { value: "AFTERNOON", label: "Afternoon" },
  { value: "EVENING", label: "Evening" },
  { value: "ANYTIME", label: "Anytime" },
];

const SCHEDULE_OPTIONS: readonly SelectOption<HabitFrequencyType>[] = [
  { value: "DAILY", label: "Daily" },
  { value: "WEEKDAYS", label: "Specific Weekdays" },
  { value: "X_PER_WEEK", label: "X Times / Week" },
];

const MEASUREMENT_OPTIONS: readonly SelectOption<HabitMeasurementType>[] = [
  { value: "BINARY", label: "Check-off (Done / Not Done)" },
  { value: "NUMERIC", label: "Measurable Target (e.g. ml, mins)" },
];

const habitFormSchema = z
  .object({
    title: z.string().trim().min(1, "Habit title is required").max(160, "Max 160 characters"),
    description: z.string().max(1000, "Max 1000 characters"),
    habit_type: HabitTypeSchema,
    routine_slot: HabitRoutineSlotSchema,
    frequency_type: HabitFrequencyTypeSchema,
    target_per_week: z.string(),
    weekdays: z.array(z.number().int().min(0).max(6)),
    measurement_type: HabitMeasurementTypeSchema,
    target_value: z.string(),
    unit: z.string().max(32, "Max 32 characters"),
    grace_days_per_week: z
      .string()
      .refine((v) => /^[0-3]$/.test(v.trim()), "Enter 0 to 3 grace days"),
    blocking_alert_enabled: z.boolean(),
    cutoff_time_hhmm: z.string().nullable(),
    icon: z.string(),
  })
  .superRefine((val, ctx) => {
    if (val.habit_type === "BUILD" && val.frequency_type === "X_PER_WEEK") {
      const n = Number.parseInt(val.target_per_week.trim(), 10);
      if (!Number.isFinite(n) || n < 1 || n > 7) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["target_per_week"],
          message: "Enter 1 to 7 times per week",
        });
      }
    }
    if (
      val.habit_type === "BUILD" &&
      val.frequency_type === "WEEKDAYS" &&
      val.weekdays.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["weekdays"],
        message: "Select at least 1 weekday",
      });
    }
    if (val.habit_type === "BUILD" && val.measurement_type === "NUMERIC") {
      const t = Number.parseInt(val.target_value.trim(), 10);
      if (!Number.isFinite(t) || t < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["target_value"],
          message: "Target must be at least 1",
        });
      }
    }
    if (
      val.blocking_alert_enabled &&
      (!val.cutoff_time_hhmm || !/^\d{2}:\d{2}$/.test(val.cutoff_time_hhmm))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cutoff_time_hhmm"],
        message: "Select a cutoff time",
      });
    }
  });

type HabitFormValues = z.infer<typeof habitFormSchema>;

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
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting, isValid },
  } = useForm<HabitFormValues>({
    resolver: zodResolver(habitFormSchema),
    mode: "onChange",
    defaultValues: {
      title: "",
      description: "",
      habit_type: "BUILD",
      routine_slot: "MORNING",
      frequency_type: "DAILY",
      target_per_week: "4",
      weekdays: [1, 2, 3, 4, 5],
      measurement_type: "BINARY",
      target_value: "20",
      unit: "mins",
      grace_days_per_week: "0",
      blocking_alert_enabled: false,
      cutoff_time_hhmm: "21:30",
      icon: "flame-outline",
    },
  });

  const [iconQuery, setIconQuery] = useState("");
  const habitType = watch("habit_type");
  const frequencyType = watch("frequency_type");
  const measurementType = watch("measurement_type");
  const blockingAlert = watch("blocking_alert_enabled");

  useEffect(() => {
    if (!visible) return;
    setSubmitError(null);
    if (editingHabit) {
      const p = editingHabit.payload;
      reset({
        title: p.title,
        description: p.description ?? "",
        habit_type: p.habit_type,
        routine_slot: p.routine_slot,
        frequency_type: p.frequency_type,
        target_per_week: String(p.target_per_week ?? 4),
        weekdays: p.weekdays.length > 0 ? p.weekdays : [1, 2, 3, 4, 5],
        measurement_type: p.measurement_type,
        target_value: String(p.target_value ?? 20),
        unit: p.unit ?? "mins",
        grace_days_per_week: String(p.grace_days_per_week),
        blocking_alert_enabled: p.blocking_alert_enabled,
        cutoff_time_hhmm: p.cutoff_time_hhmm ?? "21:30",
        icon: p.icon ?? "flame-outline",
      });
    } else {
      reset({
        title: "",
        description: "",
        habit_type: "BUILD",
        routine_slot: "MORNING",
        frequency_type: "DAILY",
        target_per_week: "4",
        weekdays: [1, 2, 3, 4, 5],
        measurement_type: "BINARY",
        target_value: "20",
        unit: "mins",
        grace_days_per_week: "0",
        blocking_alert_enabled: false,
        cutoff_time_hhmm: "21:30",
        icon: "flame-outline",
      });
    }
  }, [visible, editingHabit, reset]);

  function applyTemplate(tpl: HabitTemplate) {
    setValue("title", tpl.title, { shouldValidate: true });
    setValue("habit_type", tpl.habitType, { shouldValidate: true });
    setValue("frequency_type", tpl.frequencyType, { shouldValidate: true });
    if (tpl.targetPerWeek) {
      setValue("target_per_week", String(tpl.targetPerWeek), { shouldValidate: true });
    }
    setValue("measurement_type", tpl.measurementType, { shouldValidate: true });
    if (tpl.targetValue) {
      setValue("target_value", String(tpl.targetValue), { shouldValidate: true });
    }
    if (tpl.unit) setValue("unit", tpl.unit, { shouldValidate: true });
    setValue("routine_slot", tpl.routineSlot, { shouldValidate: true });
    setValue("icon", tpl.icon, { shouldValidate: true });
  }

  const onSubmit = handleSubmit(async (vals) => {
    setSubmitError(null);
    try {
      await onSave(
        {
          title: vals.title.trim(),
          description: vals.description.trim() || null,
          habit_type: vals.habit_type,
          frequency_type: vals.habit_type === "QUIT" ? "DAILY" : vals.frequency_type,
          target_per_week:
            vals.habit_type === "BUILD" && vals.frequency_type === "X_PER_WEEK"
              ? Number.parseInt(vals.target_per_week, 10)
              : null,
          weekdays:
            vals.habit_type === "BUILD" && vals.frequency_type === "WEEKDAYS" ? vals.weekdays : [],
          measurement_type: vals.habit_type === "QUIT" ? "BINARY" : vals.measurement_type,
          target_value:
            vals.habit_type === "BUILD" && vals.measurement_type === "NUMERIC"
              ? Number.parseInt(vals.target_value, 10)
              : null,
          unit:
            vals.habit_type === "BUILD" && vals.measurement_type === "NUMERIC"
              ? vals.unit.trim() || null
              : null,
          routine_slot: vals.routine_slot,
          grace_days_per_week: Number.parseInt(vals.grace_days_per_week, 10) || 0,
          cutoff_time_hhmm: vals.blocking_alert_enabled ? vals.cutoff_time_hhmm : null,
          blocking_alert_enabled: vals.blocking_alert_enabled,
          icon: vals.icon,
        },
        editingHabit?.record.id,
      );
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to save habit");
    }
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ModalSafeArea style={styles.safeArea}>
        <NavHeader title={editingHabit ? "Edit Habit" : "New Habit"} onBack={onClose} />
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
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
                      <Ionicons name={tpl.icon} size={13} color={palette.fg} />
                      <RNText style={styles.templateText}>{tpl.label}</RNText>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            ) : null}

            <Controller
              control={control}
              name="title"
              render={({ field: { value, onChange, onBlur } }) => (
                <Input
                  label="Title"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="e.g. Morning Sunlight & Walk"
                  error={errors.title?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="description"
              render={({ field: { value, onChange } }) => (
                <MarkdownEditor
                  label="Description (Markdown, optional)"
                  value={value}
                  onChangeText={onChange}
                  placeholder="Why or how you do it..."
                  error={errors.description?.message}
                />
              )}
            />

            <SectionLabel label="Icon" />
            <Input
              value={iconQuery}
              onChangeText={setIconQuery}
              placeholder="Search icons (e.g. water, book, fitness)..."
              clearable
            />
            <Controller
              control={control}
              name="icon"
              render={({ field: { value, onChange } }) => {
                const q = iconQuery.trim().toLowerCase();
                const visibleIcons = q
                  ? ICON_CHOICES.filter((ic) => ic.toLowerCase().includes(q))
                  : ICON_CHOICES;
                return (
                  <View style={styles.iconGrid}>
                    {visibleIcons.map((ic) => {
                      const active = value === ic;
                      return (
                        <Pressable
                          key={ic}
                          onPress={() => onChange(ic)}
                          style={[styles.iconCell, active && styles.iconCellActive]}
                        >
                          <Ionicons
                            name={ic}
                            size={18}
                            color={active ? palette.invertedFg : palette.fg}
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                );
              }}
            />

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="habit_type"
                  render={({ field: { value, onChange } }) => (
                    <Select
                      label="Type"
                      value={value}
                      options={HABIT_TYPE_OPTIONS}
                      onChange={onChange}
                      error={errors.habit_type?.message}
                    />
                  )}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="routine_slot"
                  render={({ field: { value, onChange } }) => (
                    <Select
                      label="Routine Slot"
                      value={value}
                      options={ROUTINE_SLOT_OPTIONS}
                      onChange={onChange}
                      error={errors.routine_slot?.message}
                    />
                  )}
                />
              </View>
            </View>

            {habitType === "BUILD" ? (
              <>
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Controller
                      control={control}
                      name="frequency_type"
                      render={({ field: { value, onChange } }) => (
                        <Select
                          label="Schedule"
                          value={value}
                          options={SCHEDULE_OPTIONS}
                          onChange={onChange}
                          error={errors.frequency_type?.message}
                        />
                      )}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Controller
                      control={control}
                      name="measurement_type"
                      render={({ field: { value, onChange } }) => (
                        <Select
                          label="Measurement"
                          value={value}
                          options={MEASUREMENT_OPTIONS}
                          onChange={onChange}
                          error={errors.measurement_type?.message}
                        />
                      )}
                    />
                  </View>
                </View>

                {frequencyType === "WEEKDAYS" ? (
                  <Controller
                    control={control}
                    name="weekdays"
                    render={({ field: { value, onChange } }) => (
                      <View style={{ gap: 4 }}>
                        <View style={styles.weekdayRow}>
                          {WEEKDAY_OPTIONS.map(({ day, label }) => {
                            const active = value.includes(day);
                            return (
                              <Pressable
                                key={`wd-${day}`}
                                onPress={() =>
                                  onChange(
                                    active
                                      ? value.filter((d) => d !== day)
                                      : [...value, day].sort(),
                                  )
                                }
                                style={[styles.dayPill, active && styles.dayPillActive]}
                              >
                                <RNText
                                  style={[styles.dayPillText, active && styles.dayPillTextActive]}
                                >
                                  {label}
                                </RNText>
                              </Pressable>
                            );
                          })}
                        </View>
                        {errors.weekdays?.message ? (
                          <RNText style={styles.errorText}>{errors.weekdays.message}</RNText>
                        ) : null}
                      </View>
                    )}
                  />
                ) : null}

                {frequencyType === "X_PER_WEEK" ? (
                  <Controller
                    control={control}
                    name="target_per_week"
                    render={({ field: { value, onChange, onBlur } }) => (
                      <Input
                        label="Times per week (1–7)"
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        keyboardType="number-pad"
                        error={errors.target_per_week?.message}
                      />
                    )}
                  />
                ) : null}

                {measurementType === "NUMERIC" ? (
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Controller
                        control={control}
                        name="target_value"
                        render={({ field: { value, onChange, onBlur } }) => (
                          <Input
                            label="Daily Target"
                            value={value}
                            onChangeText={onChange}
                            onBlur={onBlur}
                            keyboardType="number-pad"
                            error={errors.target_value?.message}
                          />
                        )}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Controller
                        control={control}
                        name="unit"
                        render={({ field: { value, onChange, onBlur } }) => (
                          <Input
                            label="Unit"
                            value={value}
                            onChangeText={onChange}
                            onBlur={onBlur}
                            placeholder="mins"
                            error={errors.unit?.message}
                          />
                        )}
                      />
                    </View>
                  </View>
                ) : null}

                <Controller
                  control={control}
                  name="grace_days_per_week"
                  render={({ field: { value, onChange, onBlur } }) => (
                    <Input
                      label="Grace Days / Week (0–3)"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      keyboardType="number-pad"
                      error={errors.grace_days_per_week?.message}
                    />
                  )}
                />
              </>
            ) : null}

            <Card style={styles.switchCard}>
              <Controller
                control={control}
                name="blocking_alert_enabled"
                render={({ field: { value, onChange } }) => (
                  <SwitchRow
                    label="Cutoff Blocking Alert"
                    description="Enforce Action Gate if missed by cutoff time"
                    value={value}
                    onValueChange={onChange}
                  />
                )}
              />
              {blockingAlert ? (
                <Controller
                  control={control}
                  name="cutoff_time_hhmm"
                  render={({ field: { value, onChange } }) => (
                    <TimePicker
                      label="Cutoff Time"
                      value={value}
                      onChange={onChange}
                      clearable={false}
                      error={errors.cutoff_time_hhmm?.message}
                    />
                  )}
                />
              ) : null}
            </Card>

            {submitError ? <RNText style={styles.errorText}>{submitError}</RNText> : null}

            <Button
              label={isSubmitting ? "Saving..." : editingHabit ? "Save Changes" : "Create Habit"}
              loading={isSubmitting}
              disabled={!isValid || isSubmitting}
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
    safeArea: { flex: 1, backgroundColor: palette.bg },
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
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    templateText: { fontSize: 12, fontWeight: "600", color: palette.fg },
    iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    iconCell: {
      width: 40,
      height: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    iconCellActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    weekdayRow: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
    dayPill: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
    },
    dayPillActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    dayPillText: { fontSize: 13, fontWeight: "600", color: palette.fg },
    dayPillTextActive: { color: palette.invertedFg },
    twoCol: { flexDirection: "row", gap: 10 },
    switchCard: { gap: 10 },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    switchCopy: { flex: 1, gap: 2 },
    errorText: { color: palette.danger, fontSize: 12, fontWeight: "500" },
  });

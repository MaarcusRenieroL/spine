import { Ionicons } from "@expo/vector-icons";
import { formatRecurrenceLabel, parseRecurrenceRule, serializeRecurrenceRule } from "@spine/core";
import {
  RECURRENCE_PRESETS,
  RECURRENCE_UNITS,
  RECURRENCE_WEEKDAYS,
  type RecurrenceRule,
  type RecurrenceUnit,
  type RecurrenceWeekday,
} from "@spine/types";
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

const UNIT_LABELS: Record<RecurrenceUnit, string> = {
  DAYS: "Days",
  WEEKS: "Weeks",
  MONTHS: "Months",
  YEARS: "Years",
};

const WEEKDAY_CHIPS: ReadonlyArray<{ code: RecurrenceWeekday; label: string }> = [
  { code: "MO", label: "M" },
  { code: "TU", label: "T" },
  { code: "WE", label: "W" },
  { code: "TH", label: "T" },
  { code: "FR", label: "F" },
  { code: "SA", label: "S" },
  { code: "SU", label: "S" },
];

export function RecurrenceEditorContent({
  value,
  onSelect,
}: {
  value: RecurrenceRule;
  onSelect: (rule: RecurrenceRule) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);

  const isPreset = (RECURRENCE_PRESETS as readonly string[]).includes(value);
  const [showCustom, setShowCustom] = useState(!isPreset);
  const [intervalText, setIntervalText] = useState("28");
  const [unit, setUnit] = useState<RecurrenceUnit>("DAYS");
  const [weekdays, setWeekdays] = useState<RecurrenceWeekday[]>([]);
  const [monthDayText, setMonthDayText] = useState("");

  useEffect(() => {
    const parsed = parseRecurrenceRule(value);
    const presetMatch = (RECURRENCE_PRESETS as readonly string[]).includes(value);
    setShowCustom(!presetMatch);
    if (parsed.kind === "CUSTOM") {
      setIntervalText(String(parsed.interval));
      setUnit(parsed.unit);
      setWeekdays(parsed.weekdays ?? []);
      setMonthDayText(parsed.monthDay !== undefined ? String(parsed.monthDay) : "");
    } else {
      setIntervalText("28");
      setUnit("DAYS");
      setWeekdays([]);
      setMonthDayText("");
    }
  }, [value]);

  const parsedInterval = Math.max(1, Math.min(365, Number.parseInt(intervalText, 10) || 1));
  const parsedMonthDayRaw = Number.parseInt(monthDayText, 10);
  const parsedMonthDay =
    unit === "MONTHS" && Number.isFinite(parsedMonthDayRaw) && parsedMonthDayRaw >= 1
      ? Math.min(31, parsedMonthDayRaw)
      : undefined;

  const previewRule = serializeRecurrenceRule({
    interval: parsedInterval,
    unit,
    weekdays: unit === "WEEKS" && weekdays.length > 0 ? weekdays : undefined,
    monthDay: parsedMonthDay,
  });

  function stepInterval(delta: number) {
    const next = Math.max(1, Math.min(365, parsedInterval + delta));
    setIntervalText(String(next));
  }

  function toggleWeekday(code: RecurrenceWeekday) {
    setWeekdays((prev) =>
      prev.includes(code)
        ? prev.filter((d) => d !== code)
        : RECURRENCE_WEEKDAYS.filter((d) => d === code || prev.includes(d)),
    );
  }

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.editorContent}
    >
      <View style={styles.presetList}>
        {RECURRENCE_PRESETS.map((preset) => {
          const active = !showCustom && value === preset;
          return (
            <Pressable
              key={preset}
              onPress={() => {
                setShowCustom(false);
                onSelect(preset);
              }}
              style={[styles.presetRow, active && styles.presetRowActive]}
            >
              <RNText style={[styles.presetText, active && styles.presetTextActive]}>
                {formatRecurrenceLabel(preset)}
              </RNText>
              {active ? <Ionicons name="checkmark" size={16} color={palette.fg} /> : null}
            </Pressable>
          );
        })}

        <Pressable
          onPress={() => setShowCustom((prev) => !prev)}
          style={[styles.presetRow, showCustom && styles.presetRowActive]}
        >
          <RNText style={[styles.presetText, showCustom && styles.presetTextActive]}>
            Custom interval…
          </RNText>
          <Ionicons
            name={showCustom ? "chevron-up" : "chevron-down"}
            size={16}
            color={palette.fgMuted}
          />
        </Pressable>
      </View>

      {showCustom ? (
        <View style={styles.customBox}>
          <RNText style={styles.sectionLabel}>Repeat every</RNText>
          <View style={styles.intervalRow}>
            <Pressable onPress={() => stepInterval(-1)} style={styles.stepBtn} hitSlop={6}>
              <Ionicons name="remove" size={16} color={palette.fg} />
            </Pressable>
            <TextInput
              value={intervalText}
              onChangeText={(txt) => setIntervalText(txt.replace(/[^0-9]/g, ""))}
              keyboardType="number-pad"
              maxLength={3}
              style={styles.intervalInput}
              placeholder="1"
              placeholderTextColor={palette.fgSubtle}
            />
            <Pressable onPress={() => stepInterval(1)} style={styles.stepBtn} hitSlop={6}>
              <Ionicons name="add" size={16} color={palette.fg} />
            </Pressable>

            <View style={styles.unitRow}>
              {RECURRENCE_UNITS.map((u) => {
                const active = unit === u;
                return (
                  <Pressable
                    key={u}
                    onPress={() => setUnit(u)}
                    style={[styles.unitChip, active && styles.unitChipActive]}
                  >
                    <RNText style={[styles.unitChipText, active && styles.unitChipTextActive]}>
                      {UNIT_LABELS[u]}
                    </RNText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {unit === "WEEKS" ? (
            <View style={styles.subSection}>
              <RNText style={styles.sectionLabel}>On weekdays (optional)</RNText>
              <View style={styles.dowRow}>
                {WEEKDAY_CHIPS.map((d) => {
                  const active = weekdays.includes(d.code);
                  return (
                    <Pressable
                      key={d.code}
                      onPress={() => toggleWeekday(d.code)}
                      style={[styles.dowChip, active && styles.dowChipActive]}
                    >
                      <RNText style={[styles.dowChipText, active && styles.dowChipTextActive]}>
                        {d.label}
                      </RNText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {unit === "MONTHS" ? (
            <View style={styles.subSection}>
              <RNText style={styles.sectionLabel}>On day of month (1–31, optional)</RNText>
              <TextInput
                value={monthDayText}
                onChangeText={(txt) => setMonthDayText(txt.replace(/[^0-9]/g, ""))}
                keyboardType="number-pad"
                maxLength={2}
                style={styles.monthDayInput}
                placeholder="Same day as start/due date"
                placeholderTextColor={palette.fgSubtle}
              />
            </View>
          ) : null}

          <View style={styles.previewRow}>
            <Ionicons name="repeat" size={14} color={palette.fgMuted} />
            <RNText style={styles.previewText}>{formatRecurrenceLabel(previewRule)}</RNText>
          </View>

          <Pressable onPress={() => onSelect(previewRule)} style={styles.applyBtn}>
            <RNText style={styles.applyBtnText}>Apply Custom Repeat</RNText>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

export function RecurrencePicker({
  label,
  value,
  onChange,
  error,
}: {
  label?: string;
  value: RecurrenceRule;
  onChange: (rule: RecurrenceRule) => void;
  error?: string;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.wrap}>
      {label ? <RNText style={styles.label}>{label}</RNText> : null}
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.trigger,
          error ? styles.triggerError : null,
          pressed && styles.pressed,
        ]}
      >
        <Ionicons name="repeat" size={16} color={palette.fgMuted} />
        <RNText numberOfLines={1} style={styles.triggerText}>
          {formatRecurrenceLabel(value)}
        </RNText>
        <Ionicons name="chevron-down" size={16} color={palette.fgMuted} />
      </Pressable>
      {error ? <RNText style={styles.errorText}>{error}</RNText> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.sheet,
              { paddingBottom: Math.max(20, insets.bottom + 12), maxHeight: "82%" },
            ]}
          >
            <View style={styles.sheetHeader}>
              <RNText style={styles.sheetTitle}>{label || "Repeat"}</RNText>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={palette.fg} />
              </Pressable>
            </View>
            <RecurrenceEditorContent
              value={value}
              onSelect={(rule) => {
                onChange(rule);
                setOpen(false);
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    wrap: { width: "100%", gap: 5 },
    label: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "500" },
    trigger: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 44,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      gap: 8,
    },
    triggerError: { borderColor: palette.danger },
    triggerText: { flex: 1, fontSize: 14.5, color: palette.fg },
    errorText: { color: palette.danger, fontSize: 12, fontWeight: "500" },
    pressed: { opacity: 0.72 },
    backdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      justifyContent: "flex-end",
    },
    sheet: {
      backgroundColor: palette.surface,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 18,
      gap: 12,
    },
    sheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    sheetTitle: { fontSize: 16, fontWeight: "700", color: palette.fg },
    editorContent: { gap: 12, paddingBottom: 8 },
    presetList: { gap: 4 },
    presetRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 11,
      paddingHorizontal: 12,
      borderRadius: 10,
    },
    presetRowActive: { backgroundColor: palette.surfaceAlt },
    presetText: { fontSize: 15, color: palette.fg },
    presetTextActive: { fontWeight: "600" },
    customBox: {
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      padding: 12,
      gap: 12,
    },
    sectionLabel: { fontSize: 12, fontWeight: "600", color: palette.fgMuted },
    intervalRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
    stepBtn: {
      width: 34,
      height: 36,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    intervalInput: {
      width: 54,
      height: 36,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      color: palette.fg,
      fontFamily: MONO_FONT,
      fontSize: 15,
      fontWeight: "700",
      textAlign: "center",
      paddingHorizontal: 6,
    },
    unitRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, flex: 1 },
    unitChip: {
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    unitChipActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    unitChipText: { fontSize: 12.5, fontWeight: "600", color: palette.fg },
    unitChipTextActive: { color: palette.invertedFg },
    subSection: { gap: 6 },
    dowRow: { flexDirection: "row", gap: 6 },
    dowChip: {
      flex: 1,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    dowChipActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    dowChipText: { fontSize: 12.5, fontWeight: "700", color: palette.fg },
    dowChipTextActive: { color: palette.invertedFg },
    monthDayInput: {
      height: 38,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      color: palette.fg,
      fontSize: 14,
      paddingHorizontal: 10,
    },
    previewRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    previewText: { fontSize: 13, fontWeight: "600", color: palette.fg },
    applyBtn: {
      height: 42,
      borderRadius: 10,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
    },
    applyBtnText: { fontSize: 14, fontWeight: "700", color: palette.invertedFg },
  });

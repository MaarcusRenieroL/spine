import { Ionicons } from "@expo/vector-icons";
import { addDays, formatRecurrenceLabel, toDateString } from "@spine/core";
import type { RecurrenceRule } from "@spine/types";
import { useEffect, useState } from "react";
import { Modal, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { RecurrenceEditorContent } from "./recurrence-picker";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function DatePicker({
  label,
  value,
  onChange,
  placeholder = "Select date...",
  clearable = true,
  error,
  recurrence,
  onRecurrenceChange,
}: {
  label?: string;
  value: string | null;
  onChange: (dateStr: string | null) => void;
  placeholder?: string;
  clearable?: boolean;
  error?: string;
  recurrence?: RecurrenceRule;
  onRecurrenceChange?: (rule: RecurrenceRule) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [sheetView, setSheetView] = useState<"calendar" | "repeat">("calendar");

  const todayStr = toDateString();
  const initialDate = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayStr;
  const [viewYear, setViewYear] = useState(() => Number(initialDate.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(initialDate.slice(5, 7)) - 1);

  useEffect(() => {
    if (!open) return;
    setSheetView("calendar");
    const base = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayStr;
    setViewYear(Number(base.slice(0, 4)));
    setViewMonth(Number(base.slice(5, 7)) - 1);
  }, [open, value, todayStr]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDow = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7; // Mon=0..Sun=6

  const slots: Array<{ key: string; dayNum: number | null; dateStr: string | null }> = [];
  for (let i = 0; i < firstDow; i += 1) {
    slots.push({ key: `pad-${i}`, dayNum: null, dateStr: null });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateStr = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`;
    slots.push({ key: dateStr, dayNum: d, dateStr });
  }
  const weeks: (typeof slots)[] = [];
  for (let i = 0; i < slots.length; i += 7) {
    const row = slots.slice(i, i + 7);
    while (row.length < 7) {
      row.push({ key: `tail-${i}-${row.length}`, dayNum: null, dateStr: null });
    }
    weeks.push(row);
  }

  function selectDate(next: string | null) {
    onChange(next);
    setOpen(false);
  }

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
        <Ionicons name="calendar-outline" size={16} color={palette.fgMuted} />
        <RNText numberOfLines={1} style={[styles.triggerText, !value && styles.triggerPlaceholder]}>
          {value || placeholder}
        </RNText>
        {onRecurrenceChange && recurrence && recurrence !== "NONE" ? (
          <View style={styles.repeatBadge}>
            <Ionicons name="repeat" size={12} color={palette.fgMuted} />
          </View>
        ) : null}
        {clearable && value ? (
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onChange(null);
            }}
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={16} color={palette.fgSubtle} />
          </Pressable>
        ) : (
          <Ionicons name="chevron-down" size={16} color={palette.fgMuted} />
        )}
      </Pressable>
      {error ? <RNText style={styles.errorText}>{error}</RNText> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.sheet,
              { paddingBottom: Math.max(20, insets.bottom + 12), maxHeight: "86%" },
            ]}
          >
            <View style={styles.sheetHeader}>
              {sheetView === "repeat" ? (
                <Pressable
                  onPress={() => setSheetView("calendar")}
                  style={styles.backTitleRow}
                  hitSlop={8}
                >
                  <Ionicons name="chevron-back" size={18} color={palette.fg} />
                  <RNText style={styles.sheetTitle}>Repeat</RNText>
                </Pressable>
              ) : (
                <RNText style={styles.sheetTitle}>{label || "Select Date"}</RNText>
              )}
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={palette.fg} />
              </Pressable>
            </View>

            {sheetView === "repeat" && onRecurrenceChange ? (
              <RecurrenceEditorContent
                value={recurrence ?? "NONE"}
                onSelect={(rule) => {
                  onRecurrenceChange(rule);
                  setSheetView("calendar");
                }}
              />
            ) : (
              <>
                {/* Quick Pick Chips */}
                <View style={styles.quickRow}>
                  {[
                    { lbl: "Today", d: todayStr },
                    { lbl: "Tomorrow", d: addDays(todayStr, 1) },
                    { lbl: "+3d", d: addDays(todayStr, 3) },
                    { lbl: "Next Week", d: addDays(todayStr, 7) },
                  ].map((q) => (
                    <Pressable
                      key={q.lbl}
                      onPress={() => selectDate(q.d)}
                      style={[styles.quickChip, value === q.d && styles.quickChipActive]}
                    >
                      <RNText
                        style={[styles.quickChipText, value === q.d && styles.quickChipTextActive]}
                      >
                        {q.lbl}
                      </RNText>
                    </Pressable>
                  ))}
                  {clearable ? (
                    <Pressable onPress={() => selectDate(null)} style={styles.quickChip}>
                      <RNText style={styles.quickChipText}>Clear</RNText>
                    </Pressable>
                  ) : null}
                </View>

                {/* Month Nav */}
                <View style={styles.monthHeader}>
                  <Pressable
                    onPress={() => {
                      if (viewMonth === 0) {
                        setViewMonth(11);
                        setViewYear((y) => y - 1);
                      } else {
                        setViewMonth((m) => m - 1);
                      }
                    }}
                    hitSlop={8}
                    style={styles.navBtn}
                  >
                    <Ionicons name="chevron-back" size={16} color={palette.fg} />
                  </Pressable>
                  <RNText style={styles.monthTitle}>
                    {MONTH_NAMES[viewMonth]} {viewYear}
                  </RNText>
                  <Pressable
                    onPress={() => {
                      if (viewMonth === 11) {
                        setViewMonth(0);
                        setViewYear((y) => y + 1);
                      } else {
                        setViewMonth((m) => m + 1);
                      }
                    }}
                    hitSlop={8}
                    style={styles.navBtn}
                  >
                    <Ionicons name="chevron-forward" size={16} color={palette.fg} />
                  </Pressable>
                </View>

                <View style={styles.dowRow}>
                  {[
                    { k: "m", l: "M" },
                    { k: "t1", l: "T" },
                    { k: "w", l: "W" },
                    { k: "t2", l: "T" },
                    { k: "f", l: "F" },
                    { k: "s1", l: "S" },
                    { k: "s2", l: "S" },
                  ].map((d) => (
                    <RNText key={d.k} style={styles.dowText}>
                      {d.l}
                    </RNText>
                  ))}
                </View>

                <View style={styles.weeksCol}>
                  {weeks.map((week, wIdx) => (
                    <View key={`wk-${week[0]?.key ?? wIdx}`} style={styles.weekRow}>
                      {week.map((slot) => {
                        if (!slot.dayNum || !slot.dateStr) {
                          return <View key={slot.key} style={styles.dayEmpty} />;
                        }
                        const selected = value === slot.dateStr;
                        const isToday = slot.dateStr === todayStr;
                        return (
                          <Pressable
                            key={slot.key}
                            onPress={() => selectDate(slot.dateStr)}
                            style={[
                              styles.dayCell,
                              selected && styles.dayCellSelected,
                              isToday && !selected && styles.dayCellToday,
                            ]}
                          >
                            <RNText style={[styles.dayText, selected && styles.dayTextSelected]}>
                              {slot.dayNum}
                            </RNText>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>

                {onRecurrenceChange ? (
                  <Pressable onPress={() => setSheetView("repeat")} style={styles.repeatRow}>
                    <View style={styles.repeatRowLeft}>
                      <Ionicons name="repeat" size={16} color={palette.fgMuted} />
                      <RNText style={styles.repeatRowLabel}>Repeat</RNText>
                    </View>
                    <View style={styles.repeatRowRight}>
                      <RNText numberOfLines={1} style={styles.repeatRowValue}>
                        {formatRecurrenceLabel(recurrence)}
                      </RNText>
                      <Ionicons name="chevron-forward" size={15} color={palette.fgMuted} />
                    </View>
                  </Pressable>
                ) : null}
              </>
            )}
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
    triggerText: { flex: 1, fontSize: 15, color: palette.fg, fontFamily: MONO_FONT },
    triggerPlaceholder: { color: palette.fgSubtle, fontFamily: undefined },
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
      gap: 14,
    },
    sheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    sheetTitle: { fontSize: 16, fontWeight: "700", color: palette.fg },
    quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    quickChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    quickChipActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    quickChipText: { fontSize: 12, fontWeight: "600", color: palette.fg },
    quickChipTextActive: { color: palette.invertedFg },
    monthHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    navBtn: {
      width: 30,
      height: 30,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
    },
    monthTitle: { fontSize: 15, fontWeight: "700", color: palette.fg },
    dowRow: { flexDirection: "row", gap: 6 },
    dowText: {
      flex: 1,
      textAlign: "center",
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "600",
      color: palette.fgMuted,
    },
    weeksCol: { gap: 6 },
    weekRow: { flexDirection: "row", gap: 6 },
    dayEmpty: { flex: 1, height: 36 },
    dayCell: {
      flex: 1,
      height: 36,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.surfaceAlt,
    },
    dayCellSelected: { backgroundColor: palette.invertedBg },
    dayCellToday: { borderWidth: 1.5, borderColor: palette.fg },
    dayText: { fontFamily: MONO_FONT, fontSize: 13, fontWeight: "700", color: palette.fg },
    dayTextSelected: { color: palette.invertedFg },
    repeatBadge: {
      paddingHorizontal: 5,
      paddingVertical: 2,
      borderRadius: 6,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
    },
    backTitleRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    repeatRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      gap: 8,
    },
    repeatRowLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
    repeatRowLabel: { fontSize: 14, fontWeight: "600", color: palette.fg },
    repeatRowRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      flex: 1,
      justifyContent: "flex-end",
    },
    repeatRowValue: { fontSize: 13.5, color: palette.fgMuted, flexShrink: 1 },
  });

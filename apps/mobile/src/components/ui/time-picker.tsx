import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { Button } from "./button";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
const QUICK_TIMES = ["09:00", "12:00", "18:00", "21:30", "22:00"];

/** Rendered height of one `numRow`: `paddingVertical: 9` * 2 plus the ~18px
 *  line box of `numText` (fontSize 15). Kept in sync with `styles.numRow`. */
const ITEM_HEIGHT = 36;

export function TimePicker({
  label,
  value,
  onChange,
  placeholder = "Select time...",
  clearable = true,
  error,
}: {
  label?: string;
  value: string | null;
  onChange: (hhmm: string | null) => void;
  placeholder?: string;
  clearable?: boolean;
  error?: string;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [hour, setHour] = useState("18");
  const [minute, setMinute] = useState("00");
  const hourScrollRef = useRef<ScrollView | null>(null);
  const minuteScrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    if (!open) return;
    if (value && /^\d{2}:\d{2}$/.test(value)) {
      const [h, m] = value.split(":");
      setHour(h ?? "18");
      setMinute(m ?? "00");
    } else {
      setHour("18");
      setMinute("00");
    }
  }, [open, value]);

  // Scroll both columns to the selected value when the sheet opens, so a time
  // read back from storage (ICS import, time block, non-5-minute minute) is
  // visible and highlighted instead of sitting off-screen below the fold.
  // `ScrollView` exposes `scrollTo({ y })` (not FlatList's `scrollToOffset`).
  useEffect(() => {
    if (!open) return;
    hourScrollRef.current?.scrollTo({ y: Number(hour) * ITEM_HEIGHT, animated: false });
    minuteScrollRef.current?.scrollTo({ y: Number(minute) * ITEM_HEIGHT, animated: false });
  }, [open, hour, minute]);

  function confirm(hhmm: string | null) {
    onChange(hhmm);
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
        <Ionicons name="time-outline" size={16} color={palette.fgMuted} />
        <RNText numberOfLines={1} style={[styles.triggerText, !value && styles.triggerPlaceholder]}>
          {value || placeholder}
        </RNText>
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
          <View style={[styles.sheet, { paddingBottom: Math.max(20, insets.bottom + 12) }]}>
            <View style={styles.sheetHeader}>
              <RNText style={styles.sheetTitle}>{label || "Select Time"}</RNText>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={palette.fg} />
              </Pressable>
            </View>

            <View style={styles.quickRow}>
              {QUICK_TIMES.map((t) => (
                <Pressable
                  key={t}
                  onPress={() => confirm(t)}
                  style={[styles.quickChip, value === t && styles.quickChipActive]}
                >
                  <RNText style={[styles.quickChipText, value === t && styles.quickChipTextActive]}>
                    {t}
                  </RNText>
                </Pressable>
              ))}
              {clearable ? (
                <Pressable onPress={() => confirm(null)} style={styles.quickChip}>
                  <RNText style={styles.quickChipText}>Clear</RNText>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.columnsRow}>
              <View style={styles.colBox}>
                <RNText style={styles.colLabel}>Hour</RNText>
                <ScrollView
                  ref={hourScrollRef}
                  style={styles.colScroll}
                  showsVerticalScrollIndicator={false}
                >
                  {HOURS.map((h) => {
                    const active = hour === h;
                    return (
                      <Pressable
                        key={h}
                        onPress={() => setHour(h)}
                        style={[styles.numRow, active && styles.numRowActive]}
                      >
                        <RNText style={[styles.numText, active && styles.numTextActive]}>
                          {h}
                        </RNText>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              <RNText style={styles.colon}>:</RNText>

              <View style={styles.colBox}>
                <RNText style={styles.colLabel}>Minute</RNText>
                <ScrollView
                  ref={minuteScrollRef}
                  style={styles.colScroll}
                  showsVerticalScrollIndicator={false}
                >
                  {MINUTES.map((m) => {
                    const active = minute === m;
                    return (
                      <Pressable
                        key={m}
                        onPress={() => setMinute(m)}
                        style={[styles.numRow, active && styles.numRowActive]}
                      >
                        <RNText style={[styles.numText, active && styles.numTextActive]}>
                          {m}
                        </RNText>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            </View>

            <Button
              label={`Confirm (${hour}:${minute})`}
              onPress={() => confirm(`${hour}:${minute}`)}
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
    quickChipText: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: "600", color: palette.fg },
    quickChipTextActive: { color: palette.invertedFg },
    columnsRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    colBox: { flex: 1, gap: 6 },
    colLabel: { fontSize: 11, fontWeight: "600", color: palette.fgMuted, textAlign: "center" },
    colScroll: {
      height: 180,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      backgroundColor: palette.surfaceAlt,
    },
    numRow: { paddingVertical: 9, alignItems: "center" },
    numRowActive: { backgroundColor: palette.invertedBg },
    numText: { fontFamily: MONO_FONT, fontSize: 15, fontWeight: "600", color: palette.fg },
    numTextActive: { color: palette.invertedFg },
    colon: {
      fontFamily: MONO_FONT,
      fontSize: 22,
      fontWeight: "800",
      color: palette.fg,
      paddingTop: 18,
    },
  });

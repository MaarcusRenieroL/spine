import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BW, MONO_FONT } from "../../theme/bw";
import { Button } from "./button";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];
const QUICK_TIMES = ["09:00", "12:00", "18:00", "21:30", "22:00"];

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
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [hour, setHour] = useState("18");
  const [minute, setMinute] = useState("00");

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
        <Ionicons name="time-outline" size={16} color={BW.fgMuted} />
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
            <Ionicons name="close-circle" size={16} color={BW.fgSubtle} />
          </Pressable>
        ) : (
          <Ionicons name="chevron-down" size={16} color={BW.fgMuted} />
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
                <Ionicons name="close" size={20} color={BW.fg} />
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
                <ScrollView style={styles.colScroll} showsVerticalScrollIndicator={false}>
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
                <ScrollView style={styles.colScroll} showsVerticalScrollIndicator={false}>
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

const styles = StyleSheet.create({
  wrap: { width: "100%", gap: 5 },
  label: { color: BW.fgMuted, fontSize: 12.5, fontWeight: "500" },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    backgroundColor: BW.surfaceAlt,
    borderWidth: 1,
    borderColor: BW.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    gap: 8,
  },
  triggerError: { borderColor: BW.danger },
  triggerText: { flex: 1, fontSize: 15, color: BW.fg, fontFamily: MONO_FONT },
  triggerPlaceholder: { color: BW.fgSubtle, fontFamily: undefined },
  errorText: { color: BW.danger, fontSize: 12, fontWeight: "500" },
  pressed: { opacity: 0.72 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: BW.surface,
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
  sheetTitle: { fontSize: 16, fontWeight: "700", color: BW.fg },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surfaceAlt,
  },
  quickChipActive: { backgroundColor: BW.invertedBg, borderColor: BW.invertedBg },
  quickChipText: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: "600", color: BW.fg },
  quickChipTextActive: { color: BW.invertedFg },
  columnsRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  colBox: { flex: 1, gap: 6 },
  colLabel: { fontSize: 11, fontWeight: "600", color: BW.fgMuted, textAlign: "center" },
  colScroll: {
    height: 180,
    borderWidth: 1,
    borderColor: BW.border,
    borderRadius: 12,
    backgroundColor: BW.surfaceAlt,
  },
  numRow: { paddingVertical: 9, alignItems: "center" },
  numRowActive: { backgroundColor: BW.invertedBg },
  numText: { fontFamily: MONO_FONT, fontSize: 15, fontWeight: "600", color: BW.fg },
  numTextActive: { color: BW.invertedFg },
  colon: { fontFamily: MONO_FONT, fontSize: 22, fontWeight: "800", color: BW.fg, paddingTop: 18 },
});

import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { Input } from "./input";
import { Text } from "./text";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  subtitle?: string;
  count?: number;
}

export function Select<T extends string = string>({
  label,
  value,
  options,
  onChange,
  placeholder = "Select...",
  searchable,
  error,
}: {
  label?: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  searchable?: boolean;
  error?: string;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const showSearch = searchable ?? options.length >= 6;
  const selectedOpt = options.find((o) => o.value === value);
  const filtered = query.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  return (
    <View style={styles.wrap}>
      {label ? <RNText style={[styles.label, { color: palette.fgMuted }]}>{label}</RNText> : null}
      <Pressable
        onPress={() => {
          setQuery("");
          setOpen(true);
        }}
        style={({ pressed }) => [
          styles.trigger,
          { backgroundColor: palette.elevated, borderColor: palette.border },
          open && { backgroundColor: palette.card, borderColor: palette.fg },
          error ? { borderColor: palette.danger } : null,
          pressed && styles.pressed,
        ]}
      >
        <RNText
          numberOfLines={1}
          style={[styles.triggerText, { color: selectedOpt ? palette.fg : palette.fgSubtle }]}
        >
          {selectedOpt ? selectedOpt.label : placeholder}
        </RNText>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={palette.fgMuted} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: palette.card,
                borderColor: palette.borderStrong,
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: palette.borderStrong }]} />
            </View>
            <View style={[styles.sheetHeader, { borderBottomColor: palette.border }]}>
              <RNText style={[styles.sheetTitle, { color: palette.fg }]} numberOfLines={1}>
                {label ?? placeholder}
              </RNText>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={palette.fgMuted} />
              </Pressable>
            </View>
            {showSearch ? (
              <View style={[styles.searchWrap, { borderBottomColor: palette.border }]}>
                <Input
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Filter..."
                  clearable
                  leftIcon={<Ionicons name="search-outline" size={14} color={palette.fgMuted} />}
                />
              </View>
            ) : null}
            <ScrollView style={styles.menuScroll} keyboardShouldPersistTaps="handled">
              {filtered.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <Text variant="muted">No matching options</Text>
                </View>
              ) : (
                filtered.map((opt, idx) => {
                  const active = opt.value === value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      style={({ pressed }) => [
                        styles.optionRow,
                        active && { backgroundColor: palette.elevated },
                        idx < filtered.length - 1 && {
                          borderBottomWidth: 1,
                          borderBottomColor: palette.border,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.optionTextWrap}>
                        <RNText
                          numberOfLines={2}
                          style={[
                            styles.optionLabel,
                            { color: palette.fg },
                            active && styles.optionLabelActive,
                          ]}
                        >
                          {opt.label}
                          {opt.count !== undefined ? ` (${opt.count})` : ""}
                        </RNText>
                        {opt.subtitle ? (
                          <RNText
                            numberOfLines={2}
                            style={[styles.optionSub, { color: palette.fgMuted }]}
                          >
                            {opt.subtitle}
                          </RNText>
                        ) : null}
                      </View>
                      {active ? <Ionicons name="checkmark" size={18} color={palette.fg} /> : null}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      {error ? (
        <RNText style={[styles.errorText, { color: palette.danger }]}>{error}</RNText>
      ) : null}
    </View>
  );
}

export function MultiSelect<T extends string = string>({
  label,
  selected,
  options,
  onToggle,
  placeholder = "All",
  searchable,
  error,
}: {
  label?: string;
  selected: readonly T[];
  options: readonly SelectOption<T>[];
  onToggle: (value: T) => void;
  placeholder?: string;
  searchable?: boolean;
  error?: string;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const showSearch = searchable ?? options.length >= 6;
  const labelMap = new Map(options.map((o) => [o.value, o.label]));
  const summary =
    selected.length === 0
      ? placeholder
      : selected.length <= 2
        ? selected.map((v) => labelMap.get(v) ?? v).join(", ")
        : `${selected.length} selected`;

  const filtered = query.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  return (
    <View style={styles.wrap}>
      {label ? <RNText style={[styles.label, { color: palette.fgMuted }]}>{label}</RNText> : null}
      <Pressable
        onPress={() => {
          setQuery("");
          setOpen(true);
        }}
        style={({ pressed }) => [
          styles.trigger,
          { backgroundColor: palette.elevated, borderColor: palette.border },
          open && { backgroundColor: palette.card, borderColor: palette.fg },
          error ? { borderColor: palette.danger } : null,
          pressed && styles.pressed,
        ]}
      >
        <RNText
          numberOfLines={1}
          style={[
            styles.triggerText,
            { color: selected.length === 0 ? palette.fgSubtle : palette.fg },
          ]}
        >
          {summary}
        </RNText>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={palette.fgMuted} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: palette.card,
                borderColor: palette.borderStrong,
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: palette.borderStrong }]} />
            </View>
            <View style={[styles.sheetHeader, { borderBottomColor: palette.border }]}>
              <RNText style={[styles.sheetTitle, { color: palette.fg }]} numberOfLines={1}>
                {label ?? placeholder}
              </RNText>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <RNText style={[styles.doneLink, { color: palette.fg }]}>Done</RNText>
              </Pressable>
            </View>
            {showSearch ? (
              <View style={[styles.searchWrap, { borderBottomColor: palette.border }]}>
                <Input
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Filter..."
                  clearable
                  leftIcon={<Ionicons name="search-outline" size={14} color={palette.fgMuted} />}
                />
              </View>
            ) : null}
            <ScrollView style={styles.menuScroll} keyboardShouldPersistTaps="handled">
              {filtered.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <Text variant="muted">No matching options</Text>
                </View>
              ) : (
                filtered.map((opt, idx) => {
                  const active = selected.includes(opt.value);
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => onToggle(opt.value)}
                      style={({ pressed }) => [
                        styles.optionRow,
                        active && { backgroundColor: palette.elevated },
                        idx < filtered.length - 1 && {
                          borderBottomWidth: 1,
                          borderBottomColor: palette.border,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.optionTextWrap}>
                        <RNText
                          numberOfLines={2}
                          style={[
                            styles.optionLabel,
                            { color: palette.fg },
                            active && styles.optionLabelActive,
                          ]}
                        >
                          {opt.label}
                          {opt.count !== undefined ? ` (${opt.count})` : ""}
                        </RNText>
                        {opt.subtitle ? (
                          <RNText
                            numberOfLines={2}
                            style={[styles.optionSub, { color: palette.fgMuted }]}
                          >
                            {opt.subtitle}
                          </RNText>
                        ) : null}
                      </View>
                      {active ? <Ionicons name="checkmark" size={18} color={palette.fg} /> : null}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      {error ? (
        <RNText style={[styles.errorText, { color: palette.danger }]}>{error}</RNText>
      ) : null}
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
      justifyContent: "space-between",
      minHeight: 44,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      gap: 8,
    },
    errorText: {
      color: palette.danger,
      fontSize: 12,
      fontWeight: "500",
    },
    triggerText: { flex: 1, fontSize: 15, color: palette.fg },
    pressed: { opacity: 0.7 },
    sheetBackdrop: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(9, 9, 11, 0.36)",
    },
    sheet: {
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      borderTopWidth: 1,
      maxHeight: "72%",
      overflow: "hidden",
    },
    sheetHandleWrap: {
      alignItems: "center",
      paddingTop: 10,
      paddingBottom: 4,
    },
    sheetHandle: {
      width: 36,
      height: 4,
      borderRadius: 2,
    },
    sheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: 1,
      gap: 12,
    },
    sheetTitle: { flex: 1, fontSize: 16, fontWeight: "700" },
    doneLink: { fontSize: 14, fontWeight: "700" },
    searchWrap: {
      padding: 10,
      borderBottomWidth: 1,
    },
    menuScroll: {
      maxHeight: 360,
    },
    optionRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 13,
      gap: 12,
    },
    optionTextWrap: { flex: 1, gap: 2 },
    optionLabel: { fontSize: 15, fontWeight: "400" },
    optionLabelActive: { fontWeight: "600" },
    optionSub: { fontSize: 12 },
    emptyWrap: { padding: 18, alignItems: "center" },
  });

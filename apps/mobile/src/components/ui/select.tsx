import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import {
  Dimensions,
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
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

interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MAX_MENU_HEIGHT = 240;

function computeMenuPosition(rect: AnchorRect): {
  top: number;
  left: number;
  width: number;
} {
  const { width: windowWidth, height: windowHeight } = Dimensions.get("window");
  const fitsBelow = rect.y + rect.height + 4 + MAX_MENU_HEIGHT <= windowHeight - 16;
  const top = fitsBelow ? rect.y + rect.height + 4 : Math.max(16, rect.y - MAX_MENU_HEIGHT - 4);
  const width = Math.min(windowWidth - 32, Math.max(rect.width, 240));
  const left = Math.max(16, Math.min(rect.x, windowWidth - width - 16));
  return { top, left, width };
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
  const triggerRef = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<AnchorRect | null>(null);
  const [query, setQuery] = useState("");

  const showSearch = searchable ?? options.length >= 6;
  const selectedOpt = options.find((o) => o.value === value);
  const filtered = query.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  function handleOpen() {
    setQuery("");
    if (triggerRef.current) {
      triggerRef.current.measureInWindow((x, y, width, height) => {
        setRect({ x, y, width, height });
        setOpen(true);
      });
    } else {
      setOpen(true);
    }
  }

  const pos = rect
    ? computeMenuPosition(rect)
    : { top: 120, left: 16, width: Math.min(Dimensions.get("window").width - 32, 320) };

  return (
    <View style={styles.wrap}>
      {label ? <RNText style={[styles.label, { color: palette.fgMuted }]}>{label}</RNText> : null}
      <View ref={triggerRef} collapsable={false}>
        <Pressable
          onPress={handleOpen}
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
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdropWrap}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.menu,
              {
                top: pos.top,
                left: pos.left,
                width: pos.width,
                backgroundColor: palette.card,
                borderColor: palette.borderStrong,
              },
            ]}
          >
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
                      {active ? <Ionicons name="checkmark" size={16} color={palette.fg} /> : null}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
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
  const triggerRef = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<AnchorRect | null>(null);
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

  function handleOpen() {
    setQuery("");
    if (triggerRef.current) {
      triggerRef.current.measureInWindow((x, y, width, height) => {
        setRect({ x, y, width, height });
        setOpen(true);
      });
    } else {
      setOpen(true);
    }
  }

  const pos = rect
    ? computeMenuPosition(rect)
    : { top: 120, left: 16, width: Math.min(Dimensions.get("window").width - 32, 320) };

  return (
    <View style={styles.wrap}>
      {label ? <RNText style={[styles.label, { color: palette.fgMuted }]}>{label}</RNText> : null}
      <View ref={triggerRef} collapsable={false}>
        <Pressable
          onPress={handleOpen}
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
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdropWrap}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.menu,
              {
                top: pos.top,
                left: pos.left,
                width: pos.width,
                backgroundColor: palette.card,
                borderColor: palette.borderStrong,
              },
            ]}
          >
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
                      {active ? <Ionicons name="checkmark" size={16} color={palette.fg} /> : null}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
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
    triggerOpen: {
      backgroundColor: palette.surface,
      borderColor: palette.fg,
    },
    triggerError: {
      borderColor: palette.danger,
    },
    errorText: {
      color: palette.danger,
      fontSize: 12,
      fontWeight: "500",
    },
    triggerText: { flex: 1, fontSize: 15, color: palette.fg },
    triggerPlaceholder: { color: palette.fgSubtle },
    pressed: { opacity: 0.7 },
    backdropWrap: {
      flex: 1,
      backgroundColor: "rgba(9, 9, 11, 0.14)",
    },
    menu: {
      position: "absolute",
      maxHeight: MAX_MENU_HEIGHT,
      backgroundColor: palette.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      shadowColor: "#000000",
      shadowOpacity: 0.12,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
      overflow: "hidden",
    },
    searchWrap: {
      padding: 8,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    menuScroll: {
      maxHeight: MAX_MENU_HEIGHT,
    },
    optionRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingVertical: 11,
      gap: 10,
    },
    optionRowActive: {
      backgroundColor: palette.surfaceAlt,
    },
    optionBorder: {
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    optionLabel: { flex: 1, fontSize: 14.5, color: palette.fg, fontWeight: "400" },
    optionLabelActive: { fontWeight: "600" },
    emptyWrap: { padding: 14, alignItems: "center" },
  });

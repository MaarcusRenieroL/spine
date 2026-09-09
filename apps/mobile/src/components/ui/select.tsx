import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BW } from "../../theme/bw";
import { NavHeader } from "../primitives";
import { Button } from "./button";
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
}: {
  label?: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const showSearch = searchable ?? options.length >= 6;
  const selectedOpt = options.find((o) => o.value === value);
  const filtered = query.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  return (
    <View style={styles.wrap}>
      {label ? <RNText style={styles.label}>{label}</RNText> : null}
      <Pressable
        onPress={() => {
          setQuery("");
          setOpen(true);
        }}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <RNText
          numberOfLines={1}
          style={[styles.triggerText, !selectedOpt && styles.triggerPlaceholder]}
        >
          {selectedOpt ? selectedOpt.label : placeholder}
        </RNText>
        <Ionicons name="chevron-down" size={16} color={BW.fgMuted} />
      </Pressable>

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title={label ?? "Select Option"}
            right={
              <Button label="Close" variant="ghost" size="sm" onPress={() => setOpen(false)} />
            }
          />
          <View style={styles.modalContent}>
            {showSearch ? (
              <Input
                value={query}
                onChangeText={setQuery}
                placeholder="Filter options..."
                clearable
                leftIcon={<Ionicons name="search-outline" size={16} color={BW.fgMuted} />}
              />
            ) : null}
            <ScrollView contentContainerStyle={styles.list}>
              {filtered.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <Text variant="muted">No matching options.</Text>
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
                        idx < filtered.length - 1 && styles.optionBorder,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.optionTextWrap}>
                        <RNText style={[styles.optionLabel, active && styles.optionLabelActive]}>
                          {opt.label}
                          {opt.count !== undefined ? ` (${opt.count})` : ""}
                        </RNText>
                        {opt.subtitle ? (
                          <RNText style={styles.optionSubtitle}>{opt.subtitle}</RNText>
                        ) : null}
                      </View>
                      {active ? <Ionicons name="checkmark" size={18} color={BW.fg} /> : null}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>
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
}: {
  label?: string;
  selected: readonly T[];
  options: readonly SelectOption<T>[];
  onToggle: (value: T) => void;
  placeholder?: string;
  searchable?: boolean;
}) {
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
      {label ? <RNText style={styles.label}>{label}</RNText> : null}
      <Pressable
        onPress={() => {
          setQuery("");
          setOpen(true);
        }}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <RNText
          numberOfLines={1}
          style={[styles.triggerText, selected.length === 0 && styles.triggerPlaceholder]}
        >
          {summary}
        </RNText>
        <Ionicons name="chevron-down" size={16} color={BW.fgMuted} />
      </Pressable>

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title={label ?? "Select Options"}
            right={<Button label="Done" size="sm" onPress={() => setOpen(false)} />}
          />
          <View style={styles.modalContent}>
            {showSearch ? (
              <Input
                value={query}
                onChangeText={setQuery}
                placeholder="Filter options..."
                clearable
                leftIcon={<Ionicons name="search-outline" size={16} color={BW.fgMuted} />}
              />
            ) : null}
            <ScrollView contentContainerStyle={styles.list}>
              {filtered.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <Text variant="muted">No matching options.</Text>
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
                        idx < filtered.length - 1 && styles.optionBorder,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.optionTextWrap}>
                        <RNText style={[styles.optionLabel, active && styles.optionLabelActive]}>
                          {opt.label}
                          {opt.count !== undefined ? ` (${opt.count})` : ""}
                        </RNText>
                        {opt.subtitle ? (
                          <RNText style={styles.optionSubtitle}>{opt.subtitle}</RNText>
                        ) : null}
                      </View>
                      <Ionicons
                        name={active ? "checkbox" : "square-outline"}
                        size={20}
                        color={active ? BW.fg : BW.fgSubtle}
                      />
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </SafeAreaView>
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
    justifyContent: "space-between",
    minHeight: 44,
    backgroundColor: BW.surfaceAlt,
    borderWidth: 1,
    borderColor: BW.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    gap: 8,
  },
  triggerText: { flex: 1, fontSize: 15, color: BW.fg },
  triggerPlaceholder: { color: BW.fgSubtle },
  pressed: { opacity: 0.7 },
  modalSafe: { flex: 1, backgroundColor: BW.bg },
  modalContent: { flex: 1, padding: 20, gap: 12 },
  list: {
    backgroundColor: BW.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BW.border,
    overflow: "hidden",
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  optionBorder: {
    borderBottomWidth: 1,
    borderBottomColor: BW.border,
  },
  optionTextWrap: { flex: 1, gap: 2 },
  optionLabel: { fontSize: 15, color: BW.fg, fontWeight: "400" },
  optionLabelActive: { fontWeight: "600" },
  optionSubtitle: { fontSize: 12.5, color: BW.fgMuted },
  emptyWrap: { padding: 18, alignItems: "center" },
});

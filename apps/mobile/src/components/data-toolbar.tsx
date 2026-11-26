import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { type FacetGroup, buildActiveFilterChips, countActiveFilters } from "../lib/table-filter";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";
import { NavHeader, SectionLabel, SegmentedControl } from "./primitives";
import { Button, Input, MultiSelect, Select } from "./ui";

export interface SortOption<F extends string = string> {
  field: F;
  label: string;
}

export function DataToolbar<F extends string = string>({
  searchQuery,
  onSearchChange,
  searchPlaceholder = "Search...",
  facets,
  onToggleFacet,
  sortField,
  sortDir,
  sortOptions,
  onSortChange,
  onResetAll,
}: {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchPlaceholder?: string;
  facets: readonly FacetGroup[];
  onToggleFacet: (groupId: string, value: string) => void;
  sortField: F;
  sortDir: "asc" | "desc";
  sortOptions: readonly SortOption<F>[];
  onSortChange: (field: F, dir: "asc" | "desc") => void;
  onResetAll: () => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const [sheetOpen, setSheetOpen] = useState(false);

  const activeChips = buildActiveFilterChips(facets);
  const activeFilterCount = facets.reduce((sum, g) => sum + g.selected.length, 0);
  const totalActive = countActiveFilters(facets, searchQuery);

  return (
    <View style={styles.root}>
      <View style={styles.toolbarRow}>
        <View style={styles.searchWrap}>
          <Input
            value={searchQuery}
            onChangeText={onSearchChange}
            placeholder={searchPlaceholder}
            clearable
            leftIcon={<Ionicons name="search-outline" size={16} color={palette.fgMuted} />}
          />
        </View>

        <Pressable
          onPress={() => setSheetOpen(true)}
          accessibilityLabel="Filter and sort"
          style={({ pressed }) => [
            styles.iconBtn,
            activeFilterCount > 0 && styles.iconBtnActive,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name="options-outline"
            size={18}
            color={activeFilterCount > 0 ? palette.invertedFg : palette.fg}
          />
          {activeFilterCount > 0 ? (
            <View style={styles.countDot}>
              <RNText style={styles.countDotText}>{activeFilterCount}</RNText>
            </View>
          ) : null}
        </Pressable>
      </View>

      {activeChips.length > 0 || totalActive > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {activeChips.map((chip) => (
            <Pressable
              key={`${chip.groupId}:${chip.value}`}
              onPress={() => onToggleFacet(chip.groupId, chip.value)}
              style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
            >
              <RNText style={styles.chipText}>
                {chip.groupLabel}: {chip.label}
              </RNText>
              <Ionicons name="close" size={13} color={palette.fgMuted} />
            </Pressable>
          ))}
          {totalActive > 1 ? (
            <Pressable
              onPress={onResetAll}
              style={({ pressed }) => [styles.clearChip, pressed && styles.pressed]}
            >
              <RNText style={styles.clearChipText}>Reset</RNText>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : null}

      <Modal
        visible={sheetOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSheetOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title="Filter & Sort"
            right={<Button label="Done" size="sm" onPress={() => setSheetOpen(false)} />}
          />
          <ScrollView contentContainerStyle={styles.modalBody}>
            {facets.length > 0 ? <SectionLabel label="Filters" /> : null}
            {facets.map((group) => (
              <MultiSelect
                key={group.id}
                label={group.label}
                selected={group.selected}
                options={group.options}
                onToggle={(value) => onToggleFacet(group.id, value)}
              />
            ))}

            <SectionLabel label="Sorting" />
            <Select<F>
              label="Sort By"
              value={sortField}
              options={sortOptions.map((o) => ({ value: o.field, label: o.label }))}
              onChange={(nextField) => onSortChange(nextField, sortDir)}
            />

            <View style={styles.section}>
              <RNText style={styles.subLabel}>Order</RNText>
              <SegmentedControl<"desc" | "asc">
                value={sortDir}
                onChange={(nextDir) => onSortChange(sortField, nextDir)}
                options={[
                  { value: "desc", label: "Newest first" },
                  { value: "asc", label: "Oldest first" },
                ]}
              />
            </View>

            <View style={styles.resetWrap}>
              <Button
                label="Reset All Filters"
                variant="outline"
                onPress={() => {
                  onResetAll();
                  setSheetOpen(false);
                }}
              />
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    root: { gap: 8 },
    toolbarRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    searchWrap: { flex: 1 },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
    },
    iconBtnActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    countDot: {
      position: "absolute",
      top: 4,
      right: 4,
      minWidth: 15,
      height: 15,
      borderRadius: 8,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 3,
    },
    countDotText: { fontSize: 9, fontWeight: "700", color: palette.fg },
    chipsRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    chipText: { fontSize: 12, fontWeight: "500", color: palette.fg },
    clearChip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: palette.surfaceAlt,
    },
    clearChipText: { fontSize: 12, fontWeight: "600", color: palette.fgMuted },
    modalSafe: { flex: 1, backgroundColor: palette.bg },
    modalBody: { padding: 20, gap: 14 },
    section: { gap: 6 },
    subLabel: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "500" },
    resetWrap: { marginTop: 8 },
    pressed: { opacity: 0.7 },
  });

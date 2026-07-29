import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { type FacetGroup, buildActiveFilterChips, countActiveFilters } from "../lib/table-filter";
import { BW } from "../theme/bw";
import { NavHeader, SectionLabel, SegmentedControl } from "./primitives";
import { Button, Input } from "./ui";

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
            leftIcon={<Ionicons name="search-outline" size={16} color={BW.fgMuted} />}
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
            color={activeFilterCount > 0 ? BW.invertedFg : BW.fg}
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
              <Ionicons name="close" size={13} color={BW.fgMuted} />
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

      <Modal visible={sheetOpen} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title="Filter & Sort"
            right={<Button label="Done" size="sm" onPress={() => setSheetOpen(false)} />}
          />
          <ScrollView contentContainerStyle={styles.modalBody}>
            {facets.map((group) => (
              <View key={group.id} style={styles.section}>
                <SectionLabel label={group.label} />
                <View style={styles.facetWrap}>
                  {group.options.map((opt) => {
                    const selected = group.selected.includes(opt.value);
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => onToggleFacet(group.id, opt.value)}
                        style={({ pressed }) => [
                          styles.facetChip,
                          selected && styles.facetChipSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        <RNText
                          style={[styles.facetChipText, selected && styles.facetChipTextSelected]}
                        >
                          {opt.label}
                          {opt.count !== undefined ? ` (${opt.count})` : ""}
                        </RNText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}

            <View style={styles.section}>
              <SectionLabel label="Sort By" />
              <SegmentedControl<F>
                value={sortField}
                onChange={(nextField) => onSortChange(nextField, sortDir)}
                options={sortOptions.map((o) => ({ value: o.field, label: o.label }))}
              />
            </View>

            <View style={styles.section}>
              <SectionLabel label="Order" />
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

const styles = StyleSheet.create({
  root: { gap: 8 },
  toolbarRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  searchWrap: { flex: 1 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  iconBtnActive: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  countDot: {
    position: "absolute",
    top: 4,
    right: 4,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: BW.surface,
    borderWidth: 1,
    borderColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  countDotText: { fontSize: 9, fontWeight: "700", color: BW.fg },
  chipsRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  chipText: { fontSize: 12, fontWeight: "500", color: BW.fg },
  clearChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: BW.surfaceAlt,
  },
  clearChipText: { fontSize: 12, fontWeight: "600", color: BW.fgMuted },
  modalSafe: { flex: 1, backgroundColor: BW.bg },
  modalBody: { padding: 20, gap: 18 },
  section: { gap: 8 },
  facetWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  facetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  facetChipSelected: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  facetChipText: { fontSize: 13, fontWeight: "500", color: BW.fg },
  facetChipTextSelected: { color: BW.invertedFg },
  resetWrap: { marginTop: 8 },
  pressed: { opacity: 0.7 },
});

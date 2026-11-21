import { Ionicons } from "@expo/vector-icons";
import type { GoalStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import {
  BulkActionBar,
  type Selection,
  SelectionCheckbox,
  bulkDeleteMessage,
  clearSelection,
  emptySelection,
  orderedSelection,
  pruneSelection,
  toggleSelection,
} from "../../components/bulk-actions";
import { DataToolbar, type SortOption } from "../../components/data-toolbar";
import { GoalFormModal } from "../../components/goals/goal-form-modal";
import { Screen } from "../../components/primitives";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  HeroBanner,
  LoadingState,
  Text,
} from "../../components/ui";
import { type GoalViewItem, useGoalsStore } from "../../state/goals-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

type StatusFilter = "ACTIVE" | "COMPLETED" | "PAUSED" | "ALL";
type GoalsSortField = "target_date" | "created_at_ms";

const GOALS_SORT_OPTIONS: readonly SortOption<GoalsSortField>[] = [
  { field: "target_date", label: "Target date" },
  { field: "created_at_ms", label: "Created" },
];

function sortGoalItems(
  list: GoalViewItem[],
  field: GoalsSortField,
  dir: "asc" | "desc",
): GoalViewItem[] {
  const sorted = [...list];
  sorted.sort((a, b) => {
    let cmp = 0;
    if (field === "target_date") {
      cmp = a.payload.target_date.localeCompare(b.payload.target_date);
    } else {
      cmp = a.record.created_at_ms - b.record.created_at_ms;
    }
    return dir === "asc" ? cmp : -cmp;
  });
  return sorted;
}

function formatGoalValue(item: GoalViewItem): string {
  const { payload, progress } = item;
  if (payload.is_currency_paise) {
    const cur = Math.round(progress.currentValue / 100).toLocaleString("en-IN");
    const tgt = Math.round(progress.targetValue / 100).toLocaleString("en-IN");
    return `₹${cur} / ₹${tgt}`;
  }
  if (payload.mode === "MILESTONE" && payload.auto_source === "NONE") {
    return `${progress.completedMilestones}/${progress.totalMilestones} milestones`;
  }
  return `${progress.currentValue}/${progress.targetValue} ${payload.unit}`;
}

function paceBadgeLabel(pace: GoalViewItem["progress"]["paceStatus"]): string {
  switch (pace) {
    case "AHEAD":
      return "Ahead";
    case "ON_TRACK":
      return "On Track";
    case "BEHIND":
      return "Behind";
    case "OVERDUE":
      return "Overdue";
    case "COMPLETED":
      return "Done";
  }
}

export function GoalsScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { goals, loading, saving, error, loadGoals, createGoal, clearError, deleteGoal } =
    useGoalsStore();

  const [filter, setFilter] = useState<StatusFilter>("ACTIVE");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortField, setSortField] = useState<GoalsSortField>("target_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [formOpen, setFormOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selection, setSelection] = useState<Selection>(emptySelection());

  function confirmBulkDelete(ids: string[]) {
    if (ids.length === 0) return;
    const message = bulkDeleteMessage(ids.length, "goal");
    Alert.alert(message.title, message.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          for (const id of ids) void deleteGoal(id);
          exitSelectionMode();
        },
      },
    ]);
  }

  useEffect(() => {
    void loadGoals();
  }, [loadGoals]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const byStatus =
      filter === "ALL" ? goals : goals.filter((g) => g.payload.status === (filter as GoalStatus));
    const bySearch = q
      ? byStatus.filter((g) => g.payload.title.toLowerCase().includes(q))
      : byStatus;
    return sortGoalItems(bySearch, sortField, sortDir);
  }, [goals, filter, searchQuery, sortField, sortDir]);

  const visibleGoalIds = useMemo(() => filtered.map((g) => g.record.id), [filtered]);

  useEffect(() => {
    if (selectionMode) {
      setSelection((prev) => pruneSelection(prev, visibleGoalIds));
    }
  }, [selectionMode, visibleGoalIds]);

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelection(clearSelection());
  };

  const activeGoals = goals.filter((g) => g.payload.status === "ACTIVE");
  const onTrackCount = activeGoals.filter(
    (g) => g.progress.paceStatus === "AHEAD" || g.progress.paceStatus === "ON_TRACK",
  ).length;
  const avgPercent =
    activeGoals.length > 0
      ? Math.round(activeGoals.reduce((acc, g) => acc + g.progress.percent, 0) / activeGoals.length)
      : 0;

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadGoals}
    >
      <View style={styles.container}>
        <HeroBanner
          kicker="Goals & Milestones"
          title={`${avgPercent}% Avg Progress`}
          right={
            <Pressable onPress={() => setFormOpen(true)} style={styles.heroAddBtn} hitSlop={8}>
              <Ionicons name="add" size={20} color={palette.invertedBg} />
            </Pressable>
          }
          metrics={[
            { label: "Active", value: `${activeGoals.length}` },
            { label: "On Pace", value: `${onTrackCount}` },
            { label: "Total", value: `${goals.length}` },
          ]}
        />

        <View style={styles.filterRow}>
          {(
            [
              { key: "ACTIVE", label: "Active" },
              { key: "COMPLETED", label: "Completed" },
              { key: "PAUSED", label: "Paused" },
              { key: "ALL", label: "All" },
            ] as const
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setFilter(tab.key)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <RNText style={[styles.filterText, active && styles.filterTextActive]}>
                  {tab.label}
                </RNText>
              </Pressable>
            );
          })}
        </View>

        {filtered.length > 0 || selectionMode ? (
          <View style={styles.selectRow}>
            <Button
              label={selectionMode ? "Cancel" : "Select"}
              size="sm"
              variant="outline"
              onPress={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
            />
          </View>
        ) : null}

        <ErrorBanner message={error} onRetry={() => void loadGoals()} onDismiss={clearError} />

        <DataToolbar<GoalsSortField>
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search goals..."
          facets={[]}
          onToggleFacet={() => {}}
          sortField={sortField}
          sortDir={sortDir}
          sortOptions={GOALS_SORT_OPTIONS}
          onSortChange={(field, dir) => {
            setSortField(field);
            setSortDir(dir);
          }}
          onResetAll={() => {
            setSearchQuery("");
            setFilter("ACTIVE");
            setSortField("target_date");
            setSortDir("asc");
          }}
        />

        {loading && goals.length === 0 ? (
          <LoadingState label="Loading goals..." />
        ) : goals.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text variant="subtitle">No Goals Yet</Text>
            <Text variant="muted">
              Set milestone, numeric (including INR targets), or habit-linked goals with a clear
              "Why" and Anti-Goals.
            </Text>
            <Button label="+ New Goal" onPress={() => setFormOpen(true)} />
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <Text variant="muted">No goals match this filter or search.</Text>
          </Card>
        ) : (
          filtered.map((item) => (
            <Pressable
              key={item.record.id}
              onPress={() =>
                selectionMode
                  ? setSelection((prev) => toggleSelection(prev, item.record.id))
                  : router.push(`/modules/goals/${item.record.id}`)
              }
              accessibilityRole={selectionMode ? "checkbox" : "button"}
              accessibilityState={
                selectionMode ? { checked: selection.has(item.record.id) } : undefined
              }
              accessibilityLabel={selectionMode ? `Select ${item.payload.title}` : undefined}
            >
              <Card style={styles.goalCard}>
                <View style={styles.goalHeader}>
                  {selectionMode ? (
                    <SelectionCheckbox
                      selected={selection.has(item.record.id)}
                      onToggle={() => setSelection((prev) => toggleSelection(prev, item.record.id))}
                      label={item.payload.title}
                    />
                  ) : null}
                  <View style={styles.badgeRow}>
                    <Badge label={item.payload.category} />
                    <Badge
                      label={paceBadgeLabel(item.progress.paceStatus)}
                      inverted={
                        item.progress.paceStatus === "AHEAD" ||
                        item.progress.paceStatus === "OVERDUE"
                      }
                    />
                  </View>
                  <RNText style={styles.percentText}>{item.progress.percent}%</RNText>
                </View>
                <Text variant="subtitle">{item.payload.title}</Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${item.progress.percent}%` }]} />
                </View>
                <View style={styles.goalFooter}>
                  <RNText style={styles.metaText}>{formatGoalValue(item)}</RNText>
                  <RNText style={styles.metaText}>
                    {item.progress.daysRemaining >= 0
                      ? `${item.progress.daysRemaining}d left`
                      : `${Math.abs(item.progress.daysRemaining)}d overdue`}
                  </RNText>
                </View>
              </Card>
            </Pressable>
          ))
        )}
      </View>

      <GoalFormModal
        visible={formOpen}
        saving={saving}
        onClose={() => setFormOpen(false)}
        onSave={async (input) => {
          await createGoal(input);
        }}
      />

      {selectionMode ? (
        <BulkActionBar
          count={selection.size}
          noun="goal"
          onExit={exitSelectionMode}
          actions={[
            {
              key: "delete",
              label: "Delete",
              destructive: true,
              onPress: () => confirmBulkDelete(orderedSelection(selection, visibleGoalIds)),
            },
          ]}
        />
      ) : null}
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { gap: 14 },
    summaryCard: { paddingVertical: 14 },
    summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    metric: { alignItems: "center", flex: 1 },
    metricValue: { fontSize: 20, fontWeight: "800", color: palette.fg },
    metricLabel: { fontSize: 11, color: palette.fgMuted, fontWeight: "600" },
    heroAddBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: palette.invertedFg,
      alignItems: "center",
      justifyContent: "center",
    },
    filterRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
    selectRow: { flexDirection: "row", justifyContent: "flex-end" },
    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    filterPillActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    filterText: { fontSize: 12.5, fontWeight: "600", color: palette.fgMuted },
    filterTextActive: { color: palette.invertedFg },
    errorBanner: {
      padding: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.surface,
    },
    errorText: { fontSize: 12.5, color: palette.danger, fontWeight: "600" },
    emptyCard: { gap: 10 },
    goalCard: { gap: 8 },
    goalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    badgeRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
    percentText: { fontSize: 16, fontWeight: "800", color: palette.fg, ...TABULAR_NUMS },
    progressTrack: {
      height: 7,
      borderRadius: 999,
      backgroundColor: palette.surfaceAlt,
      overflow: "hidden",
    },
    progressFill: { height: "100%", borderRadius: 999, backgroundColor: palette.invertedBg },
    goalFooter: { flexDirection: "row", justifyContent: "space-between" },
    metaText: { fontSize: 12, color: palette.fgMuted, fontWeight: "500" },
  });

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
import { ChipRow, HudCard, HudEmpty, HudHero, ProgressBar, StatTile } from "../../components/hud";
import { Screen } from "../../components/primitives";
import { Badge, Button, ErrorBanner, LoadingState, Text } from "../../components/ui";
import { type GoalViewItem, useGoalsStore } from "../../state/goals-store";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type StatusFilter = "ACTIVE" | "COMPLETED" | "PAUSED" | "ALL";
type GoalsSortField = "target_date" | "created_at_ms";

const STATUS_CHIPS: readonly { value: StatusFilter; label: string }[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "COMPLETED", label: "Completed" },
  { value: "PAUSED", label: "Paused" },
  { value: "ALL", label: "All" },
];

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
  const { summary: xpSummary, loadXp } = useXpStore();
  const goalsAccent = getModuleAccent("goals", palette.isDark).fg;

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
    void loadXp();
  }, [loadGoals, loadXp]);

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

  function paceAccentColor(pace: GoalViewItem["progress"]["paceStatus"]): string {
    switch (pace) {
      case "AHEAD":
        return palette.success;
      case "ON_TRACK":
        return goalsAccent;
      case "BEHIND":
        return palette.warning;
      case "OVERDUE":
        return palette.danger;
      case "COMPLETED":
        return palette.fgMuted;
    }
  }

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={() => {
        void loadGoals();
        void loadXp();
      }}
    >
      <View style={styles.container}>
        <HudHero
          kicker="Campaigns & Bosses"
          title={`${avgPercent}% Avg Progress`}
          summary={xpSummary}
          accent={goalsAccent}
          right={
            <Pressable
              onPress={() => setFormOpen(true)}
              style={[styles.heroAddBtn, { backgroundColor: goalsAccent }]}
              hitSlop={8}
              accessibilityLabel="New goal"
            >
              <Ionicons name="add" size={20} color={palette.accentFg} />
            </Pressable>
          }
          stats={[
            { label: "Active", value: `${activeGoals.length}`, color: goalsAccent },
            { label: "On Pace", value: `${onTrackCount}`, color: palette.success },
            { label: "Total", value: `${goals.length}` },
          ]}
        />

        <ChipRow options={STATUS_CHIPS} value={filter} onChange={setFilter} accent={goalsAccent} />

        <ErrorBanner message={error} onRetry={() => void loadGoals()} onDismiss={clearError} />

        <DataToolbar<GoalsSortField>
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search campaigns..."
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
          <LoadingState label="Loading campaigns..." />
        ) : goals.length === 0 ? (
          <HudEmpty
            icon="flag-outline"
            title="No Campaigns Yet"
            hint='Launch milestone, numeric (including INR targets), or habit-linked campaigns with a clear "Why" and Anti-Goals.'
            action={
              <Button label="+ New Campaign" variant="accent" onPress={() => setFormOpen(true)} />
            }
          />
        ) : filtered.length === 0 ? (
          <HudEmpty
            icon="search-outline"
            title="No Matching Campaigns"
            hint="Try clearing your search or switching the status filter."
            action={
              <Button
                label="Reset Filters"
                size="sm"
                variant="outline"
                onPress={() => {
                  setSearchQuery("");
                  setFilter("ALL");
                }}
              />
            }
          />
        ) : (
          filtered.map((item) => {
            const paceColor = paceAccentColor(item.progress.paceStatus);
            const isSelected = selection.has(item.record.id);
            const visibleMilestones = item.payload.milestones.slice(0, 3);
            const extraMilestones = Math.max(0, item.payload.milestones.length - 3);
            const daysLabel =
              item.progress.daysRemaining >= 0
                ? `${item.progress.daysRemaining}d left`
                : `${Math.abs(item.progress.daysRemaining)}d overdue`;

            return (
              <HudCard
                key={item.record.id}
                accent={isSelected ? palette.accent : paceColor}
                onPress={() =>
                  selectionMode
                    ? setSelection((prev) => toggleSelection(prev, item.record.id))
                    : router.push(`/modules/goals/${item.record.id}`)
                }
                onLongPress={() => {
                  if (!selectionMode) {
                    setSelectionMode(true);
                    setSelection((prev) => toggleSelection(prev, item.record.id));
                  }
                }}
                style={isSelected ? { borderColor: palette.accent } : undefined}
              >
                <View style={styles.goalHeader}>
                  {selectionMode ? (
                    <SelectionCheckbox
                      selected={isSelected}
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
                  <RNText style={[styles.percentText, { color: paceColor }, TABULAR_NUMS]}>
                    {item.progress.percent}%
                  </RNText>
                </View>

                <Text variant="subtitle">{item.payload.title}</Text>

                <ProgressBar pct={item.progress.percent} color={paceColor} height={9} />

                {item.payload.mode === "MILESTONE" && visibleMilestones.length > 0 ? (
                  <View style={styles.milestoneChips}>
                    {visibleMilestones.map((m) => (
                      <View
                        key={m.id}
                        style={[
                          styles.milestoneChip,
                          m.completed && {
                            borderColor: goalsAccent,
                            backgroundColor: palette.bgSecondary,
                          },
                        ]}
                      >
                        <Ionicons
                          name={m.completed ? "checkmark-circle" : "ellipse-outline"}
                          size={12}
                          color={m.completed ? goalsAccent : palette.fgMuted}
                        />
                        <RNText
                          style={[
                            styles.milestoneChipText,
                            m.completed && styles.milestoneChipDone,
                          ]}
                          numberOfLines={1}
                        >
                          {m.title}
                        </RNText>
                      </View>
                    ))}
                    {extraMilestones > 0 ? (
                      <View style={styles.milestoneChip}>
                        <RNText style={[styles.milestoneChipText, TABULAR_NUMS]}>
                          +{extraMilestones} more
                        </RNText>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.statsRow}>
                  <StatTile
                    icon="trophy-outline"
                    label="Progress"
                    value={formatGoalValue(item)}
                    color={paceColor}
                  />
                  <StatTile
                    icon="time-outline"
                    label="Timeline"
                    value={daysLabel}
                    color={item.progress.daysRemaining < 0 ? palette.danger : palette.fg}
                  />
                </View>
              </HudCard>
            );
          })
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
    heroAddBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    goalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    badgeRow: { flexDirection: "row", gap: 6, flexWrap: "wrap", flex: 1 },
    percentText: { fontSize: 18, fontWeight: "900", fontFamily: MONO_FONT },
    milestoneChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    milestoneChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
      maxWidth: "48%",
    },
    milestoneChipText: { fontSize: 11, fontWeight: "600", color: palette.fg },
    milestoneChipDone: { textDecorationLine: "line-through", color: palette.fgMuted },
    statsRow: { flexDirection: "row", gap: 8 },
  });

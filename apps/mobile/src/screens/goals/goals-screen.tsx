import { Ionicons } from "@expo/vector-icons";
import type { GoalStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { GoalFormModal } from "../../components/goals/goal-form-modal";
import { NavHeader, Screen } from "../../components/primitives";
import { Badge, Button, Card, Text } from "../../components/ui";
import { type GoalViewItem, useGoalsStore } from "../../state/goals-store";
import { BW } from "../../theme/bw";

type StatusFilter = "ACTIVE" | "COMPLETED" | "PAUSED" | "ALL";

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
  const router = useRouter();
  const { goals, saving, error, loadGoals, createGoal, seedSampleData } = useGoalsStore();

  const [filter, setFilter] = useState<StatusFilter>("ACTIVE");
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    void loadGoals();
  }, [loadGoals]);

  const filtered = useMemo(() => {
    if (filter === "ALL") return goals;
    return goals.filter((g) => g.payload.status === (filter as GoalStatus));
  }, [goals, filter]);

  const activeGoals = goals.filter((g) => g.payload.status === "ACTIVE");
  const onTrackCount = activeGoals.filter(
    (g) => g.progress.paceStatus === "AHEAD" || g.progress.paceStatus === "ON_TRACK",
  ).length;
  const avgPercent =
    activeGoals.length > 0
      ? Math.round(activeGoals.reduce((acc, g) => acc + g.progress.percent, 0) / activeGoals.length)
      : 0;

  return (
    <Screen contentStyle={{ paddingBottom: 108 }} header={<NavHeader title="Goals" />}>
      <View style={styles.container}>
        <Card style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.metric}>
              <RNText style={styles.metricValue}>{activeGoals.length}</RNText>
              <RNText style={styles.metricLabel}>Active</RNText>
            </View>
            <View style={styles.metric}>
              <RNText style={styles.metricValue}>{onTrackCount}</RNText>
              <RNText style={styles.metricLabel}>On Pace</RNText>
            </View>
            <View style={styles.metric}>
              <RNText style={styles.metricValue}>{avgPercent}%</RNText>
              <RNText style={styles.metricLabel}>Avg Progress</RNText>
            </View>
            <Pressable onPress={() => setFormOpen(true)} style={styles.addBtn}>
              <Ionicons name="add" size={20} color={BW.invertedFg} />
            </Pressable>
          </View>
        </Card>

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

        {error ? (
          <View style={styles.errorBanner}>
            <RNText style={styles.errorText}>{error}</RNText>
          </View>
        ) : null}

        {goals.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text variant="subtitle">No Goals Yet</Text>
            <Text variant="muted">
              Set milestone, numeric (including INR targets), or habit-linked goals with a clear
              "Why" and Anti-Goals.
            </Text>
            <Button
              label="Load Sample Goals"
              variant="outline"
              onPress={() => void seedSampleData()}
            />
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <Text variant="muted">No goals match this filter.</Text>
          </Card>
        ) : (
          filtered.map((item) => (
            <Pressable
              key={item.record.id}
              onPress={() => router.push(`/modules/goals/${item.record.id}`)}
            >
              <Card style={styles.goalCard}>
                <View style={styles.goalHeader}>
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  summaryCard: { paddingVertical: 14 },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  metric: { alignItems: "center", flex: 1 },
  metricValue: { fontSize: 20, fontWeight: "800", color: BW.fg },
  metricLabel: { fontSize: 11, color: BW.fgMuted, fontWeight: "600" },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
  },
  filterRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  filterPillActive: { backgroundColor: BW.invertedBg, borderColor: BW.invertedBg },
  filterText: { fontSize: 12.5, fontWeight: "600", color: BW.fgMuted },
  filterTextActive: { color: BW.invertedFg },
  errorBanner: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.surface,
  },
  errorText: { fontSize: 12.5, color: BW.danger, fontWeight: "600" },
  emptyCard: { gap: 10 },
  goalCard: { gap: 8 },
  goalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  badgeRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  percentText: { fontSize: 16, fontWeight: "800", color: BW.fg },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: BW.surfaceAlt,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: BW.invertedBg },
  goalFooter: { flexDirection: "row", justifyContent: "space-between" },
  metaText: { fontSize: 12, color: BW.fgMuted, fontWeight: "500" },
});
